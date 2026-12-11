// Place and address search with Photon (OpenStreetMap data, no key).
import { CONFIG } from './config.js';

let controller = null;

function label(props) {
  const street = [props.street, props.housenumber].filter(Boolean).join(' ');
  const place = [props.postcode, props.city || props.town || props.village || props.locality].filter(Boolean).join(' ');
  const parts = [];
  if (props.name) parts.push(props.name);
  if (street && street !== props.name) parts.push(street);
  const title = parts.shift() || street || place || props.country || 'Unnamed place';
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

export async function search(query, near) {
  if (controller) controller.abort();
  controller = new AbortController();
  const params = new URLSearchParams({ q: query, limit: '8' });
  const lang = (navigator.language || 'en').slice(0, 2);
  if (['en', 'de', 'fr', 'it'].includes(lang)) params.set('lang', lang);
  if (near) {
    params.set('lat', near[1].toFixed(5));
    params.set('lon', near[0].toFixed(5));
    params.set('location_bias_scale', '0.4');
  }
  const res = await fetch(`${CONFIG.geocoder}?${params}`, { signal: controller.signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = await res.json();
  return json.features.map((f) => {
    const { title, subtitle } = label(f.properties);
    return {
      title, subtitle, kind: kind(f.properties),
      coord: f.geometry.coordinates,
      extent: f.properties.extent || null, // [minLon, maxLat, maxLon, minLat]
      osm: f.properties.osm_type && f.properties.osm_id ? `${f.properties.osm_type}${f.properties.osm_id}` : null,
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
