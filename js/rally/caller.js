// Calling pace notes in real time.
//
// The caller gets the notes of the road ahead (with positions in metres along it) and, on every
// position fix, where you are and how fast you go. It decides when each note is read:
//
//  - early enough to act on: the call is timed with the speed you drive at that moment, so that it
//    has been said in full about 5 seconds before the corner. The time it takes to say the call
//    (known from the recordings, or estimated from what it says) and to get its audio going is added, so a long call at 130 km/h
//    starts further out than a short one at 50 km/h; never less than 70 m and never more than 450 m ahead;
//  - never twice: a note that was read is remembered by where it is on the map, so a new plan of the
//    same road (after a re-route, or when elevation data arrives) does not read it again;
//  - never too late: a note you are already at is dropped instead of being read behind you;
//  - corners close together are read as one call ("left 3 into right 4"), up to three notes, so
//    calls never pile up; the distance to the following note ends the call ("..., 150").
//
// It also suggests braking when you approach a slow corner much faster than it can be taken
// comfortably (lateral acceleration about 3 m/s²). The caller speaks nothing itself: it returns calls,
// which phrases.js turns into words and the app's speech queue reads one after another.

import { distance } from '../geo.js';

export const LEAD_TIME = 5;      // seconds before the corner
export const MIN_LEAD = 70;      // metres
export const MAX_LEAD = 450;     // metres
const START_DELAY = 0.6;         // seconds from the decision to the first word (audio start, silence in front)
const COMFORT_LAT = 3;           // m/s², comfortable on a public road
const DISTANCES = [50, 70, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000];

// Roughly how long a call takes to say, in seconds: each note about 0.8 s, more for what changes in
// it, and the distance at the end. Errs on the long side, so a call is early rather than late.
export function talkTime(group, distAfter = null, brake = false) {
  let t = 0;
  for (const { note, link } of group) {
    t += 0.8 + (link ? 0.25 : 0);
    const m = note.mods || {};
    for (const k of Object.keys(m)) if (m[k]) t += 0.4;
  }
  if (distAfter) t += 0.5;
  if (brake) t += 0.4;
  return t;
}

export const roundDistance = (m) => {
  let best = DISTANCES[0];
  for (const d of DISTANCES) if (Math.abs(d - m) < Math.abs(best - m)) best = d;
  return best;
};

// The speed at which a corner of this grade is comfortable, m/s.
export function comfortSpeed(note) {
  const r = note.radius || [12, 20, 35, 60, 100, 160, 250][note.kind === 'corner' ? note.grade : 1];
  return Math.sqrt(COMFORT_LAT * Math.max(8, r));
}

// What was already read, by place: shared across plans of one trip.
export function createMemory({ now = () => Date.now(), radius = 35, keepMs = 10 * 60e3, otherPlanMs = 3 * 60e3 } = {}) {
  let list = [];
  const prune = () => { const t = now(); list = list.filter((e) => t - e.t < keepMs); };
  return {
    has(note, planId) {
      if (!note.pos) return false;
      const t = now();
      return list.some((e) => {
        if (e.kind !== note.kind || e.dir !== note.dir) return false;
        if (distance(e.pos, note.pos) > radius) return false;
        // the same plan: the same place on a later lap is a new note
        if (e.planId === planId) return Math.abs(e.along - note.start) < 300;
        return t - e.t < otherPlanMs;
      });
    },
    add(note, planId) {
      if (list.length > 400) prune();
      list.push({ pos: note.pos, kind: note.kind, dir: note.dir, planId, along: note.start, t: now() });
    },
    clear() { list = []; },
    get size() { return list.length; },
  };
}

export function createCaller({ memory = createMemory(), leadTime = LEAD_TIME, minLead = MIN_LEAD, maxLead = MAX_LEAD, seconds = () => null } = {}) {
  let plan = { id: '', notes: [] };
  let skipped = new Set(); // too late, or read: ids within this plan

  const done = (n) => skipped.has(n.id) || memory.has(n, plan.id);
  // Metres ahead at which a call that takes `talk` seconds to say must start, at this speed.
  const leadFor = (speed, talk = 1) => Math.max(minLead, Math.min(maxLead, Math.max(speed || 0, 0) * (leadTime + START_DELAY + talk)));

  function build(along, speed, mark, ahead = 0) {
    const v = Math.max(speed || 0, 5);
    const tooLate = Math.max(10, v * 1.2);
    const notes = plan.notes;
    let i = 0;
    for (; i < notes.length; i++) {
      const n = notes[i];
      if (n.end < along || done(n)) continue;
      if (n.start - along < tooLate) { if (mark) skipped.add(n.id); continue; }
      break;
    }
    const first = notes[i];
    if (!first || first.start - along > maxLead + ahead) return null;
    const group = [{ note: first, link: null }];
    let last = first, k = i + 1;
    for (; k < notes.length && group.length < 3; k++) {
      const m = notes[k];
      if (done(m)) continue;
      const gap = m.start - last.end;
      if (gap <= 40 || gap / v <= 2.5) { group.push({ note: m, link: gap <= 20 ? 'into' : 'and' }); last = m; } else break;
    }
    let distAfter = null;
    for (; k < notes.length; k++) {
      const m = notes[k];
      if (done(m)) continue;
      const gap = m.start - last.end;
      if (gap >= 60 && gap <= 1000) distAfter = roundDistance(gap);
      break;
    }
    const slow = group.find(({ note }) => ['corner', 'hairpin', 'square', 'chicane'].includes(note.kind) && (note.grade ?? 7) <= 3);
    const brake = !!slow && (speed || 0) >= 50 / 3.6 && speed > 1.4 * comfortSpeed(slow.note);
    const talk = seconds({ notes: group, distAfter, brake }) || talkTime(group, distAfter, brake);
    if (first.start - along > leadFor(speed, talk) + ahead) return null;
    if (mark) for (const { note } of group) { skipped.add(note.id); memory.add(note, plan.id); }
    return { id: `${plan.id}:${first.id}`, notes: group, distAfter, brake, talk, at: first.start, end: last.end };
  }

  return {
    // A new set of notes for the road ahead (keeps the memory of what was read).
    setPlan(p) { plan = { id: p.id, notes: p.notes || [] }; skipped = new Set(); },
    get plan() { return plan; },
    // The call to read now, or null. Marks its notes as read.
    update({ along, speed }) { return build(along, speed, true); },
    // The call that will come next if nothing changes (for preparing its audio), without marking.
    peek({ along, speed }) {
      return build(along, speed, false, 400);
    },
    // The next notes ahead, for the screen.
    upcoming(along, count = 3) {
      return plan.notes.filter((n) => n.end >= along).slice(0, count);
    },
    leadFor,
  };
}
