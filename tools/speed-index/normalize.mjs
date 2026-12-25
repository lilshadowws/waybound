// Turns records of an official speed limit source into clean lines for the index. Pure functions.
//
// A record is { fwd, bwd, pts }: limits in km/h along / against the drawn direction (0 = none given).
//
// What is guarded against here, because it has happened (GIP showed 59 where 50 and 100 were averaged):
// - A value that no sign shows (59, 73, 320) is dropped, never rounded.
// - When more than MAX_ODD of a source's values are like that, the source holds averages, measured
//   speeds or something else that is not a limit, and all of it is refused.
// - Two records on the same line that disagree give the lower limit, never something in between.

export const MAX_ODD = 0.02;
const MPH = 1.609344;

// Values signs show. Multiples of 10 are usual; some countries also sign 5s (Australia 45, Austria 15).
const KMH = (step) => (v) => v >= 10 && v <= 140 && v % step === 0;
const okMph = (v) => v >= 5 && v <= 85 && v % 5 === 0;

// Reads one raw value. Returns { kmh } | { odd: value } | null (none given).
export function readValue(raw, { unit = 'km/h', step = 10 } = {}) {
  if (raw == null || raw === '') return null;
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(?:km\/?h|kmh|km\/t|mph)?\s*$/i.exec(String(raw));
  if (!m) return null; // text such as "Variable" or "Unknown" is not a limit
  const v = Number(m[1].replace(',', '.'));
  if (!(v > 0) || v >= 999) return null; // 0, -1 and 999 stand for "not known"
  if (unit === 'mph') return okMph(v) ? { kmh: Math.round(v * MPH) } : { odd: v };
  return KMH(step)(v) ? { kmh: v } : { odd: v };
}

export const makeStats = () => ({ records: 0, used: 0, none: 0, odd: 0, oddValues: {}, values: {}, km: 0 });

const lower = (a, b) => (a && b ? Math.min(a, b) : a || b);
const key = (p) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;

export function lengthKm(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const k = Math.cos((pts[i][1] * Math.PI) / 180) * 111.32;
    d += Math.hypot((pts[i][0] - pts[i - 1][0]) * k, (pts[i][1] - pts[i - 1][1]) * 110.54);
  }
  return d;
}

// Records on the very same line (one per direction, per lane or per time of day) become one.
export function combine(records) {
  const byLine = new Map();
  for (const r of records) {
    const a = key(r.pts[0]), b = key(r.pts[r.pts.length - 1]), mid = key(r.pts[r.pts.length >> 1]);
    const midBack = key(r.pts[r.pts.length - 1 - (r.pts.length >> 1)]);
    const same = byLine.get(`${a}|${b}|${mid}|${r.pts.length}`), turned = byLine.get(`${b}|${a}|${midBack}|${r.pts.length}`);
    if (same) { same.fwd = lower(same.fwd, r.fwd); same.bwd = lower(same.bwd, r.bwd); }
    else if (turned && a !== b) { turned.fwd = lower(turned.fwd, r.bwd); turned.bwd = lower(turned.bwd, r.fwd); }
    else byLine.set(`${a}|${b}|${mid}|${r.pts.length}`, { ...r });
  }
  return [...byLine.values()];
}

// Joins lines that continue each other with the same limits, where exactly two lines meet. Networks are
// cut at every house number or kilometre; joined up they take a fraction of the space.
export function join(records, maxPoints = 400) {
  const ends = new Map(); // point -> indices of the lines ending there
  const at = (k, i) => { const l = ends.get(k); if (l) l.push(i); else ends.set(k, [i]); };
  records.forEach((r, i) => { at(key(r.pts[0]), i); at(key(r.pts[r.pts.length - 1]), i); });
  const used = new Uint8Array(records.length);
  // The line after `i` at point k, turned so that it leaves k; null at a junction or where the limit changes.
  const next = (i, k, fwd, bwd) => {
    const l = ends.get(k);
    if (l.length !== 2) return null;
    const j = l[0] === i ? l[1] : l[0];
    if (j === i || used[j]) return null;
    const r = records[j], leaves = key(r.pts[0]) === k;
    if (r.group !== records[i].group) return null;
    const [f, b] = leaves ? [r.fwd, r.bwd] : [r.bwd, r.fwd];
    if (f !== fwd || b !== bwd) return null;
    return { j, pts: leaves ? r.pts : [...r.pts].reverse() };
  };
  const out = [];
  for (let i = 0; i < records.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const { fwd, bwd, group } = records[i];
    let pts = [...records[i].pts];
    for (const back of [false, true]) {
      if (back) pts.reverse();
      let cur = i;
      const [f, b] = back ? [bwd, fwd] : [fwd, bwd];
      while (pts.length < maxPoints) {
        const n = next(cur, key(pts[pts.length - 1]), f, b);
        if (!n) break;
        used[n.j] = 1; cur = n.j;
        for (let q = 1; q < n.pts.length; q++) pts.push(n.pts[q]);
      }
      if (back) pts.reverse();
    }
    out.push(group === undefined ? { fwd, bwd, pts } : { fwd, bwd, pts, group });
  }
  return out;
}

// Why a source must not be used, or null when it is fine.
export function refuse(stats, min = 1) {
  const n = stats.used + stats.odd;
  if (stats.used < min) return `only ${stats.used} usable limits, expected at least ${min}`;
  if (stats.odd / n > MAX_ODD) return `${((stats.odd / n) * 100).toFixed(1)}% of the values are no speed limit any sign shows (${Object.keys(stats.oddValues).slice(0, 8).join(', ')})`;
  return null;
}
