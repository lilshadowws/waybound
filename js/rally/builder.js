// Drawing a custom route on the map: tap to add points in order, drag a point to move it. The route
// is calculated through the points by the car router as you go, so it follows real roads.

import { tr } from '../i18n.js';
import { thin, encodePolyline, MAX_POINTS } from './routes.js';

export function createBuilder({ map, planVia, openSheet, closeSheet, toast, setOverlay, fmtDistance, imperial, escapeHtml, onSave, onDrive }) {
  let st = null; // { id, name, points, markers, route, error, loading, ctrl, timer, created }

  const EMPTY = { type: 'FeatureCollection', features: [] };

  function marker(p, i) {
    const el = document.createElement('div');
    el.className = 'wp-marker';
    el.textContent = String(i + 1);
    const m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map);
    m.on('dragend', () => {
      const k = st.markers.indexOf(m);
      if (k < 0) return;
      const ll = m.getLngLat();
      st.points[k] = [ll.lng, ll.lat];
      recalc();
    });
    return m;
  }

  function relabel() { st.markers.forEach((m, i) => { m.getElement().textContent = String(i + 1); }); }

  function info() {
    const el = document.getElementById('cr-info');
    if (!el || !st) return;
    const n = st.points.length;
    let t = n === 1 ? tr('1 point') : tr('{n} points', { n });
    if (st.loading) t += ' · ' + tr('calculating…');
    else if (st.error) t += ` · ${st.error}`;
    else if (st.route) t += ` · ${fmtDistance(st.route.distance, imperial())}`;
    else if (n < 2) t += ' · ' + tr('tap the map to add the next point');
    el.textContent = t;
    const save = document.getElementById('cr-save'), drive = document.getElementById('cr-drive');
    if (save) save.disabled = !st.route || st.loading;
    if (drive) drive.disabled = !st.route || st.loading;
  }

  function draw() {
    if (!st || !st.route) { setOverlay('wb-route', EMPTY); return; }
    setOverlay('wb-route', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { walk: false }, geometry: { type: 'LineString', coordinates: st.route.geometry } }] });
  }

  function recalc() {
    if (!st) return;
    clearTimeout(st.timer);
    if (st.ctrl) st.ctrl.abort();
    st.route = null; st.error = '';
    if (st.points.length < 2) { st.loading = false; draw(); info(); return; }
    st.loading = true; info();
    st.timer = setTimeout(async () => {
      const ctrl = new AbortController();
      st.ctrl = ctrl;
      try {
        const r = await planVia('car', st.points, ctrl.signal);
        if (!st || st.ctrl !== ctrl) return;
        st.route = r; st.loading = false;
      } catch (e) {
        if (!st || st.ctrl !== ctrl || e.name === 'AbortError') return;
        st.loading = false; st.error = e.message || tr('No route');
      }
      draw(); info();
    }, 250);
  }

  function add(p) {
    if (!st) return;
    if (st.points.length >= MAX_POINTS) { toast(tr('A custom route can have up to {n} points', { n: MAX_POINTS })); return; }
    st.points.push(p);
    st.markers.push(marker(p, st.points.length - 1));
    recalc();
  }

  function onClick(e) { if (st) add([e.lngLat.lng, e.lngLat.lat]); }
  map.on('click', onClick);

  function render() {
    const editing = !!st.id;
    openSheet('builder', `
      <h2>${tr(editing ? 'Edit custom route' : 'New custom route')}</h2>
      <div class="setting"><input id="cr-name" class="text-in" type="text" maxlength="60" placeholder="${tr('Name, for example Sunday loop')}" value="${escapeHtml(st.name || '')}"></div>
      <p class="note">${tr('Tap the map to add points in the order you want to drive them. Drag a point to move it. The route follows the roads through your points, and rally pace notes are made for all of it.')}</p>
      <div id="cr-info" class="sub"></div>
      <div class="row">
        <button class="btn small" id="cr-undo">${tr('Undo')}</button>
        <button class="btn small" id="cr-loop">${tr('Back to start')}</button>
        <button class="btn small" id="cr-clear">${tr('Clear')}</button>
      </div>
      <div class="row">
        <button class="btn primary" id="cr-save">${tr('Save')}</button>
        <button class="btn" id="cr-drive">${tr('Save and drive')}</button>
        <button class="btn" id="cr-cancel">${tr('Cancel')}</button>
      </div>`);
    const name = document.getElementById('cr-name');
    name.oninput = () => { st.name = name.value; };
    document.getElementById('cr-undo').onclick = () => { if (!st.points.length) return; st.points.pop(); st.markers.pop().remove(); recalc(); };
    document.getElementById('cr-loop').onclick = () => { if (st.points.length >= 2) add(st.points[0].slice()); };
    document.getElementById('cr-clear').onclick = () => { st.markers.forEach((m) => m.remove()); st.markers = []; st.points = []; recalc(); };
    document.getElementById('cr-cancel').onclick = () => cancel(true);
    document.getElementById('cr-save').onclick = () => save(false);
    document.getElementById('cr-drive').onclick = () => save(true);
    info();
  }

  function save(drive) {
    if (!st || !st.route) return;
    const rec = {
      id: st.id || undefined, created: st.created, name: (st.name || '').trim() || tr('Route {date}', { date: new Date().toLocaleDateString() }),
      points: st.points.map((p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]),
      distance: Math.round(st.route.distance), geometry: encodePolyline(st.route.geometry),
    };
    const saved = onSave(rec);
    cancel(false);
    if (drive) onDrive(saved); else toast(tr('Saved "{name}"', { name: saved.name }));
  }

  // Start drawing: a new route, a stored one to edit, or the points of an imported GPX track.
  function open(rec = null) {
    cancel(false);
    st = { id: rec?.id || null, created: rec?.created, name: rec?.name || '', points: [], markers: [], route: null, error: '', loading: false, ctrl: null, timer: 0 };
    const pts = rec?.points ? thin(rec.points, MAX_POINTS) : [];
    pts.forEach((p, i) => { st.points.push(p); st.markers.push(marker(p, i)); });
    render();
    if (pts.length) {
      const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
      pts.forEach((p) => b.extend(p));
      map.fitBounds(b, { padding: { top: 80, bottom: window.innerHeight * 0.45, left: 40, right: 60 }, maxZoom: 16, duration: 700 });
    }
    recalc();
  }

  function cancel(close = true) {
    if (!st) return;
    clearTimeout(st.timer);
    if (st.ctrl) st.ctrl.abort();
    st.markers.forEach((m) => m.remove());
    st = null;
    setOverlay('wb-route', EMPTY);
    if (close) closeSheet();
  }

  return { open, cancel, get active() { return !!st; }, relabel };
}
