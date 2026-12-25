// Rules for reading a speed limit out of OpenStreetMap tags. Pure functions with no browser
// dependencies, shared by the app (js/limits.js) and the static speed index builder
// (tools/speed-index/build.mjs), so both read the tags the same way.
//
// - maxspeed, maxspeed:forward/backward: "50", "30 mph", "AT:urban", "DE:zone30", "none", ...
// - maxspeed:conditional (and :forward/:backward): "30 @ (Mo-Fr 07:00-19:00)". Only time and
//   weekday conditions are understood; others (wet, snow, hgv, weight) are ignored, since the
//   app cannot know whether they apply.
// - zone:maxspeed, source:maxspeed, maxspeed:type, zone:traffic: "DE:30", "AT:urban", "DE:rural".
// - maxspeed:advisory: a recommended speed, kept apart from the limit.
//
// Country codes in values ("AT:rural") use that country's legal default, from the OpenStreetMap
// wiki page "Default speed limits" (cars, km/h). A "rural" road is 100 in Austria and Germany
// but 80 in Switzerland or France.

// [urban, rural, trunk (expressway), motorway] in km/h; null = no general limit.
const COUNTRY = {
  AT: [50, 100, 100, 130], DE: [50, 100, null, null], CH: [50, 80, 100, 120], FR: [50, 80, 110, 130],
  IT: [50, 90, 110, 130], ES: [50, 90, 100, 120], NL: [50, 80, 100, 100], BE: [50, 90, 120, 120],
  LU: [50, 90, 110, 130], PL: [50, 90, 120, 140], CZ: [50, 90, 110, 130], SK: [50, 90, 90, 130],
  HU: [50, 90, 110, 130], SI: [50, 90, 110, 130], HR: [50, 90, 110, 130], PT: [50, 90, 100, 120],
  DK: [50, 80, 90, 130], SE: [50, 70, 90, 110], NO: [50, 80, 90, 110], FI: [50, 80, 100, 120],
  IE: [50, 80, 100, 120], LI: [50, 80, 80, 80], GB: [48, 97, 113, 112],
  // Same wiki page, read in December 2026. null where it gives no value, or one that is disputed.
  AD: [50, null, null, null], AL: [40, 80, 90, 110], AM: [60, 90, null, 110], AU: [50, 100, null, null], AZ: [60, 90, null, 110],
  BA: [50, 80, 100, 130], BG: [50, 90, 120, 140], BY: [60, 90, null, 110], CA: [50, null, null, null], CL: [50, 100, 120, null],
  CO: [50, 90, null, 120], CY: [50, 80, null, 100], EE: [50, 90, null, null], GE: [60, 90, null, 110], GR: [50, 90, 110, 130],
  IL: [50, 80, 90, 110], IS: [50, null, null, null], KR: [50, 60, null, null], KZ: [60, 110, null, 140], LT: [50, 90, 120, 130],
  LV: [50, 90, null, null], MA: [60, 100, null, 120], MD: [50, 90, 110, null], ME: [50, 80, 100, 130], MK: [50, 90, 110, 130],
  MT: [50, 80, null, null], MX: [50, 80, null, 110], NZ: [50, 100, null, null], RO: [50, 90, null, 130], RS: [50, 80, 100, null],
  TN: [50, 90, null, 110], TR: [50, 90, 110, null], UA: [50, 90, 110, 130],
  // Regions with their own rules, for values like "BE-VLG:rural"
  'BE-VLG': [50, 70, 120, 120], 'BE-WAL': [50, 90, 120, 120], 'BE-BRU': [30, 70, 120, 120],
  'AU-NT': [50, 110, null, null], 'AU-WA': [50, 110, null, null],
};
const TYPE = { urban: 0, rural: 1, trunk: 2, motorway: 3 };

// Parses an OSM maxspeed value into km/h, or null when unknown or not limited.
export function parseMaxspeed(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  let m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|kph)?$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    return m[2] === 'mph' ? Math.round(n * 1.609344) : n;
  }
  m = /^([a-z]{2})(-[a-z0-9]+)?:(.+)$/.exec(s);
  if (!m) return null; // none, walk, signals, variable, ...
  const cc = m[1].toUpperCase(), k = m[3];
  const row = COUNTRY[cc + (m[2] || '').toUpperCase()] || COUNTRY[cc];
  if (/^\d+$/.test(k)) return Number(k);                           // zone:maxspeed=DE:30
  let z = /^zone:?(\d+)$/.exec(k);                                  // DE:zone30, DE:zone:30
  if (z) return Number(z[1]);
  if (k === 'living_street') return 20;
  if (k === 'bicycle_road' || k === 'cyclestreet') return 30;
  if (k === 'nsl_single') return 97;                                // UK national speed limit, 60 mph
  if (k === 'nsl_dual' || k === 'nsl_restricted') return k === 'nsl_dual' ? 113 : 48;
  if (k in TYPE) {
    if (row) return row[TYPE[k]];
    // Unknown country: only the near universal urban value.
    return k === 'urban' ? 50 : (k === 'rural' ? 100 : (k === 'trunk' ? 100 : 130));
  }
  return null;
}

const DAYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];

// Whether a time condition like "Mo-Fr 07:00-19:00" or "22:00-06:00" holds at `when`.
// Returns null for conditions it does not understand.
export function timeCondition(cond, when = new Date()) {
  const s = cond.trim().replace(/^\(|\)$/g, '').trim().toLowerCase();
  if (!s) return null;
  let dayOk = true;
  let rest = s;
  const dm = /^((?:mo|tu|we|th|fr|sa|su)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?(?:\s*,\s*(?:mo|tu|we|th|fr|sa|su)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?)*)\s*(.*)$/.exec(s);
  if (dm) {
    const today = when.getDay();
    dayOk = dm[1].split(',').some((part) => {
      const [a, b] = part.split('-').map((d) => DAYS.indexOf(d.trim()));
      if (b == null || b === -1) return a === today;
      return a <= b ? today >= a && today <= b : today >= a || today <= b;
    });
    rest = dm[2].trim();
  }
  if (!rest) return dayOk;
  const mins = when.getHours() * 60 + when.getMinutes();
  let inTime = false;
  for (const part of rest.split(',')) {
    const t = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(part.trim());
    if (!t) return null;
    const a = Number(t[1]) * 60 + Number(t[2]), b = Number(t[3]) * 60 + Number(t[4]);
    if (a <= b ? mins >= a && mins < b : mins >= a || mins < b) inTime = true;
  }
  return dayOk && inTime;
}

// The value of a maxspeed:conditional tag that applies now, in km/h, or null.
export function conditionalLimit(v, when = new Date()) {
  if (!v) return null;
  // Split on ";" outside parentheses.
  const parts = []; let depth = 0, cur = '';
  for (const ch of String(v)) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const at = p.indexOf('@');
    if (at < 0) continue;
    const kmh = parseMaxspeed(p.slice(0, at));
    if (kmh == null) continue;
    if (timeCondition(p.slice(at + 1), when) === true) return kmh;
  }
  return null;
}

// The limit a way's tags give, for travel along (forward) or against its drawn direction.
// Returns { kmh, conditional } or null. Tags that only hint at a limit (zone:maxspeed,
// source:maxspeed, maxspeed:type, zone:traffic) count, since they name a legal limit too.
// Pass when = null to ignore conditional limits (the speed index builder does: it cannot know the time).
export function tagLimit(tags, forward = true, when = new Date()) {
  const t = tags || {};
  const dir = forward ? 'forward' : 'backward';
  const c = when ? (conditionalLimit(t[`maxspeed:${dir}:conditional`], when) ?? conditionalLimit(t["maxspeed:conditional"], when)) : null;
  if (c != null) return { kmh: c, conditional: true };
  const v = parseMaxspeed(t[`maxspeed:${dir}`] ?? t.maxspeed);
  if (v != null) return { kmh: v, conditional: false };
  const hint = parseMaxspeed(t['zone:maxspeed']) ?? parseMaxspeed(t['source:maxspeed']) ?? parseMaxspeed(t['maxspeed:type']) ?? parseMaxspeed(t['zone:traffic']);
  return hint != null ? { kmh: hint, conditional: false } : null;
}

// Whether the way says anything about its limit (then no default is guessed, e.g. maxspeed=none).
export const hasLimitTags = (tags) => Object.keys(tags || {}).some((k) => k.startsWith('maxspeed') || k === 'zone:maxspeed' || k === 'source:maxspeed' || k === 'zone:traffic');

export function advisoryOf(tags, forward = true) {
  const t = tags || {};
  return parseMaxspeed(t[`maxspeed:advisory:${forward ? 'forward' : 'backward'}`] ?? t['maxspeed:advisory']);
}

// Legal defaults for roads without any limit tag, by country and highway class. Only the
// classes whose limit does not depend on whether the road is in a town: a primary road can be
// 50 or 100, so it stays unknown.
// An ordinary residential street has one lane each way, which is 30 in Spain and Greece.
const RESIDENTIAL = { ES: 30, GR: 30 };
const NO_LIVING_STREET = ['AD', 'AL', 'AU', 'BA', 'CA', 'CL', 'CO', 'CY', 'IS', 'KR', 'MA', 'ME', 'MK', 'MT', 'MX', 'RS', 'TN', 'TR'];
const LIVING_STREET = { GB: 8, NZ: 10, IL: 30 };
export const IMPLIED = (() => {
  const t = {};
  for (const [c, row] of Object.entries(COUNTRY)) {
    t[c] = { residential: RESIDENTIAL[c] || row[0] };
    if (!NO_LIVING_STREET.includes(c)) t[c].living_street = LIVING_STREET[c] || 20;
    if (row[3] != null) t[c].motorway = row[3];
  }
  t.AT.motorway_link = 100;
  return t;
})();

export const impliedLimit = (country, highway) => (country && IMPLIED[country]?.[highway]) ?? null;
