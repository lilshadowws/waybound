import assert from 'node:assert/strict';
import { createSpeaker } from '../js/speaker.js';

// ---- test doubles -------------------------------------------------------
function clock() {
  let t = 1000; let seq = 0; const list = [];
  return {
    now: () => t,
    timers: {
      set: (fn, ms) => { const id = ++seq; list.push({ id, at: t + ms, fn }); return id; },
      clear: (id) => { const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); },
    },
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        await flush();
        list.sort((a, b) => a.at - b.at);
        if (!list.length || list[0].at > end) break;
        const x = list.shift(); t = Math.max(t, x.at); x.fn();
      }
      t = end; await flush();
    },
  };
}
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

// An engine whose preparation and playback the test controls.
function fakeEngine(name, { auto = true, duration = 3 } = {}) {
  const e = {
    name, prepared: [], playing: [], plays: [], stops: [], pending: new Map(), active: 0, maxActive: 0, ends: new Map(),
    available: () => true,
    prepare(item) {
      e.prepared.push(item.text);
      if (auto) return Promise.resolve({ text: item.text, duration });
      return new Promise((resolve, reject) => e.pending.set(item.text, { resolve: () => resolve({ text: item.text, duration }), reject }));
    },
    play(clip, hooks) {
      e.plays.push(clip.text); e.active++; e.maxActive = Math.max(e.maxActive, e.active);
      const rec = { clip, hooks, stopped: false };
      e.ends.set(clip.text, rec);
      return { stop() { if (!rec.stopped) { rec.stopped = true; e.active--; e.stops.push(clip.text); } } };
    },
    end(text) { const r = e.ends.get(text); if (r && !r.stopped) { r.stopped = true; e.active--; } r.hooks.onEnd(); },
    release(text) { e.pending.get(text).resolve(); },
  };
  return e;
}
const setup = (opts = {}, engOpts = {}, fbOpts = {}) => {
  const c = clock(); const main = fakeEngine('main', engOpts); const fb = fakeEngine('fb', fbOpts); const events = [];
  const sp = createSpeaker({ engine: main, fallback: fb, now: c.now, timers: c.timers, gap: 100, onEvent: (e) => events.push(e), ...opts });
  return { c, main, fb, sp, events };
};
const types = (events, type) => events.filter((e) => e.type === type).map((e) => e.id);

// ---- tests --------------------------------------------------------------
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the same announcement asked for many times plays exactly once', async () => {
  const { c, main, sp } = setup();
  const results = [];
  for (let i = 0; i < 10; i++) results.push(sp.say({ id: 'r1:2:250', text: 'In 250 meters, turn left' }));
  await c.advance(10);
  main.end('In 250 meters, turn left');
  for (let i = 0; i < 5; i++) results.push(sp.say({ id: 'r1:2:250', text: 'In 250 meters, turn left' })); // after it was spoken
  await c.advance(5000);
  assert.deepEqual(main.plays, ['In 250 meters, turn left']);
  assert.equal(results.filter((r) => r === 'queued').length, 1);
  assert.equal(results.filter((r) => r === 'duplicate').length, 14);
  assert.deepEqual(sp.state(), { playing: null, queued: [], gap: false });
});

test('the same text without an id is not repeated right away either', async () => {
  const { c, main, sp } = setup();
  sp.say({ text: 'Turn left' }); sp.say({ text: 'Turn left' }); sp.say({ text: 'Turn left' });
  await c.advance(10); main.end('Turn left'); await c.advance(100);
  sp.say({ text: 'Turn left' });
  await c.advance(500);
  assert.deepEqual(main.plays, ['Turn left']);
});

test('rapid consecutive events play in order, one at a time, without overlap', async () => {
  const { c, main, sp } = setup();
  ['a', 'b', 'c'].forEach((x, i) => sp.say({ id: 'id' + i, text: x }));
  await c.advance(10);
  assert.deepEqual(main.plays, ['a']);
  assert.equal(sp.state().queued.length, 2);
  main.end('a'); await c.advance(50);
  assert.deepEqual(main.plays, ['a'], 'waits the gap before the next one');
  await c.advance(100);
  assert.deepEqual(main.plays, ['a', 'b']);
  main.end('b'); await c.advance(200);
  main.end('c'); await c.advance(200);
  assert.deepEqual(main.plays, ['a', 'b', 'c']);
  assert.equal(main.maxActive, 1);
  assert.deepEqual(main.stops, [], 'nothing was ever cut off');
});

test('a running announcement is not interrupted or restarted by newer ones', async () => {
  const { c, main, sp } = setup();
  sp.say({ id: 'one', text: 'In 800 meters, turn right onto Main Street', topic: 's1' });
  await c.advance(1000);
  for (let i = 0; i < 20; i++) { sp.say({ id: 'one', text: 'In 800 meters, turn right onto Main Street', topic: 's1' }); await c.advance(50); }
  sp.say({ id: 'two', text: 'Then turn left', topic: 's2' });
  await c.advance(1500);
  assert.deepEqual(main.plays, ['In 800 meters, turn right onto Main Street']);
  assert.deepEqual(main.stops, []);
  main.end('In 800 meters, turn right onto Main Street'); await c.advance(300);
  assert.deepEqual(main.plays, ['In 800 meters, turn right onto Main Street', 'Then turn left']);
});

test('a delayed audio result for an earlier announcement does not jump the queue or replay', async () => {
  const { c, main, sp } = setup({}, { auto: false });
  sp.say({ id: 'a', text: 'first' });
  sp.say({ id: 'b', text: 'second' });
  await c.advance(10);
  main.release('second'); await c.advance(10); // the later one is ready first
  assert.deepEqual(main.plays, [], 'second waits for first');
  main.release('first'); await c.advance(10);
  assert.deepEqual(main.plays, ['first']);
  main.end('first'); await c.advance(200);
  assert.deepEqual(main.plays, ['first', 'second']);
  main.end('second'); await c.advance(200);
  assert.equal(main.maxActive, 1);
});

test('an audio result that arrives after the fallback took over is ignored', async () => {
  const { c, main, fb, sp, events } = setup({ prepareTimeout: 1000 }, { auto: false });
  sp.say({ id: 'a', text: 'late one' });
  await c.advance(1100);
  assert.deepEqual(fb.plays, ['late one'], 'system voice spoke it');
  main.release('late one'); await c.advance(10);
  fb.end('late one'); await c.advance(500);
  assert.deepEqual(main.plays, []);
  assert.deepEqual(fb.plays, ['late one']);
  assert.ok(types(events, 'fallback').includes('a'));
});

test('a delayed result for a dropped announcement never plays', async () => {
  const { c, main, sp } = setup({}, { auto: false });
  let valid = true;
  sp.say({ id: 'old', text: 'old route direction', isValid: () => valid });
  await c.advance(10);
  valid = false; // the route changed while the audio was being made
  sp.say({ id: 'new', text: 'new route direction' });
  await c.advance(10);
  main.release('old route direction'); main.release('new route direction'); await c.advance(10);
  assert.deepEqual(main.plays, ['new route direction']);
});

test('after a route change old announcements are dropped, the one speaking finishes', async () => {
  const { c, main, sp, events } = setup();
  let route = 1;
  const valid = (r) => () => route === r;
  sp.say({ id: 'r1:1:800', text: 'In 800 meters, turn left', isValid: valid(1), group: 'r1' });
  sp.say({ id: 'r1:2:800', text: 'In 800 meters, turn right', isValid: valid(1), group: 'r1' });
  await c.advance(10);
  route = 2;
  sp.cancel((q) => q.group === 'r1');
  sp.say({ id: 'r2:updated', text: 'Route updated' });
  sp.say({ id: 'r2:1:800', text: 'In 800 meters, keep left', isValid: valid(2), group: 'r2' });
  await c.advance(10);
  main.end('In 800 meters, turn left'); await c.advance(200);
  main.end('Route updated'); await c.advance(200);
  main.end('In 800 meters, keep left'); await c.advance(200);
  assert.deepEqual(main.plays, ['In 800 meters, turn left', 'Route updated', 'In 800 meters, keep left']);
  assert.deepEqual(types(events, 'drop'), ['r1:2:800']);
});

test('an announcement that is no longer true when its turn comes is skipped', async () => {
  const { c, main, sp } = setup();
  let passed = false;
  sp.say({ id: 'x', text: 'first long sentence' });
  sp.say({ id: 'y', text: 'turn at the church', isValid: () => !passed });
  sp.say({ id: 'z', text: 'next thing' });
  await c.advance(10);
  passed = true; // you drove past that turn meanwhile
  main.end('first long sentence'); await c.advance(300);
  main.end('next thing'); await c.advance(300);
  assert.deepEqual(main.plays, ['first long sentence', 'next thing']);
});

test('a newer announcement about the same step replaces an older one still waiting', async () => {
  const { c, main, sp } = setup();
  sp.say({ id: 'busy', text: 'something long' });
  sp.say({ id: 's5:800', text: 'In 800 meters, turn right', topic: 'step5' });
  sp.say({ id: 's5:250', text: 'In 250 meters, turn right', topic: 'step5' });
  await c.advance(10);
  main.end('something long'); await c.advance(300);
  main.end('In 250 meters, turn right'); await c.advance(300);
  assert.deepEqual(main.plays, ['something long', 'In 250 meters, turn right']);
});

test('an urgent announcement interrupts a normal one, which is not repeated if it was nearly done', async () => {
  const { c, main, sp } = setup({}, { duration: 3 });
  sp.say({ id: 'n', text: 'normal sentence' });
  await c.advance(2500); // 83 percent spoken
  sp.say({ id: 'u', text: 'turn now', priority: 'urgent' });
  await c.advance(10);
  assert.deepEqual(main.stops, ['normal sentence']);
  assert.deepEqual(main.plays, ['normal sentence', 'turn now']);
  main.end('turn now'); await c.advance(500);
  assert.deepEqual(main.plays, ['normal sentence', 'turn now'], 'not repeated');
});

test('an interrupted announcement that had barely started is said again afterwards, once', async () => {
  const { c, main, sp } = setup({}, { duration: 3 });
  sp.say({ id: 'n', text: 'normal sentence' });
  await c.advance(300);
  sp.say({ id: 'u', text: 'turn now', priority: 'urgent' });
  await c.advance(10);
  main.end('turn now'); await c.advance(300);
  main.end('normal sentence'); await c.advance(500);
  assert.deepEqual(main.plays, ['normal sentence', 'turn now', 'normal sentence']);
  assert.equal(main.maxActive, 1);
});

test('high priority goes next but never cuts the running one', async () => {
  const { c, main, sp } = setup();
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  sp.say({ id: 'h', text: 'speed camera ahead', priority: 'high' });
  await c.advance(10);
  assert.deepEqual(main.stops, []);
  main.end('a'); await c.advance(300); main.end('speed camera ahead'); await c.advance(300); main.end('b'); await c.advance(300);
  assert.deepEqual(main.plays, ['a', 'speed camera ahead', 'b']);
});

test('end events that come twice, late or after an interruption change nothing', async () => {
  const { c, main, sp } = setup({}, { duration: 3 });
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  const hooks = main.ends.get('a').hooks;
  hooks.onEnd(); hooks.onEnd(); hooks.onEnd();
  await c.advance(300);
  assert.deepEqual(main.plays, ['a', 'b']);
  hooks.onEnd(); hooks.onError(new Error('late')); // a long-finished playback talking again
  await c.advance(300);
  assert.deepEqual(main.plays, ['a', 'b']);
  assert.equal(sp.state().playing, 'b');
});

test('if the end event never arrives the queue carries on', async () => {
  const { c, main, sp } = setup({}, { duration: 2 });
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  await c.advance(2 * 1600 + 3000 + 500);
  assert.deepEqual(main.plays, ['a', 'b']);
});

test('too many waiting announcements: the oldest normal one goes, the newest stays', async () => {
  const { c, main, sp, events } = setup({ maxQueue: 3 });
  for (let i = 0; i < 8; i++) sp.say({ id: 'm' + i, text: 'm' + i });
  await c.advance(10);
  assert.deepEqual(main.plays, ['m5'], 'a burst keeps only the newest ones');
  assert.deepEqual(sp.state().queued, ['m6', 'm7']);
  assert.equal(types(events, 'drop').length, 5);
});

test('announcements that waited too long are dropped instead of being spoken late', async () => {
  const { c, main, sp } = setup({ maxAge: 5000 });
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  await c.advance(20000);
  main.end('a'); await c.advance(500);
  assert.deepEqual(main.plays, ['a']);
});

test('the system voice speaks when the main voice fails to prepare', async () => {
  const { c, main, fb, sp } = setup({}, { auto: false });
  sp.say({ id: 'a', text: 'a' });
  await c.advance(10);
  main.pending.get('a').reject(new Error('worker crashed'));
  await c.advance(10);
  assert.deepEqual(fb.plays, ['a']);
  assert.deepEqual(main.plays, []);
});

test('the system voice is used straight away when the main voice is not ready', async () => {
  const { c, main, fb, sp } = setup();
  main.available = () => false;
  sp.say({ id: 'a', text: 'a' });
  await c.advance(10);
  assert.deepEqual(fb.plays, ['a']);
  assert.deepEqual(main.prepared, []);
});

test('if playing fails right away (blocked sound) the system voice takes over without a double', async () => {
  const { c, main, fb, sp } = setup();
  sp.say({ id: 'a', text: 'a' });
  await c.advance(10);
  main.ends.get('a').hooks.onError(new Error('NotAllowedError'));
  await c.advance(10);
  assert.deepEqual(fb.plays, ['a']);
  fb.end('a'); await c.advance(300);
  assert.deepEqual(main.plays, ['a']);
  assert.deepEqual(fb.plays, ['a']);
  assert.deepEqual(sp.state(), { playing: null, queued: [], gap: false });
});

test('both voices failing drops that announcement and the queue goes on', async () => {
  const { c, main, fb, sp } = setup({}, { auto: false }, { auto: false });
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  main.pending.get('a').reject(new Error('x')); await c.advance(10);
  fb.pending.get('a').reject(new Error('y')); await c.advance(10);
  main.release('b'); await c.advance(10);
  assert.deepEqual(main.plays, ['b']);
});

test('stop() silences everything and a later announcement still works', async () => {
  const { c, main, sp } = setup();
  sp.say({ id: 'a', text: 'a' }); sp.say({ id: 'b', text: 'b' });
  await c.advance(10);
  sp.stop(); await c.advance(500);
  assert.deepEqual(main.stops, ['a']);
  assert.deepEqual(sp.state(), { playing: null, queued: [], gap: false });
  main.ends.get('a').hooks.onEnd(); await c.advance(300); // the stopped one reporting back is ignored
  sp.say({ id: 'c', text: 'c' }); await c.advance(10);
  assert.deepEqual(main.plays, ['a', 'c']);
});

test('a long drive: hundreds of repeated updates speak each announcement once and leave nothing behind', async () => {
  const { c, main, sp } = setup({ maxQueue: 4 });
  const spoken = [];
  for (let step = 1; step <= 40; step++) {
    for (const mark of [800, 250, 40]) {
      // the navigation code asks again on every GPS fix and every second
      for (let k = 0; k < 6; k++) { sp.say({ id: `r1:${step}:${mark}`, text: `step ${step} at ${mark}`, topic: `r1:${step}` }); await c.advance(150); }
      await c.advance(500);
      const playing = sp.state().playing;
      if (playing) { spoken.push(main.plays.at(-1)); main.end(main.plays.at(-1)); await c.advance(300); }
    }
  }
  await c.advance(5000);
  const counts = new Map();
  for (const t of main.plays) counts.set(t, (counts.get(t) || 0) + 1);
  assert.ok([...counts.values()].every((n) => n === 1), 'no announcement twice');
  assert.equal(main.plays.length, 120);
  assert.equal(main.maxActive, 1);
  assert.deepEqual(main.stops, []);
  assert.deepEqual(sp.state(), { playing: null, queued: [], gap: false });
});

// ---- run ----------------------------------------------------------------
let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n', e.stack.split('\n').slice(0, 6).join('\n')); }
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('speaker: all ' + tests.length + ' passed');
