// The trip you are on, kept on the phone so a refresh, a crash or the browser throwing the page away does
// not lose it. Only what is needed to carry on is stored, and it is gone when the trip ends.
const KEY = 'wb.trip', VERSION = 1;
export const AUTO_AGE = 20 * 60e3;  // carry on by itself when it was running this recently
export const MAX_AGE = 12 * 3600e3; // later than this it is an old trip, not an interrupted one

const round = (c) => [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6];
function slimStep(st) {
  const m = st.maneuver || {};
  const out = {
    distance: st.distance, duration: st.duration, name: st.name || '', ref: st.ref,
    maneuver: { type: m.type, modifier: m.modifier, exit: m.exit, location: m.location, bearing_before: m.bearing_before, bearing_after: m.bearing_after },
  };
  const lanes = st.intersections && st.intersections[0] && st.intersections[0].lanes;
  if (lanes) out.intersections = [{ lanes }];
  return out;
}

export function packTrip(nav, now = Date.now()) {
  const r = nav.route;
  return {
    v: VERSION, t: now, mode: nav.mode, along: Math.round(nav.progress.along), dest: nav.dest,
    custom: nav.custom ? { id: nav.custom.id, points: nav.custom.points } : null,
    route: {
      mode: r.mode, alternative: 0, duration: r.duration, distance: r.distance, summary: r.summary || '',
      geometry: r.geometry.map(round), steps: (r.steps || []).map(slimStep),
      ...(r.mode === 'transit' ? {
        start: r.start, end: r.end, transfers: r.transfers,
        legs: r.legs.map(({ walk, walkNav, ...l }) => ({ ...l, geometry: l.geometry.map(round) })),
      } : {}),
    },
  };
}

export function unpackTrip(x, now = Date.now()) {
  if (!x || x.v !== VERSION || !(now - x.t < MAX_AGE) || !x.dest || !Array.isArray(x.dest.coord)) return null;
  const r = x.route;
  if (!r || !Array.isArray(r.geometry) || r.geometry.length < 2 || !Array.isArray(r.steps)) return null;
  if (r.mode === 'transit') {
    if (!Array.isArray(r.legs) || !r.legs.length) return null;
    r.start = new Date(r.start); r.end = new Date(r.end);
    r.legs = r.legs.map((l) => ({ ...l, start: new Date(l.start), end: new Date(l.end) }));
    if (!(r.end.getTime() > now)) return null; // that connection has arrived
  } else if (!r.steps.length) return null;
  return x;
}

export function createTripStore(storage, now = () => Date.now()) {
  let body = null, id = null; // the route part is only written again when the route changes
  const put = (k, v) => { try { storage.setItem(k, v); return true; } catch { return false; } };
  return {
    save(nav) {
      const p = packTrip(nav, now());
      if (id !== nav.id) { body = put(KEY, JSON.stringify(p)); id = nav.id; }
      if (body) put(KEY + '.at', JSON.stringify({ t: p.t, along: p.along }));
      return !!body;
    },
    // Cheap: only the time and how far you are.
    touch(nav) {
      if (id !== nav.id) return this.save(nav);
      return body ? put(KEY + '.at', JSON.stringify({ t: now(), along: Math.round(nav.progress.along) })) : false;
    },
    load() {
      try {
        const x = JSON.parse(storage.getItem(KEY) || 'null');
        const at = JSON.parse(storage.getItem(KEY + '.at') || 'null');
        if (x && at) { x.t = at.t; x.along = at.along; }
        const trip = unpackTrip(x, now());
        if (!trip) { this.clear(); return null; }
        // Restored again and again within a minute: something in it breaks the app, so ask instead of insisting.
        const tries = JSON.parse(storage.getItem(KEY + '.tries') || '[]').filter((t) => now() - t < 60000);
        put(KEY + '.tries', JSON.stringify([...tries, now()]));
        return { ...trip, auto: now() - trip.t < AUTO_AGE && tries.length < 2 };
      } catch { this.clear(); return null; }
    },
    clear() {
      id = null; body = null;
      for (const k of [KEY, KEY + '.at', KEY + '.tries']) { try { storage.removeItem(k); } catch { /* blocked */ } }
    },
  };
}
