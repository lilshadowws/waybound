// Rally pace notes for a trip: ties the road analysis (analyze.js), the elevation tiles
// (elevation.js), the road follower for driving without a route (roadahead.js) and the real-time
// caller (caller.js) together. The app gives it positions and gets calls back to speak; it keeps no
// UI of its own.
//
//   const rally = createRally({ speak, prefetch, seconds, elevation, crests: () => true });
//   rally.route(nav, along, speed)      on every fix while navigating (nav: { id, geometry, cum, route })
//   rally.free(ways, here, course, speed) on every fix while driving without a route
//   rally.reset()                       when the trip ends

import { buildNotes } from './analyze.js';
import { createCaller, createMemory } from './caller.js';
import { roadAhead } from './roadahead.js';
import { pointAt } from './geometry.js';

const ELEV_AHEAD = 8000;  // metres of road ahead that get crest and dip calls
const ELEV_REDO = 3000;   // move the window on after this far
const FREE_EVERY = 1500;  // ms between rebuilding the road ahead while driving without a route

export function createRally({ speak = () => {}, prefetch = () => {}, seconds, elevation = null, crests = () => true, now = () => Date.now() } = {}) {
  const memory = createMemory({ now });
  const caller = createCaller({ memory, seconds });
  let plan = null;        // { nav, notes, elevFrom, dirty }
  let free = null;        // { at, notes, here, total, built }
  let freeSeq = 0;

  function points(nav, from, to, every = 400) {
    const out = [];
    let j = 0;
    for (let s = Math.max(0, from); s <= Math.min(to, nav.cum[nav.cum.length - 1]); s += every) {
      const r = pointAt(nav.geometry, nav.cum, s, j); j = r.j; out.push(r.p);
    }
    return out;
  }

  function rebuild(along) {
    const nav = plan.nav;
    const useElev = !!elevation && crests();
    const range = useElev ? [Math.max(0, along - 200), along + ELEV_AHEAD] : null;
    if (useElev) elevation.prepare(points(nav, range[0], range[1]));
    let notes;
    try {
      notes = buildNotes({ coords: nav.geometry, cum: nav.cum, steps: nav.route.steps || [], elevation: useElev ? elevation.at : null, elevationRange: range }).notes;
    } catch (e) {
      console.warn('Pace notes failed:', e);
      notes = [];
    }
    plan.notes = notes; plan.elevFrom = along; plan.dirty = false; plan.useElev = useElev;
    caller.setPlan({ id: nav.id, notes });
  }

  // Elevation tiles arrive after the plan was made: make it again (cheap) so crests are included.
  function tileArrived() { if (plan) plan.dirty = true; if (free) free.at = 0; }

  function route(nav, along, speed) {
    free = null;
    if (!plan || plan.nav !== nav) { plan = { nav, notes: [], elevFrom: -1e9, dirty: false }; rebuild(along); }
    const useElev = !!elevation && crests();
    if (useElev !== plan.useElev || (useElev && (plan.dirty || along - plan.elevFrom > ELEV_REDO))) rebuild(along);
    const call = caller.update({ along, speed });
    if (call) speak(call, { mode: 'route', nav, along, speed });
    else { const next = caller.peek({ along, speed }); if (next) prefetch(next); }
    return call;
  }

  function freeDrive(ways, here, course, speed) {
    plan = null;
    const t = now();
    if (!free || t - free.at >= FREE_EVERY) {
      const ra = roadAhead(ways, here, course);
      if (!ra) { free = { at: t, notes: [], total: 0 }; caller.setPlan({ id: `free${++freeSeq}`, notes: [] }); return null; }
      const total = ra.cum[ra.cum.length - 1];
      const useElev = !!elevation && crests();
      if (useElev) elevation.prepare([ra.coords[0], ra.coords[ra.coords.length - 1]]);
      let notes = [];
      try { notes = buildNotes({ coords: ra.coords, cum: ra.cum, elevation: useElev ? elevation.at : null }).notes; } catch (e) { console.warn('Pace notes failed:', e); }
      // a corner running into the end of what is known may be longer or tighter: wait until it is complete
      // (a road that seems to end may only leave the roads loaded so far, so a dead end is not called)
      notes = notes.filter((n) => n.end < total - 30);
      if (ra.end === 'tjunction') {
        notes.push({ id: 'end', kind: 'tjunction', dir: null, grade: 1, start: Math.max(0, total - 5), end: total, pos: ra.coords[ra.coords.length - 1], mods: {} });
      }
      free = { at: t, notes, total, coords: ra.coords };
      caller.setPlan({ id: `free${++freeSeq}`, notes });
    }
    // the road ahead starts where you were when it was built: how far you have come since
    const along = free.notes.length ? Math.max(0, travelled(free.coords, here)) : 0;
    free.along = along;
    const call = caller.update({ along, speed });
    if (call) speak(call, { mode: 'free', along, speed });
    else if (free.notes.length) { const next = caller.peek({ along, speed }); if (next) prefetch(next); }
    return call;
  }

  // Metres from the start of a short line to the point nearest `here`.
  function travelled(coords, here) {
    let best = Infinity, along = 0, acc = 0;
    const k = Math.cos((here[1] * Math.PI) / 180) * 111320, ky = 110540;
    for (let i = 0; i + 1 < coords.length && acc < 400; i++) {
      const a = coords[i], b = coords[i + 1];
      const ax = (here[0] - a[0]) * k, ay = (here[1] - a[1]) * ky, dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * ky;
      const l2 = dx * dx + dy * dy, len = Math.sqrt(l2);
      const tt = l2 ? Math.max(0, Math.min(1, (ax * dx + ay * dy) / l2)) : 0;
      const d = Math.hypot(ax - dx * tt, ay - dy * tt);
      if (d < best) { best = d; along = acc + len * tt; }
      acc += len;
    }
    return along;
  }

  // The next notes for the screen, with metres to each.
  function upcoming(along, count = 3) {
    if (free) { const a = free.along || 0; return caller.upcoming(a, count).map((n) => ({ note: n, dist: Math.max(0, n.start - a) })); }
    if (!plan) return [];
    return caller.upcoming(along, count).map((n) => ({ note: n, dist: Math.max(0, n.start - along) }));
  }

  function reset() { plan = null; free = null; memory.clear(); }

  return { route, free: freeDrive, upcoming, reset, tileArrived, get notes() { return plan ? plan.notes : free ? free.notes : []; }, caller, memory };
}
