// Place and address search with Photon (OpenStreetMap data, no key), plus search by kind of place
// ("fuel", "Apotheke", "pizza near me", "toilets on route") through the worldwide places in js/poi.js.
// Without a connection, names are looked up among the places stored on the phone.
import { tr, uiLang, decimal } from './i18n.js';
import { CONFIG } from './config.js';
import * as poi from './poi.js';
import { matchCategory, category } from './poicats.js';

let controller = null;

function label(props) {
  const street = [props.street, props.housenumber].filter(Boolean).join(' ');
  const place = [props.postcode, props.city || props.town || props.village || props.locality].filter(Boolean).join(' ');
  const parts = [];
  if (props.name) parts.push(props.name);
  if (street && street !== props.name) parts.push(street);
  const title = parts.shift() || street || place || props.country || tr('Unnamed place');
  const subtitle = [parts.join(', '), place, props.country].filter(Boolean).join(', ');
  return { title, subtitle };
}

function kind(props) {
  const v = props.osm_value || '';
  const k = props.osm_key || '';
  if (k === 'place') return v;
  if (k === 'highway') return 'street';
  if (k === 'building' || props.type === 'house') return 'address';
  return v.replace(/_/g, ' ');
}

// A stored place as a search result.
function fromPoi(p, along) {
  const d = poi.describe(p);
  const where = along && p.ahead != null ? tr('on your route, {d} ahead', { d: p.ahead < 1000 ? `${Math.round(p.ahead / 50) * 50} m` : `${decimal((p.ahead / 1000).toFixed(p.ahead < 10000 ? 1 : 0))} km` }) : '';
  return {
    title: d.title, subtitle: [d.subtitle, where].filter(Boolean).join(' · '), kind: d.kind, icon: d.icon,
    coord: [p.lon, p.lat], extent: null, osm: p.id,
    info: { hours: p.hours || '', phone: p.phone || '', web: p.web || '' },
  };
}

// Results for a search text. opts: { route: { geometry, cum } while navigating, onPartial(results)
// called with the address results first when a search by kind is still loading }.
// Results carry { title, subtitle, kind, icon?, coord, extent, osm, info?, offline? }.
export async function search(query, near, opts = {}) {
  if (controller) controller.abort();
  controller = new AbortController();
  const { signal } = controller;
  const want = near ? matchCategory(query) : null;
  const photon = photonSearch(query, near, signal);
  if (!want) {
    try {
      return await photon;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      const stored = near ? await poi.searchStored(query, near) : [];
      if (!stored.length) throw err;
      return stored.map((p) => ({ ...fromPoi(p), offline: true }));
    }
  }
  // A kind of place: the nearest ones (or the ones on the route ahead) first, then what Photon found.
  const route = opts.route && opts.route.geometry ? opts.route : null;
  const along = !!route && (want.along || opts.preferRoute !== false);
  const places = (along
    ? poi.alongRoute(want.id, route, near, { name: want.rest, signal }).then((r) => (r.pois.length || !want.along ? r : poi.nearby(want.id, near, { name: want.rest, signal })))
    : poi.nearby(want.id, near, { name: want.rest, signal }));
  if (opts.onPartial) photon.then((list) => { if (!signal.aborted) opts.onPartial(list, category(want.id)); }).catch(() => {});
  const [a, b] = await Promise.allSettled([places, photon]);
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const found = a.status === 'fulfilled' ? a.value : { pois: [], offline: true };
  const onRoute = found.pois.length && found.pois[0].ahead != null;
  const out = found.pois.map((p) => ({ ...fromPoi(p, onRoute), offline: found.offline }));
  const ids = new Set(out.map((r) => r.osm));
  const named = b.status === 'fulfilled' ? b.value.filter((r) => !ids.has(r.osm)) : [];
  if (!out.length && a.status === 'rejected' && b.status === 'rejected') throw b.reason;
  // Half a word ("tankst") may still be the start of a name: the address results lead then.
  return want.partial ? [...named, ...out] : [...out, ...named];
}

async function photonSearch(query, near, signal) {
  const params = new URLSearchParams({ q: query, limit: '8' });
  const lang = uiLang() === 'de' ? 'de' : (navigator.language || 'en').slice(0, 2);
  if (['en', 'de', 'fr', 'it'].includes(lang)) params.set('lang', lang);
  if (near) {
    params.set('lat', near[1].toFixed(5));
    params.set('lon', near[0].toFixed(5));
    params.set('location_bias_scale', '0.4');
  }
  const res = await fetch(`${CONFIG.geocoder}?${params}`, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = await res.json();
  const numbers = (l, n) => (Array.isArray(l) && l.length >= n && l.slice(0, n).every(Number.isFinite) ? l.slice(0, n) : null);
  return json.features.filter((f) => numbers(f.geometry?.coordinates, 2)).map((f) => {
    const { title, subtitle } = label(f.properties);
    return {
      title, subtitle, kind: kind(f.properties),
      coord: numbers(f.geometry.coordinates, 2),
      extent: numbers(f.properties.extent, 4), // [minLon, maxLat, maxLon, minLat]
      osm: f.properties.osm_type && f.properties.osm_id ? `${String(f.properties.osm_type).toLowerCase()}${f.properties.osm_id}` : null,
    };
  });
}

export async function reverse(coord) {
  const url = CONFIG.geocoder.replace(/api\/?$/, 'reverse');
  const res = await fetch(`${url}?lat=${coord[1]}&lon=${coord[0]}`);
  if (!res.ok) return null;
  const json = await res.json();
  const f = json.features && json.features[0];
  if (!f) return null;
  return { ...label(f.properties), kind: kind(f.properties), coord };
}
