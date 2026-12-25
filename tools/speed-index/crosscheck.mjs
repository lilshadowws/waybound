// Compares a source with OpenStreetMap at random spots: the last guard against a source that looks right
// but is not (averages that happen to be round, swapped columns, shifted coordinates). Limits do change
// and both sides have mistakes, so they never agree everywhere, but a sound source agrees mostly.

import { tagLimit } from '../../js/limitrules.js';

const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export const MIN_AGREE = 0.7, MIN_PART = 0.75, ENOUGH = 40;
const rad = Math.PI / 180;

async function overpass(query) {
  for (let n = 0; n < 6; n++) {
    try {
      const res = await fetch(HOSTS[n % HOSTS.length], { method: 'POST', headers: { 'User-Agent': 'speed-index-builder' }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(90e3) });
      if (res.ok) return (await res.json()).elements;
    } catch { /* the next server */ }
    await new Promise((r) => setTimeout(r, 5000));
  }
  return null;
}

// A spot in the middle of a line: position, bearing along the line, and the limits there.
function spot(r) {
  const i = Math.max(1, r.pts.length >> 1), a = r.pts[i - 1], b = r.pts[i];
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], brg: bearing(a, b), fwd: r.fwd, bwd: r.bwd };
}
const bearing = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * rad), b[1] - a[1]) / rad + 360) % 360;
const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// What OpenStreetMap says at a spot, on the closest road that runs the same way within 12 m: { fwd, bwd } along
// the source's line, or null.
export function osmAt(s, ways) {
  const k = Math.cos(s.at[1] * rad) * 111320;
  let best = null;
  for (const w of ways) for (let i = 1; i < w.geometry.length; i++) {
    const a = [(w.geometry[i - 1].lon - s.at[0]) * k, (w.geometry[i - 1].lat - s.at[1]) * 110540], b = [(w.geometry[i].lon - s.at[0]) * k, (w.geometry[i].lat - s.at[1]) * 110540];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2)), d = Math.hypot(a[0] + dx * t, a[1] + dy * t);
    if (d > 12 || (best && d >= best.d)) continue;
    const diff = turn((Math.atan2(dx, dy) / rad + 360) % 360, s.brg);
    if (diff > 20 && diff < 160) continue;
    best = { d, same: diff <= 90, tags: w.tags };
  }
  if (!best) return null;
  const f = tagLimit(best.tags, best.same, null)?.kmh ?? null, b = tagLimit(best.tags, !best.same, null)?.kmh ?? null;
  return { fwd: f, bwd: b };
}

// Returns { n, agree, wrong: [...] }, or null when OpenStreetMap could not be asked.
export async function crosscheck(records, spots = 400, random = Math.random) {
  const picked = Array.from({ length: Math.min(spots, records.length) }, () => spot(records[Math.floor(random() * records.length)]));
  let n = 0, agree = 0;
  const wrong = {};
  for (let i = 0; i < picked.length; i += 80) {
    const part = picked.slice(i, i + 80);
    const ways = await overpass(`[out:json][timeout:80];(${part.map((s) => `way(around:15,${s.at[1].toFixed(6)},${s.at[0].toFixed(6)})[highway][~"^maxspeed"~"."];`).join('')});out tags geom;`);
    if (!ways) return null;
    for (const s of part) {
      const o = osmAt(s, ways);
      if (!o) continue;
      const [mine, theirs] = s.fwd && o.fwd ? [s.fwd, o.fwd] : [s.bwd, o.bwd];
      if (!mine || !theirs) continue;
      n++;
      if (Math.abs(mine - theirs) <= 1) agree++; else { const k = `${mine} here, ${Math.round(theirs)} in OSM`; wrong[k] = (wrong[k] || 0) + 1; }
    }
  }
  return { n, agree, wrong };
}
