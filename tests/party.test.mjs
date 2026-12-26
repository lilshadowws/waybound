// The rules of live positions, status, arrival times and the layout of the chat, without network or browser.
import assert from 'node:assert/strict';
import { shouldSend, guess, RemoteTrack, statusOf, etaList, targetOf, viaPoints, encodeLine, thin, packLine } from '../js/party/live.js';
import { layout, whenText, isBigEmoji, rich, chatPage, chatsPage } from '../js/party/chat.js';
import { decodePolyline, distance } from '../js/geo.js';

const O = [16.35, 48.2], KX = 111320 * Math.cos(O[1] * Math.PI / 180);
const at = (e, n = 0) => ({ lon: O[0] + e / KX, lat: O[1] + n / 110540 });

{ // a straight motorway needs few messages, a parked phone nearly none, a turn is told at once
  const count = (pos, secs, people) => { let last = null, n = 0; for (let t = 0; t < secs * 1000; t += 1000) { const c = { ...pos(t / 1000), a: 5 }; if (shouldSend(last, c, t, people)) { last = { ...c, t }; n++; } } return n; };
  const straight = count((s) => ({ ...at(33 * s), s: 33, h: 90 }), 300);
  assert.ok(straight >= 58 && straight <= 65, `motorway: ${straight} in 5 minutes`);
  const parked = count((s) => ({ ...at(Math.sin(s) * 6, Math.cos(s * 1.7) * 6), s: 0, h: null }), 300);
  assert.ok(parked <= 16, `parked: ${parked} in 5 minutes`);
  const last = { ...at(0), s: 14, h: 90, t: 0 };
  assert.equal(shouldSend(last, { ...at(14), s: 14, h: 90, a: 5 }, 1000), false, 'as expected');
  assert.equal(shouldSend(last, { ...at(14), s: 14, h: 130, a: 5 }, 1000), true, 'turning');
  assert.equal(shouldSend(last, { ...at(14), s: 14, h: 130, a: 5 }, 1000, 10), false, 'big party: at most every 2 s');
  assert.equal(shouldSend(last, { ...at(1), s: 0, h: null, a: 5 }, 2000), true, 'braked');
  assert.ok(distance(guess(last, 60000), [last.lon, last.lat]) < 100, 'never guesses far ahead');
}
{ // drawn where the car is now, late and repeated messages ignored
  const t = new RemoteTrack();
  assert.ok(t.add({ ...at(0), s: 20, h: 90, t: 1000 }, 1100));
  assert.ok(!t.add({ ...at(-20), s: 20, h: 90, t: 500 }, 1200), 'older');
  const p = t.at(3000).pos;
  assert.ok(distance(p, [at(40).lon, at(40).lat]) < 6, `2 s later 40 m further: ${distance(p, [at(40).lon, at(40).lat]).toFixed(1)} m off`);
  t.add({ ...at(45, 10), s: 20, h: 60, t: 3000 }, 3050); // a correction is blended in, not jumped to
  assert.ok(distance(t.at(3050).pos, [at(41).lon, at(41).lat]) < 1.5); assert.ok(Math.abs(t.at(3050).course - 90) < 1);
  assert.ok(distance(t.at(5000).pos, [at(45 + 40 * Math.sin(Math.PI / 3), 10 + 20).lon, at(0, 30).lat]) < 1); assert.ok(Math.abs(t.at(5000).course - 60) < 2);
  assert.ok(t.moving(3000)); assert.ok(!t.moving(20000), 'stops by itself when nothing comes');
}
{ // status
  const now = 1e9;
  assert.equal(statusOf(now - 1000, now), 'online'); assert.equal(statusOf(now - 1000, now, 'away'), 'away');
  assert.equal(statusOf(now - 60000, now), 'reconnecting'); assert.equal(statusOf(now - 200000, now), 'offline'); assert.equal(statusOf(now, now, 'bye'), 'offline');
}
{ // arrival list
  const T = { id: 'x' }, now = 1e9, m = (id, trip, status = 'online') => ({ id, username: id, trip, status });
  const l = etaList([m('late', { to: 'x', eta: now + 9e5 }), m('none', null), m('soon', { to: 'x', eta: now + 1e5, st: 'nav', left: 900 }), m('there', { to: 'x', st: 'arrived' }), m('old', { to: 'y', eta: now }), m('gone', { to: 'x', eta: now + 5e5 }, 'offline')], T, now);
  assert.deepEqual(l.map((e) => e.id), ['there', 'soon', 'gone', 'late', 'none', 'old']);
  assert.equal(l.find((e) => e.id === 'old').eta, null, 'an ETA to another place does not count'); assert.equal(l[2].late, true); assert.equal(l[1].late, false);
  assert.equal(targetOf({ dest: T, meet: { id: 'm' } }).id, 'm'); assert.equal(targetOf({ dest: T }), T); assert.equal(targetOf(null), null);
}
{ // shared routes
  const line = Array.from({ length: 4000 }, (_, i) => { const a = at(i * 25, Math.sin(i / 40) * 800); return [a.lon, a.lat]; });
  const back = decodePolyline(encodeLine(line), 5);
  assert.equal(back.length, line.length); assert.ok(distance(back[2222], line[2222]) < 1.2);
  const small = thin(line, 10); assert.ok(small.length < 900 && small.length > 50); assert.deepEqual(small.at(-1), line.at(-1));
  assert.ok(packLine(line, 2000).length <= 2000, 'always fits');
  const via = viaPoints(line, line[2000]);
  assert.ok(via.length > 2 && via.length <= 21); assert.deepEqual(via.at(-1), line.at(-1));
  assert.ok(via.every((p) => p[0] >= line[2000][0]), 'nobody is sent back');
}
{ // chat: blocks of one person, times after a pause, where "New" stands
  const T = Date.UTC(2026, 11, 26, 12), msg = (id, u, min, x = {}) => ({ id, cid: 'c' + id, u, name: u, kind: 'text', body: 'hi', t: T + min * 60e3, ...x });
  const l = layout([msg(1, 'a', 0), msg(2, 'a', 1), msg(3, 'me', 2), msg(4, 'me', 9), msg(5, 'b', 10, { kind: 'event', body: 'joined' }), msg(6, 'me', 11), msg(7, 'a', 60)], 'me', 'c6');
  assert.deepEqual(l.map((x) => x.type), ['time', 'msg', 'msg', 'msg', 'msg', 'event', 'new', 'msg', 'time', 'msg']);
  assert.deepEqual(l.filter((x) => x.type === 'msg').map((x) => `${x.m.id}${x.mine ? 'm' : ''}${x.first ? 'f' : ''}${x.last ? 'l' : ''}`), ['1f', '2l', '3mfl', '4mfl', '6mfl', '7fl']);
  const now = new Date(2026, 11, 26, 15).getTime();
  assert.match(whenText(new Date(2026, 11, 26, 9, 5).getTime(), now), /^0?9.05/); assert.match(whenText(new Date(2026, 11, 25, 23, 59).getTime(), now), /^Yesterday, /); assert.match(whenText(new Date(2026, 11, 20, 9).getTime(), now), /20/);
  assert.ok(isBigEmoji('👍') && isBigEmoji('👨‍👩‍👧 🇦🇹 👋🏽')); assert.ok(!isBigEmoji('👍 ok') && !isBigEmoji('123') && !isBigEmoji('😀😀😀😀') && !isBigEmoji(' '));
  assert.equal(rich('<b>&"\''), '&lt;b&gt;&amp;&quot;&#39;'); assert.equal(rich('see https://a.at/x?a=1&b=2. ok'), 'see <a href="https://a.at/x?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">https://a.at/x?a=1&amp;b=2</a>. ok');
  assert.ok(!/<script|onclick="|href="j/i.test(rich('javascript:alert(1) https://x.y/"onclick="1 <script>')));
}
{ // chat: hearts and answers on the page
  const P = ['me', 'a', 'b'].map((id) => ({ id, username: id === 'a' ? '<Ana>' : id, me: id === 'me', status: 'online', read: 9 }));
  const page = (messages, x = {}) => chatPage({ state: { party: { name: 'P', settings: {} }, members: P, messages: messages.map((m, i) => ({ id: i + 1, cid: 'c' + (i + 1), name: m.u, kind: 'text', t: 0, ...m })), link: 'on', unread: 0 }, me: 'me', face: () => '', textOf: (m) => m.body, personOf: (id) => P.find((p) => p.id === id), quick: [], now: 0, online: true, ...x });
  const h = page([{ u: 'a', body: 'one' }, { u: 'b', body: '👍', re: { id: 1, u: 'a', name: 'old', kind: 'text', body: '<i>one' }, hearts: ['me', 'a'] }, { u: 'me', body: 'x', re: { id: 2, u: 'gone', name: 'Zoe', kind: 'text', body: 'y' }, hearts: ['gone'] }]);
  assert.match(h, /data-p="find:1"><b>&lt;Ana&gt;<\/b><span>&lt;i&gt;one<\/span>/); assert.match(h, /<b>Zoe<\/b>/, 'somebody who left keeps the name');
  assert.ok(!/class="msg[^"]* big/.test(h), 'an answer always has its bubble'); assert.match(h, /data-p="like:2" aria-pressed="true" aria-label="Liked by You, &lt;Ana&gt;"[^>]*>❤️<b>2<\/b>/); assert.match(h, /data-p="like:3" aria-pressed="false"/);
  assert.ok(!h.includes('class="answering"') && !h.includes('data-p="answer:'));
  assert.match(page([{ u: 'a', body: 'one' }], { open: 'c1', re: { id: 1, u: 'a', name: 'a', kind: 'text', body: '<b>' } }), /data-p="answer:1"[^]*class="answering"[^]*Answering &lt;Ana&gt;[^]*&lt;b&gt;/);
}
{ // the list of chats: the party first, then friends, the one who wrote last on top
  const T = new Date(2026, 11, 26, 15).getTime(), F = [['a', '<Ana>'], ['b', 'ben'], ['c', 'Cem'], ['d', 'dia']].map(([id, username]) => ({ id, username }));
  const m = (id, u, t, x = {}) => ({ id, cid: 'c' + id, u, kind: 'text', body: 'b' + id, t, ...x }), talk = (l, x = {}) => ({ messages: l, last: l.at(-1), unread: 0, typing: 0, ...x });
  const page = (x) => chatsPage({ state: { party: null, live: true, members: [], messages: [], friends: F, dms: new Map(), unread: 0, ...x }, me: 'me', face: () => '', textOf: (y) => y.body, personOf: (id) => F.find((f) => f.id === id), now: T, online: (id) => id === 'b' });
  const order = (h) => [...h.matchAll(/data-p="(dm:.|chat)"/g)].map((y) => y[1]).join(' ');
  const dms = new Map([['d', talk([m(1, 'd', T - 60e3), m(2, 'me', T - 50e3, { body: '<b>' })])], ['c', talk([], { last: m(9, 'c', T - 30e3), unread: 120 })], ['b', talk([m(3, 'b', T - 26 * 3600e3)], { typing: Date.now() + 5000 })]]);
  const h = page({ dms, party: { name: 'Trip' }, members: [{ id: 'me', me: true }, F[0]], messages: [m(5, 'a', T), m(6, 'a', T, { kind: 'event' })], unread: 1 });
  assert.equal(order(h), 'chat dm:c dm:d dm:b dm:a'); assert.ok(h.indexOf('Active party') < h.indexOf('data-p="chat"') && h.indexOf('data-p="chat"') < h.indexOf('Friends'));
  assert.match(h, /&lt;Ana&gt;: b5/); assert.match(h, /You: &lt;b&gt;/); assert.match(h, /99\+/); assert.match(h, /Yesterday/); assert.match(h, /typing …/); assert.ok(!h.includes('<Ana>'));
  assert.match(page({}), /No active party[^]*data-p="create"/); assert.match(page({ friends: [], live: false }), /messages wait[^]*Add friends/);
  // A private chat: no names, delete only on your own, a deleted message can neither be liked nor answered
  const dm = (l, x) => chatPage({ state: { party: { name: 'ben', settings: {} }, members: [{ id: 'me', me: true }, { ...F[1], read: 0 }], messages: l, typing: new Map(), link: 'on', unread: 0 }, me: 'me', face: () => '', textOf: (y) => y.body, personOf: (id) => F.find((f) => f.id === id), quick: [], now: T, online: true, dm: { id: 'b', line: 'online' }, ...x });
  const two = [m(1, 'b', T), m(2, 'me', T), m(3, 'me', T, { kind: 'gone' })];
  assert.ok(!dm(two).includes('class="from"') && !dm(two).includes('data-p="older"')); assert.match(dm(two, { more: true }), /data-p="older"/); assert.match(dm(two, { open: 'c2' }), /data-p="unsend:2"/); assert.ok(!dm(two, { open: 'c1' }).includes('unsend')); assert.ok(!/like:3|answer:3|unsend/.test(dm(two, { open: 'c3' })));
}
console.log('party: all tests passed');
