// How far along the route you are, as a number that only ever grows.
//
// The position snapped to the route jumps back and forth with GPS noise, and sometimes lands on a
// different stretch of a route that runs close to itself. Announcements are chosen by this number,
// so it must not wander: a step that was passed stays passed, and a jump far ahead is believed
// only when several fixes in a row agree.

export function createProgress() {
  return { along: 0, at: 0, jumps: 0 };
}

// p: the progress object. along: metres along the route for this fix. now: ms. speed: m/s (may be null).
export function advance(p, along, now, speed) {
  if (!(along >= 0)) return p.along;
  if (p.at === 0) { p.along = along; p.at = now; return p.along; }
  const dt = Math.min(60, Math.max(0, (now - p.at) / 1000));
  if (along <= p.along) { p.at = now; p.jumps = 0; return p.along; }
  const room = 120 + Math.max(speed || 0, 8) * dt * 1.5; // what you could really have driven since the last fix
  if (along - p.along <= room) { p.along = along; p.at = now; p.jumps = 0; return p.along; }
  p.jumps++;
  if (p.jumps >= 3) { p.along = along; p.at = now; p.jumps = 0; } // consistent: a tunnel, a ferry, a long gap
  return p.along;
}

// The index of the step you are on (the last one that started at or before `along`).
export function stepAt(starts, along) {
  let i = 0;
  while (i + 1 < starts.length && starts[i + 1] <= along) i++;
  return i;
}
