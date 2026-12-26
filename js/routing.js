// Routing for every transport mode, compared side by side.
//  - car, bike, foot: FOSSGIS OSRM servers (turn-by-turn steps)
//  - transit: Transitous (MOTIS), public transport with walking legs
import { tr, uiLang } from './i18n.js';
import { stepSpeech } from './voice.js';
import { CONFIG } from './config.js';
import { decodePolyline } from './geo.js';

export const MODES = {
  car: { label: 'Car', icon: '🚗' },
  transit: { label: 'Transit', icon: '🚆' },
  bike: { label: 'Bike', icon: '🚲' },
  foot: { label: 'Walk', icon: '🚶' },
};

// Every request gives up after 15 seconds: on a weak connection a late answer is no use, a new try is.
const LIMIT = 15000;
async function ask(url, signal) {
  const c = new AbortController(), stop = () => c.abort();
  const timer = setTimeout(stop, LIMIT);
  if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
  try {
    const res = await fetch(url, { signal: c.signal });
    const text = await res.text(); // inside the time limit too: headers can arrive and the rest never
    return { ok: res.ok, status: res.status, json: async () => JSON.parse(text) };
  } catch (e) {
    if (e.name === 'AbortError' && !(signal && signal.aborted)) throw new Error(tr('The route service did not answer in time'));
    throw e;
  } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); }
}

// heading: the way you are driving, so a new route does not begin with turning round where you cannot.
async function osrm(mode, from, to, signal, { heading = null } = {}) {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `${CONFIG.osrm[mode]}${coords}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  let res = heading === null ? null : await ask(`${url}&bearings=${Math.round(heading) % 360},60;`, signal);
  if (!res || !res.ok) res = await ask(url, signal); // no road runs that way here: from the nearest one, then
  if (!res.ok) throw new Error(tr('{mode}: routing failed ({code})', { mode: tr(MODES[mode].label), code: res.status }));
  const json = await res.json();
  if (json.code !== 'Ok' || !json.routes.length) throw new Error(tr('No route for {mode}', { mode: tr(MODES[mode].label) }));
  return json.routes.map((r, i) => ({
    mode,
    alternative: i,
    duration: r.duration,
    distance: r.distance,
    geometry: r.geometry.coordinates,
    steps: r.legs.flatMap((l) => l.steps),
    summary: r.legs.map((l) => l.summary).filter(Boolean).join(', '),
  }));
}

const hex = (c) => (/^[0-9a-f]{6}$/i.test(c) ? `#${c}` : null); // a line's colour goes into the page's styles, so nothing else gets through

function transitLegLabel(leg) {
  if (leg.mode === 'WALK') return tr('Walk');
  if (leg.mode === 'BIKE') return tr('Bike');
  if (leg.mode === 'CAR') return tr('Car');
  return leg.displayName || leg.routeShortName || leg.tripShortName || leg.mode.toLowerCase();
}

async function transit(from, to, signal) {
  const params = new URLSearchParams({
    fromPlace: `${from[1]},${from[0]}`,
    toPlace: `${to[1]},${to[0]}`,
    time: new Date().toISOString(),
    numItineraries: '4',
  });
  let res = await ask(`${CONFIG.transit}v6/plan?${params}`, signal);
  if (res.status === 404) res = await ask(`${CONFIG.transit}v5/plan?${params}`, signal);
  if (!res.ok) throw new Error(tr('{mode}: routing failed ({code})', { mode: tr('Transit'), code: res.status }));
  const json = await res.json();
  const its = (json.itineraries || []).filter((it) => it.legs.some((l) => !['WALK', 'BIKE', 'CAR'].includes(l.mode)));
  if (!its.length) throw new Error(tr('No public transport connection found'));
  return its.map((it, i) => {
    const legs = it.legs.map((l) => ({
      mode: l.mode,
      label: transitLegLabel(l),
      headsign: l.headsign || '',
      from: l.from?.name || '',
      to: l.to?.name || '',
      fromPos: Number.isFinite(l.from?.lon) ? [l.from.lon, l.from.lat] : null,
      toPos: Number.isFinite(l.to?.lon) ? [l.to.lon, l.to.lat] : null,
      fromTrack: l.from?.track || l.from?.scheduledTrack || '',
      toTrack: l.to?.track || l.to?.scheduledTrack || '',
      stops: Array.isArray(l.intermediateStops) ? l.intermediateStops.length + 1 : 0, // stops you ride through, counting the last
      agency: l.agencyName || '',
      longName: l.routeLongName || '',
      start: new Date(l.startTime),
      end: new Date(l.endTime),
      duration: l.duration,
      distance: l.distance || 0,
      color: hex(l.routeColor),
      textColor: hex(l.routeTextColor),
      geometry: l.legGeometry ? decodePolyline(l.legGeometry.points, l.legGeometry.precision ?? 7) : [],
    }));
    const geometry = legs.flatMap((l) => l.geometry);
    return {
      mode: 'transit',
      alternative: i,
      duration: it.duration,
      distance: legs.reduce((s, l) => s + l.distance, 0),
      start: new Date(it.startTime),
      end: new Date(it.endTime),
      transfers: Number(it.transfers) || 0,
      geometry,
      legs,
      steps: [],
      summary: legs.filter((l) => l.mode !== 'WALK').map((l) => l.label).join(' → '),
    };
  });
}

// An emoji for a public transport leg.
export function legIcon(mode) {
  const m = String(mode || '').toUpperCase();
  if (m === 'WALK') return '🚶';
  if (m === 'BIKE') return '🚲';
  if (m === 'CAR') return '🚗';
  if (m === 'BUS' || m === 'COACH') return '🚌';
  if (m === 'TRAM' || m === 'CABLE_CAR') return '🚊';
  if (m === 'SUBWAY' || m === 'METRO') return '🚇';
  if (m === 'FERRY') return '⛴';
  if (m === 'AIRPLANE') return '✈';
  return '🚆'; // rail of every kind
}

let controller = null;

// Ask every mode at once. Calls onResult(mode, routes|null, error|null) as each
// mode answers, so the list fills in progressively.
export function planAll(from, to, modes, onResult) {
  if (controller) controller.abort();
  controller = new AbortController();
  const { signal } = controller;
  return Promise.all(modes.map(async (mode) => {
    try {
      const routes = mode === 'transit' ? await transit(from, to, signal) : await osrm(mode, from, to, signal);
      if (!signal.aborted) onResult(mode, routes, null);
    } catch (err) {
      if (!signal.aborted && err.name !== 'AbortError') onResult(mode, null, err);
    }
  }));
}

export function planOne(mode, from, to, opts) {
  return mode === 'transit' ? transit(from, to) : osrm(mode, from, to, undefined, opts);
}

// One route through several points in order (custom routes): car, bike or foot.
export async function planVia(mode, points, signal) {
  if (!points || points.length < 2) throw new Error(tr('A route needs at least two points'));
  const coords = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
  const url = `${CONFIG.osrm[mode]}${coords}?overview=full&geometries=geojson&steps=true&continue_straight=true`;
  const res = await ask(url, signal);
  if (!res.ok) throw new Error(tr('{mode}: routing failed ({code})', { mode: tr(MODES[mode].label), code: res.status }));
  const json = await res.json();
  if (json.code !== 'Ok' || !json.routes.length) throw new Error(tr('No route through these points'));
  const r = json.routes[0];
  // The arrive/depart steps between legs are via points, not maneuvers: only the first depart and the
  // last arrive stay; the distance of a dropped depart goes to the step before it.
  const steps = [];
  r.legs.forEach((l, i) => l.steps.forEach((st) => {
    if (st.maneuver.type === 'arrive' && i < r.legs.length - 1) return;
    if (st.maneuver.type === 'depart' && i > 0 && steps.length) {
      const prev = steps[steps.length - 1];
      steps[steps.length - 1] = { ...prev, distance: prev.distance + st.distance, duration: prev.duration + st.duration };
      return;
    }
    steps.push(st);
  }));
  return {
    mode, alternative: 0, duration: r.duration, distance: r.distance, geometry: r.geometry.coordinates, steps,
    summary: r.legs.map((l) => l.summary).filter(Boolean).join(', '),
    snapped: (json.waypoints || []).map((w) => w.location),
  };
}

// ---------- Turn instructions from OSRM steps ----------

const ARROWS = {
  'uturn': '⮌', 'sharp right': '↱', 'right': '↱', 'slight right': '↗', 'straight': '↑',
  'slight left': '↖', 'left': '↰', 'sharp left': '↰',
};

export function stepArrow(step) {
  const t = step.maneuver.type;
  if (t === 'arrive') return '⚑';
  if (t === 'depart') return '↑';
  if (t === 'roundabout' || t === 'rotary' || t === 'roundabout turn' || t === 'exit roundabout' || t === 'exit rotary') return '⟳';
  return ARROWS[step.maneuver.modifier] || '↑';
}

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

// What the banner and the step lists show. Other languages than English use the spoken sentences.
export function stepText(step) {
  if (uiLang() === 'de') return stepSpeech(step, 'de-DE');
  const m = step.maneuver;
  const name = step.name || step.ref || '';
  const onto = name ? ` onto ${name}` : '';
  const mod = m.modifier || 'straight';
  switch (m.type) {
    case 'depart': return name ? `Head out on ${name}` : 'Head out';
    case 'arrive': return 'You have arrived';
    case 'roundabout':
    case 'rotary':
      return m.exit ? `At the roundabout take the ${ORD[m.exit] || m.exit + 'th'} exit${onto}` : `Enter the roundabout${onto}`;
    case 'exit roundabout':
    case 'exit rotary': return `Exit the roundabout${onto}`;
    case 'merge': return `Merge${onto}`;
    case 'on ramp': return `Take the ramp${onto}`;
    case 'off ramp': return `Take the exit${onto}`;
    case 'fork': return `Keep ${mod.includes('left') ? 'left' : 'right'} at the fork${onto}`;
    case 'end of road': return `At the end of the road turn ${mod}${onto}`;
    case 'continue':
    case 'new name':
      return mod === 'straight' ? `Continue${name ? ' on ' + name : ''}` : `Keep ${mod}${onto}`;
    default:
      if (mod === 'straight') return `Go straight${onto}`;
      if (mod === 'uturn') return 'Make a U-turn';
      return `Turn ${mod}${onto}`;
  }
}
