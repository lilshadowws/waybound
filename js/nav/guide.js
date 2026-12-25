// What to say when: which maneuvers matter, how early to announce them, and how long the rest takes.

import { distance } from '../geo.js';
import { alongOf } from '../rally/geometry.js';
import { pointAt } from './match.js';

// Steps that only tell you a road changed its name while you go straight on are not maneuvers.
// Their length goes to the step before, so distances stay right.
export function realSteps(steps) {
  const out = [];
  for (const st of steps) {
    const m = st.maneuver || {}, mod = m.modifier || 'straight';
    const idle = out.length && (m.type === 'notification' || ((m.type === 'new name' || m.type === 'continue') && mod === 'straight'));
    if (idle) {
      const p = out[out.length - 1];
      out[out.length - 1] = { ...p, distance: p.distance + st.distance, duration: (p.duration || 0) + (st.duration || 0) };
    } else out.push(st);
  }
  return out;
}

// Where each step starts along the line. The router's lengths and ours differ a little (up to 0.5 %, tens of
// metres on a long road), so every maneuver is put where its own coordinate lies, near where it is expected.
export function stepStarts(coords, cum, steps) {
  const total = cum[cum.length - 1] || 1, k = total / (steps.reduce((s, x) => s + x.distance, 0) || 1);
  const out = [];
  let from = 0;
  steps.forEach((st, i) => {
    const len = i ? steps[i - 1].distance * k : 0, guess = Math.min(total, from + len), loc = st.maneuver && st.maneuver.location;
    let start = guess;
    if (loc && i) {
      const slack = 40 + len * 0.03;
      const a = alongOf(coords, cum, loc, Math.max(from, guess - slack), guess + slack);
      if (Math.abs(a - guess) <= slack + 1 && distance(pointAt(coords, cum, a).pos, loc) < 30) start = Math.max(from, a);
    }
    out.push(start); from = start;
  });
  return out;
}

// Announcement distances (metres, far to near) for the speed you drive. By time, so the motorway gets its
// warning two kilometres out and the city is not told about a turn five streets away.
export function marksFor(mode, speed = 0) {
  if (mode !== 'car') return mode === 'bike' ? [200, 40] : [100, 20];
  const v = Math.max(speed || 0, 8);
  const r = (x, step) => Math.round(x / step) * step;
  const last = Math.max(40, Math.min(180, r(v * 4.5, 10)));
  const mid = Math.max(200, Math.min(600, r(v * 15, 50)));
  const far = Math.max(600, Math.min(2000, r(v * 55, 100)));
  return [far, mid, last];
}

// The mark due now, or null. said: levels (0 far, 1 mid, 2 last) already spoken for this step.
// The level counts, not the metres, because the metres change with your speed.
export function dueMark(marks, toNext, said) {
  for (let i = marks.length - 1; i >= 0; i--) {
    if (toNext <= marks[i]) return said >= i ? null : i;
  }
  return null;
}

// Seconds left: what the router expects for the rest of this step and all later ones.
export function secondsLeft(steps, starts, total, step, along, duration) {
  const sum = steps.reduce((s, x) => s + (x.duration || 0), 0);
  if (!(sum > 0)) return duration * Math.max(0, total - along) / (total || 1);
  const end = starts[step + 1] ?? total, len = end - starts[step];
  let left = (steps[step].duration || 0) * (len > 0 ? Math.max(0, Math.min(1, (end - along) / len)) : 0);
  for (let i = step + 1; i < steps.length; i++) left += steps[i].duration || 0;
  return left * (duration / sum);
}
