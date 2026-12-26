// Everything about friends and parties you can see: the people on the map, the bar at the top, the Friends panel
// with its pages (party, chat, host, a player, your profile), and what the others' actions do on this phone.
// The app hands in what it needs from the rest (see createPartyUI in js/app.js).
import { tr } from '../i18n.js';
import { distance, fmtDistance, fmtDuration, fmtClock, fmtAgo, escapeHtml as esc, decodePolyline } from '../geo.js';
import { icon } from '../icons.js';
import { chatPage, chatsPage, keyOf, lastOf, whenText } from './chat.js';
import { RemoteTrack, etaList, targetOf, viaPoints, packLine } from './live.js';

const COLORS = ['#ef4444', '#f97316', '#eab308', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#78716c'];
export const ICONS = { arrow: '', car: '🚗', sport: '🏎️', moto: '🏍️', bike: '🚲', truck: '🚚', van: '🚐', walk: '🚶', rocket: '🚀', dragon: '🐉', ghost: '👻', fox: '🦊', cat: '🐱', wolf: '🐺', robot: '🤖', crown: '👑' };
// Quick messages travel as a code, so everybody reads them in their own language. The database only lets these through:
// a new one also has to be added to private.is_quick in a migration.
export const QUICK = {
  ok: ['👍', 'OK'], wait: ['✋', 'Wait for me'], coming: ['🏁', 'On my way'], fuel: ['⛽', 'I need fuel'], break: ['☕', "Let's take a break"], lost: ['🧭', 'I took a wrong turn'],
  slow: ['🐢', 'Slow down please'], jam: ['🚦', 'Traffic jam here'], follow: ['➡️', 'Follow me'], arrived: ['📍', 'I have arrived'], help: ['🆘', 'I need help'],
};
export const EVENTS = { joined: '{name} joined', left: '{name} left', removed: '{name} was removed', host: '{name} is the host now' };
export const STATUS = { online: 'online', away: 'app in the background', reconnecting: 'reconnecting', offline: 'offline' };
const one = (list, key) => (Object.hasOwn(list, key) ? list[key] : undefined); // what others send may name anything, also what every object has
const store = { get: (k, d) => { try { const v = localStorage.getItem('wb.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('wb.' + k, JSON.stringify(v)); } catch { /* full */ } } };

// Turns what is on the screen into the new HTML by changing only what differs. So a button stays the same button
// while a finger is on it, and scrolling, focus and what is being typed are kept.
function patch(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const same = (a, b) => a && a.nodeType === b.nodeType && a.nodeName === b.nodeName && a.dataset?.form === b.dataset?.form;
  (function walk(now, want) {
    const list = [...want.childNodes];
    list.forEach((w, i) => {
      const n = now.childNodes[i];
      if (!same(n, w)) { if (n) n.replaceWith(w); else now.append(w); return; }
      if (w.nodeType !== 1) { if (n.data !== w.data) n.data = w.data; return; }
      if (n.nodeName === 'TEXTAREA') return; // what is being typed
      for (const { name } of [...n.attributes]) if (!w.hasAttribute(name)) n.removeAttribute(name);
      for (const { name, value } of w.attributes) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
      walk(n, w);
    });
    while (now.childNodes.length > list.length) now.lastChild.remove();
  })(el, t.content);
}

export function createPartyUI(app) {
  const { S, $, map, social, toast } = app;
  const st = () => social.state;
  const me = () => st().user?.id;
  let view = 'home', arg = null;      // page of the Friends panel
  let authMode = '', message = '';    // sign-in form and its error
  const canPlan = () => { const p = st().party; return !!p && (p.role !== 'member' || p.settings.plan !== 'host'); };
  const isHost = () => st().party?.role === 'host';
  const isMod = () => ['host', 'mod'].includes(st().party?.role);
  const nameOf = (m) => esc(m?.username || '?');
  const face = (p, cls = '') => `<span class="avatar ${cls}" style="background:${/^#[0-9a-f]{6}$/i.test(p?.color) ? p.color : '#888'}">${one(ICONS, p?.icon) || esc((p?.username || '?').slice(0, 2).toUpperCase())}</span>`;
  const tell = (e) => toast(e.message);

  // ------------------------------------------------------------------------------------------------
  // People on the map: drawn smoothly between their messages, with name, colour, icon and direction
  // ------------------------------------------------------------------------------------------------
  const people = new Map(); // id -> { track, el, marker, trail, look }
  function syncPeople() {
    const s = st(), t = social.now(), shown = new Set();
    for (const [id, loc] of s.locations) {
      const prof = id === me() ? null : social.profileOf(id);
      if (!prof) continue;
      shown.add(id);
      let p = people.get(id);
      if (!p) {
        const el = document.createElement('button');
        el.type = 'button'; el.className = 'friend-marker';
        el.innerHTML = '<span class="fm-dir"></span><span class="avatar"></span><span class="name"></span>';
        el.onclick = (e) => { e.stopPropagation(); showPerson(id); };
        p = { el, track: new RemoteTrack(), trail: [], look: '', dir: el.querySelector('.fm-dir'), marker: new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, -20] }).setLngLat([loc.lon, loc.lat]).addTo(map) };
        people.set(id, p);
      }
      if (p.track.add({ lat: loc.lat, lon: loc.lon, h: loc.heading, s: loc.speed, t: loc.t }, t)) {
        const c = [loc.lon, loc.lat], last = p.trail[p.trail.length - 1];
        if (!last || distance(last, c) > 15) { p.trail.push(c); if (p.trail.length > 300) p.trail.shift(); trailsDirty = true; }
      }
    }
    for (const [id, p] of people) if (!shown.has(id)) { p.marker.remove(); people.delete(id); trailsDirty = true; }
    paintMarkers();
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function paintMarkers() {
    const t = social.now();
    for (const [id, p] of people) {
      const prof = social.profileOf(id), loc = st().locations.get(id);
      if (!prof || !loc) continue;
      const old = t - loc.t > 120000 || prof.status === 'offline';
      const look = [prof.color, prof.icon, prof.username, old, prof.status, loc.heading != null && loc.speed > 1].join();
      if (look === p.look) continue;
      p.look = look;
      p.el.style.setProperty('--c', prof.color);
      p.el.className = `friend-marker${old ? ' stale' : ''}${loc.heading != null && loc.speed > 1 ? ' moving' : ''} maplibregl-marker maplibregl-marker-anchor-top`;
      p.el.querySelector('.avatar').outerHTML = face(prof);
      p.el.querySelector('.name').textContent = prof.username;
      p.el.setAttribute('aria-label', prof.username);
    }
  }
  let frame = 0, lastDraw = 0, trailsDirty = false;
  function draw(ts) {
    frame = 0;
    if (document.hidden || !people.size) return; // drawn again when a message arrives or the app comes back
    let moving = false;
    if (ts - lastDraw > 45) { // about 20 pictures a second are smooth enough for markers and save battery
      lastDraw = ts;
      const t = social.now(), turn = map.getBearing();
      for (const p of people.values()) {
        const at = p.track.at(t);
        if (!at) continue;
        if (!p.at || Math.abs(at.pos[0] - p.at[0]) + Math.abs(at.pos[1] - p.at[1]) > 1e-7) { p.at = at.pos.slice(); p.marker.setLngLat(at.pos); }
        const deg = Math.round((at.course ?? 0) - turn);
        if (deg !== p.deg) { p.deg = deg; p.dir.style.transform = `rotate(${deg}deg)`; }
        if (p.track.moving(t)) moving = true;
      }
      if (trailsDirty) { trailsDirty = false; drawTrails(); }
    } else moving = true;
    if (moving) frame = requestAnimationFrame(draw);
  }
  map.on('rotate', () => { if (people.size && !frame) frame = requestAnimationFrame(draw); });
  const line = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
  function drawTrails() {
    app.setOverlay('wb-trails', { type: 'FeatureCollection', features: [...people].filter(([, p]) => p.trail.length > 1).map(([id, p]) => line(p.trail, { color: social.profileOf(id)?.color || '#888' })) });
  }

  // Shared places: destination, meeting point, stops; and the shared route or straight lines to the target.
  const flags = new Map();
  let planKey = '';
  function drawPlan() {
    const p = st().party, plan = p?.plan || {}, target = targetOf(plan);
    const want = new Map();
    if (plan.dest) want.set('dest', [plan.dest, icon('flag', 20)]);
    if (plan.meet) want.set('meet', [plan.meet, icon('meet', 20)]);
    (plan.stops || []).forEach((s, i) => want.set(s.id, [s, `<b>${i + 1}</b>`]));
    for (const [k, f] of flags) if (!want.has(k)) { f.remove(); flags.delete(k); }
    for (const [k, [place, sign]] of want) {
      let f = flags.get(k);
      if (!f) {
        const el = document.createElement('button');
        el.type = 'button'; el.className = `plan-marker ${k === 'dest' || k === 'meet' ? k : 'stop'}`;
        el.onclick = (e) => { e.stopPropagation(); openFriends('home'); };
        f = new maplibregl.Marker({ element: el, anchor: 'bottom' }); flags.set(k, f);
        f.setLngLat([place.lon, place.lat]).addTo(map);
      }
      f.setLngLat([place.lon, place.lat]);
      const el = f.getElement(); if (el.sign !== sign) { el.sign = sign; el.innerHTML = `<i>${sign}</i>`; }
      el.setAttribute('aria-label', place.name || tr('Party destination'));
    }
    const key = JSON.stringify([p?.id, target?.id, plan.route?.id, st().members.map((m) => m.id + m.color), Math.floor(Date.now() / 5000)]);
    if (key === planKey) return;
    planKey = key;
    const feats = [];
    if (plan.route && !plan.meet) feats.push(line(routeLine(plan.route), { color: st().members.find((m) => m.id === plan.route.by)?.color || '#888' }));
    else if (target) for (const m of st().members) {
      const at = m.me ? S.here : (st().locations.has(m.id) ? [st().locations.get(m.id).lon, st().locations.get(m.id).lat] : null);
      if (at) feats.push(line([at, [target.lon, target.lat]], { color: m.color }));
    }
    app.setOverlay('wb-party', { type: 'FeatureCollection', features: feats });
  }
  let decoded = { id: '', pts: [] };
  function routeLine(r) { if (decoded.id !== r.id) decoded = { id: r.id, pts: decodePolyline(r.line, 5).filter(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90) }; return decoded.pts; }

  function showEveryone() {
    const pts = [...st().locations.values()].filter((l) => social.profileOf(l.user_id)).map((l) => [l.lon, l.lat]);
    if (S.here) pts.push(S.here);
    const t = targetOf(st().party?.plan); if (t) pts.push([t.lon, t.lat]);
    if (!pts.length) return;
    app.freeMap();
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]); pts.forEach((c) => b.extend(c));
    map.fitBounds(b, { padding: { top: 140, bottom: window.innerWidth < 760 ? window.innerHeight * 0.4 : 80, left: 60, right: 80 }, maxZoom: 16, pitch: 0, duration: 900 });
  }

  // ------------------------------------------------------------------------------------------------
  // Your own ETA to where the party is heading
  // ------------------------------------------------------------------------------------------------
  let mine = { to: '', at: 0, secs: null, left: null, from: null, busy: false };
  const passed = new Set(); // stops you have been to
  const arrivedAt = new Set();
  function updateTrip() {
    const s = st(), target = targetOf(s.party?.plan);
    if (!s.party || !target || !S.here) { if (s.party) social.setTrip(null); return; }
    const goal = [target.lon, target.lat], away = distance(S.here, goal), t = social.now();
    for (const x of s.party.plan.stops || []) if (distance(S.here, [x.lon, x.lat]) < 100) passed.add(x.id);
    if (away < 80) arrivedAt.add(target.id); else if (away > 400) arrivedAt.delete(target.id);
    if (arrivedAt.has(target.id)) { social.setTrip({ st: 'arrived', to: target.id, eta: null, left: 0 }); return; }
    const n = S.nav;
    if (n && Number.isFinite(n.secondsLeft) && distance(n.dest.coord, goal) < 100) {
      social.setTrip({ st: 'nav', to: target.id, eta: Math.round(t + n.secondsLeft * 1000), left: Math.round(n.left) });
      return;
    }
    // Not navigating there: ask the router now and then, so the list is complete.
    const age = Date.now() - mine.at, moved = mine.from ? distance(mine.from, S.here) : Infinity;
    if (!mine.busy && s.shareParty && (mine.to !== target.id || (age > 180e3 && moved > 500) || age > 900e3)) {
      mine = { to: target.id, at: Date.now(), secs: mine.to === target.id ? mine.secs : null, left: mine.to === target.id ? mine.left : null, from: S.here, busy: true };
      const pts = [S.here, ...stopsLeft(target), goal], my = mine;
      const mode = n && n.mode !== 'transit' ? n.mode : 'car';
      (pts.length > 2 ? app.planVia(mode, pts).then((r) => [r]) : app.planOne(mode, S.here, goal))
        .then((r) => { my.secs = r[0].duration; my.left = r[0].distance; }).catch(() => { my.at = Date.now() - 840e3; }).finally(() => { my.busy = false; updateTrip(); });
    }
    social.setTrip(mine.secs == null ? { st: 'idle', to: target.id, eta: null, left: Math.round(away) }
      : { st: 'idle', to: target.id, eta: Math.round(t + mine.secs * 1000), left: Math.round(mine.left) });
  }
  const stopsLeft = (target) => (target === st().party?.plan.dest ? (st().party.plan.stops || []).filter((x) => !passed.has(x.id)).map((x) => [x.lon, x.lat]) : []);

  // ------------------------------------------------------------------------------------------------
  // Going there
  // ------------------------------------------------------------------------------------------------
  function routeToParty(follow = false) {
    const p = st().party, target = targetOf(p?.plan);
    if (!target) return;
    const place = { title: target.name || tr(target === p.plan.meet ? 'Meeting point' : 'Party destination'), subtitle: p.name, kind: 'party', coord: [target.lon, target.lat] };
    const r = p.plan.route;
    if (follow && r && target === p.plan.dest) { app.previewVia(place, viaPoints(routeLine(r), S.here), r.mode); return; }
    const stops = stopsLeft(target);
    if (stops.length) app.previewVia(place, [...stops, place.coord], 'car'); else app.directions(place);
  }
  // From a place's panel: start a party there, or choose what the place is for the party.
  async function partyHere() {
    const pl = S.place, data = { name: pl.title === tr('Dropped pin') ? '' : pl.title, lat: pl.coord[1], lon: pl.coord[0] };
    try {
      if (!st().party) { await social.createParty(partyName(), data); toast(tr('Party started. Invite your friends.')); openFriends('home'); return; }
      if (!canPlan()) { toast(tr('Only the host can change the plan')); return; }
      if (!st().party.plan.dest) { await social.plan('dest', data); toast(tr('Party destination updated')); openFriends('home'); return; }
      openFriends('place', data);
    } catch (e) { tell(e); }
  }
  const partyName = () => tr("{name}'s party", { name: st().profile?.username || tr('My') });

  // The app tells us that navigation started: offer its route to the others.
  let offered = '';
  function navStarted(n) {
    const p = st().party, target = targetOf(p?.plan);
    updateTrip();
    if (!p || !isMod() || !target || target !== p.plan.dest || n.mode === 'transit' || distance(n.dest.coord, [target.lon, target.lat]) > 100 || offered === target.id) return;
    offered = target.id;
    setTimeout(() => { if (S.nav === n && st().party) toast(tr('Share your route with the party?'), { label: tr('Share'), run: () => shareRoute() }, 3500); }, 4000); // after what the start itself has to say
  }
  async function shareRoute() {
    const n = S.nav;
    if (!n || n.mode === 'transit') return;
    try { await social.plan('route', { line: packLine(n.geometry), mode: n.mode, distance: Math.round(n.route.distance), duration: Math.round(n.route.duration) }); toast(tr('The party sees your route now')); } catch (e) { tell(e); }
  }

  // ------------------------------------------------------------------------------------------------
  // The bar at the top, while in a party
  // ------------------------------------------------------------------------------------------------
  const slot = $('party-slot');
  let barHtml = '';
  const dot = (m) => `<i class="dot ${m.status}"></i>`;
  function etaText(e) {
    if (e.arrived) return tr('there');
    if (e.eta == null) return e.member.status === 'offline' ? tr('offline') : '–';
    return (e.late ? '~' : '') + fmtClock(new Date(e.eta - social.now() + Date.now()));
  }
  function paintBar() {
    const s = st();
    let html = '';
    if (s.party && s.profile) {
      const list = etaList(s.members, targetOf(s.party.plan), social.now());
      html = `<div class="party-bar panel">
        <button class="pb-list" data-p="open" aria-label="${tr('Party')}">${s.link === 'on' ? '' : `<span class="pb-off">${tr(s.link === 'connecting' ? 'Connecting…' : 'Reconnecting…')}</span>`}
          ${list.map((e) => `<span class="pb-one ${e.member.status}">${face(e.member, 'tiny')}<b>${etaText(e)}</b></span>`).join('')}</button>
        <button class="icon-btn" data-p="${s.canDm ? 'chats' : 'chat'}" aria-label="${tr('Chats')}">${icon('chat', 22)}${unread() ? `<span class="badge">${unread()}</span>` : ''}</button></div>`;
    }
    if (html === barHtml) return;
    barHtml = html; patch(slot, html);
    document.body.classList.toggle('in-party', !!html);
  }
  const isMuted = () => !!st().members.find((m) => m.me)?.muted;

  // ------------------------------------------------------------------------------------------------
  // The Friends panel
  // ------------------------------------------------------------------------------------------------
  const sw = (on, action, label) => `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-p="${action}"><i></i></button>`;
  const row = (label, on, action) => `<div class="setting"><span>${label}</span>${sw(on, action, label)}</div>`;
  const head = (title) => `<h2 class="set-head party-head"><button class="icon-btn" data-p="home" aria-label="${tr('Back')}">${icon('back')}</button> ${title}</h2>`;
  const err = () => (message ? `<p class="error" role="alert">${esc(message)}</p>` : '');

  const pages = {
    setup: () => `<h2>${tr('Friends and parties')}</h2><p class="note">${tr('Friends and parties are being set up and will be here soon. Everything else works without them.')}</p>`,
    wait: () => `<h2>${tr('Friends')}</h2><p class="sub">${tr('Connecting…')}</p>`,
    auth: () => (authMode === 'email' ? `<h2>${tr('Sign in with email')}</h2>
      <form data-form="email">
        <label class="field">${tr('Email')}<input name="email" type="email" autocomplete="email" required></label>
        <label class="field">${tr('Password')}<input name="pass" type="password" autocomplete="current-password" required minlength="6"></label>
        ${err()}<div class="row"><button class="btn primary" type="submit">${tr('Sign in')}</button><button class="btn" type="button" data-p="signup">${tr('Create account')}</button><button class="btn" type="button" data-p="auth">${tr('Back')}</button></div>
      </form>` : `<h2>${tr('Join Waybound')}</h2>
      <p class="note">${tr('Sign in, pick a username, and your friends can add you. Your location is only shared with friends and party members, and only while sharing is on.')}</p>
      ${pendingCode() ? `<p class="note"><b>${tr('Sign in to join the party.')}</b></p>` : ''}
      <div class="auth-buttons"><button class="btn auth google" data-p="google"><span class="g-logo">G</span> ${tr('Continue with Google')}</button>
      ${app.emailLogin ? `<button class="btn auth" data-p="email">${tr('Use email and password')}</button>` : ''}</div>${err()}`),
    username: () => { const s = (st().user?.user_metadata?.name || st().user?.email || '').split(/[@\s]/)[0].replace(/[^A-Za-z0-9_]/g, '').slice(0, 20);
      return `<h2>${tr('Pick a username')}</h2><p class="note">${tr('This is how friends find you. 3 to 20 letters, numbers or _.')}</p>
      <form class="inline-form" data-form="username"><input name="name" value="${esc(s)}" autocapitalize="none" autocomplete="off" maxlength="20" required aria-label="${tr('Username')}"><button class="btn primary" type="submit">${tr('Save')}</button></form>${err()}
      <div class="row"><button class="btn small" data-p="signout">${tr('Sign out')}</button></div>`; },
    home: () => (st().party ? partyHtml() : noPartyHtml()) + friendsHtml(),
    invite: inviteHtml, chat: chatHtml, dm: chatHtml, chats: () => chatsPage({ state: st(), me: me(), face, textOf: chatText, personOf: social.profileOf, now: social.now(), online: isOnline }), host: hostHtml, person: personHtml, profile: profileHtml, place: placeHtml,
  };

  function noPartyHtml() {
    const joinable = st().friendParties.map((p) => `<li>${face(p.host)}<div class="who"><b>${esc(p.name)}</b><small>${p.dest ? tr('to {place}', { place: esc(p.dest) }) : tr('no destination yet')}</small></div><button class="btn small primary" data-p="joinfriend:${p.id}">${tr('Join')}</button></li>`).join('');
    return `<h2>${tr('Party')}</h2><p class="note">${tr('Drive together: everybody sees each other live, with one destination, arrival times and a chat.')}</p>
      <div class="row"><button class="btn primary wide" data-p="create">${icon('plus', 20)}${tr('Start a party')}</button></div>
      <form class="inline-form" data-form="join"><input name="code" placeholder="${tr('Party code')}" aria-label="${tr('Party code')}" maxlength="6" autocapitalize="characters" autocomplete="off"><button class="btn" type="submit">${tr('Join')}</button></form>
      ${joinable ? `<h3>${tr("Friends' parties")}</h3><ul class="people">${joinable}</ul>` : ''}`;
  }

  // An invite link was opened: where it leads, and what joining means.
  function inviteHtml() {
    const s = st(), p = invite.party;
    return `${head(p ? tr('Join {name}?', { name: esc(p.name) }) : tr('Join this party?'))}
      ${p ? `<ul class="people"><li>${face(p.host)}<div class="who"><b>${nameOf(p.host)}</b><small>${tr('Host')} · ${tr('Players')}: ${Number(p.people)}</small></div></li></ul>` : `<p class="sub">${tr('Party code')}: ${esc(invite.code)}</p>`}
      <p class="note">${tr('Everybody in the party sees where you are, as long as this is on:')}</p>
      ${row(tr('Share my location with the party'), s.shareParty, 'shareparty')}
      ${s.party ? `<p class="note">${tr('You leave {name} for it.', { name: esc(s.party.name) })}</p>` : ''}
      <div class="row"><button class="btn primary" data-p="joininvite">${tr('Join')}</button><button class="btn" data-p="notnow">${tr('Not now')}</button></div>`;
  }

  function partyHtml() {
    const s = st(), p = s.party, plan = p.plan, target = targetOf(plan);
    const list = etaList(s.members, target, social.now());
    const stops = (plan.stops || []).map((x, i, all) => `<li class="stop"><span class="stop-n">${i + 1}</span><div class="who"><b>${esc(x.name || tr('Stop'))}</b>${passed.has(x.id) ? `<small>${tr('passed')}</small>` : ''}</div>${canPlan() ? `${i ? `<button class="icon-btn" data-p="stopup:${x.id}" aria-label="${tr('Move up')}">${icon('up', 20)}</button>` : ''}<button class="icon-btn" data-p="stopdel:${x.id}" aria-label="${tr('Remove')}">${icon('close', 20)}</button>` : ''}</li>`).join('');
    const sharer = plan.route && s.members.find((m) => m.id === plan.route.by);
    const hostGone = !isHost() && s.members.find((m) => m.id === p.owner)?.status === 'offline';
    return `<h2>${esc(p.name)}</h2>
      ${s.link === 'on' ? '' : `<p class="note link-note">${tr('No connection to the party. Trying again by itself; messages wait until then.')}</p>`}
      ${p.code ? `<div class="invite"><button class="code" data-p="copy" aria-label="${tr('Copy the code')}">${esc(p.code)}</button><button class="btn primary" data-p="invite">${icon('share', 20)}${tr('Invite')}</button></div>` : ''}
      <div class="party-card">
        ${plan.meet ? `<div class="target"><span class="t-ico meet">${icon('meet', 18)}</span><b>${esc(plan.meet.name || tr('Meeting point'))}</b>${canPlan() ? `<button class="btn small" data-p="meetdone">${tr('Done')}</button>` : ''}</div>` : ''}
        <div class="target"><span class="t-ico">${icon('flag', 18)}</span><b>${plan.dest ? esc(plan.dest.name || tr('Dropped pin')) : `<span class="sub">${tr('No destination yet. Search a place and tap "Share with the party".')}</span>`}</b></div>
        ${stops ? `<ul class="people">${stops}</ul>` : ''}
        <div class="row">
          ${target ? `<button class="btn primary" data-p="route">${icon('directions', 20)}${tr(plan.meet ? 'Go to the meeting point' : 'Route me there')}</button>` : ''}
          ${plan.route && !plan.meet && plan.route.by !== me() ? `<button class="btn" data-p="follow">${tr('Same roads as {name}', { name: nameOf(sharer) })}</button>` : ''}
          ${S.nav && canPlan() && S.nav.mode !== 'transit' && plan.dest ? `<button class="btn" data-p="shareroute">${tr('Share my route')}</button>` : ''}
          ${canPlan() && S.here && !plan.meet ? `<button class="btn" data-p="regroup">${icon('meet', 20)}${tr('Regroup at my place')}</button>` : ''}
        </div>
      </div>
      <h3>${target ? tr('Arrival') : tr('Players')} · ${s.members.length}</h3>
      <ul class="people etas">${list.map((e) => { const m = e.member; return `<li><button class="person" data-p="person:${m.id}">${face(m)}<span class="who"><b>${nameOf(m)}${m.role === 'host' ? icon('crown', 16) : ''}</b>
          <small>${dot(m)}${m.me ? tr('you') : tr(STATUS[m.status])}${e.left != null && !e.arrived ? ' · ' + fmtDistance(e.left, S.imperial) : ''}</small></span>
          ${target ? `<span class="eta"><b>${etaText(e)}</b><small>${e.eta && !e.late ? fmtDuration(Math.max(0, (e.eta - social.now()) / 1000)) : ''}</small></span>` : ''}</button></li>`; }).join('')}</ul>
      ${chatsRow()}
      <div class="tiles">
        <button class="btn" data-p="everyone">${icon('friends', 20)}${tr('Show everyone')}</button>
      </div>
      ${row(tr('Share my location with the party'), s.shareParty, 'shareparty')}
      ${row(tr('Read messages aloud while driving'), store.get('readChat', true), 'readchat')}
      ${p.settings.look ? row(tr("Use the party's map style"), store.get('partyLook', true), 'partylook') : ''}
      <div class="row">${isHost() ? `<button class="btn" data-p="host">${icon('crown', 20)}${tr('Host settings')}</button>` : ''}${hostGone ? `<button class="btn" data-p="claim">${tr('Take over as host')}</button>` : ''}<button class="btn" data-p="leave">${tr('Leave the party')}</button></div>`;
  }

  function friendsHtml() {
    const s = st();
    const person = (p, extra, more = '') => `<li>${face(p)}<div class="who"><b>${nameOf(p)}</b><small>${extra}</small></div>${more}</li>`;
    const incoming = s.incoming.map((f) => person(f, tr('wants to be friends'), `<button class="btn small primary" data-p="accept:${f.id}">${tr('Accept')}</button><button class="btn small" data-p="decline:${f.id}">${tr('Decline')}</button>`)).join('');
    const friends = s.friends.map((f) => { const l = s.locations.get(f.id);
      return `<li><button class="person" data-p="person:${f.id}">${face(f)}<span class="who"><b>${nameOf(f)}</b><small>${l ? `${fmtAgo(social.now() - l.t)}${S.here ? ' · ' + fmtDistance(distance(S.here, [l.lon, l.lat]), S.imperial) : ''}` : tr('not sharing location')}</small></span></button>${s.canDm ? `<button class="icon-btn" data-p="dm:${f.id}" aria-label="${tr('Write to {name}', { name: nameOf(f) })}">${icon('chat', 22)}${s.dms.get(f.id)?.unread ? `<span class="badge">${s.dms.get(f.id).unread}</span>` : ''}</button>` : ''}</li>`; }).join('');
    const outgoing = s.outgoing.map((f) => person(f, tr('request sent'), `<button class="icon-btn" data-p="unfriend:${f.id}" aria-label="${tr('Take back the request')}">${icon('close', 20)}</button>`)).join('');
    return `${s.party ? '' : chatsRow()}${incoming ? `<h3>${tr('Requests')}</h3><ul class="people">${incoming}</ul>` : ''}
      <h3>${tr('Friends')}</h3>
      <form class="inline-form" data-form="friend"><input name="name" placeholder="${tr('Add by username')}" aria-label="${tr('Add by username')}" autocapitalize="none" autocomplete="off" maxlength="20"><button class="btn primary" type="submit">${tr('Add')}</button></form>
      <ul class="people">${friends}${outgoing}</ul>
      ${!friends && !outgoing ? `<p class="note">${tr('No friends yet. Ask them for their Waybound username.')}</p>` : ''}
      ${row(tr('Share my location with friends'), s.shareFriends, 'sharefriends')}
      <div class="row"><button class="btn wide" data-p="profile">${face(s.profile, 'tiny')} ${tr('My profile')}</button></div>`;
  }

  const dmUnread = () => { let n = 0; for (const t of st().dms.values()) n += t.unread; return n; };
  const unread = () => st().unread + dmUnread();
  // Seen in the party or on the map a moment ago
  const isOnline = (id) => st().members.some((m) => m.id === id && m.status === 'online') || social.now() - (st().locations.get(id)?.t || 0) < 120e3;
  // The way to the chats from the first page, with the newest message of all
  function chatsRow() {
    const s = st(), n = unread();
    if (!s.party && !s.canDm) return '';
    const m = [s.party && lastOf(s.messages), ...[...s.dms.values()].map((t) => lastOf(t.messages) || t.last)].filter(Boolean).reduce((a, b) => (a && a.t > b.t ? a : b), null);
    return `<button class="chat-row${n ? ' unread' : ''}" data-p="${s.canDm ? 'chats' : 'chat'}"><span class="t-ico">${icon('chat', 18)}</span><span class="who"><b>${tr('Chats')}</b><small>${m ? `${esc(m.u === me() ? tr('You') : social.profileOf(m.u)?.username || m.name)}: ${esc(chatText(m).slice(0, 80))}` : tr('No messages yet')}</small></span>${m || n ? `<span class="end">${m ? `<time>${esc(whenText(m.t))}</time>` : ''}${n ? `<span class="badge">${n}</span>` : ''}</span>` : ''}</button>`;
  }
  function chatText(m) { const q = m.kind === 'quick' && one(QUICK, m.body); if (m.kind === 'gone') return tr('Message deleted'); return q ? `${q[0]} ${tr(q[1])}` : m.kind === 'event' ? tr(one(EVENTS, m.body) || m.body, { name: m.name }) : m.body; }
  // ---------- The chat page (its HTML is made in chat.js) ----------
  // One page for the party's chat (view 'chat') and for the private ones (view 'dm', arg: the friend's id).
  const chat = { of: '', drafts: new Map(), open: null, newFrom: null, newAfter: null, up: false, fresh: new Set(), toast: '', re: null };
  const friend = () => (view === 'dm' ? arg : null);
  const NONE = { messages: [], unread: 0, read: 0, seen: 0, typing: 0 };
  const talk = () => (friend() ? st().dms.get(arg) || NONE : st()); // both have messages and unread
  function chatHtml() {
    const s = st(), t = talk(), f = friend() && s.friends.find((x) => x.id === arg);
    const v = { me: me(), face, textOf: chatText, personOf: social.profileOf, quick: Object.entries(QUICK).map(([k, [e, x]]) => [k, e, tr(x)]), newFrom: chat.newFrom, open: chat.open, below: chat.up, fresh: chat.fresh, now: social.now(), online: navigator.onLine !== false, re: chat.re };
    if (!f) return chatPage({ ...v, state: s });
    if (chat.newAfter !== null) { const m = t.messages.find((x) => x.id > chat.newAfter && x.u !== me()); v.newFrom = m ? keyOf(m) : null; }
    const l = s.locations.get(f.id), line = isOnline(f.id) ? tr('online') : l ? tr('last seen {ago}', { ago: fmtAgo(social.now() - l.t) }) : tr('Private chat');
    return chatPage({ ...v, dm: { id: f.id, line, wait: !t.loaded && !!t.last }, more: t.more && t.loaded, state: { party: { name: f.username, settings: {} }, members: [{ ...s.profile, me: true }, { ...f, read: t.seen }], messages: t.messages, unread: t.unread, link: s.live ? 'on' : 'reconnecting', typing: new Map(t.typing > Date.now() ? [[f.id, 1]] : []) } });
  }
  const chatOpen = () => S.panel === 'friends' && ['chat', 'dm'].includes(current());
  const listOpen = () => S.panel === 'friends' && current() === 'chats' && !document.hidden; // it shows new messages by itself
  const onScreen = (id) => chatOpen() && friend() === id && !document.hidden; // id null: the party's chat
  const chatList = () => document.querySelector('.chat');
  const chatInput = () => document.querySelector('.composer textarea');
  function toEnd() { const c = chatList(); if (c) c.scrollTop = c.scrollHeight; }
  // What counts as read: the end of the chat is on the screen, and somebody can look at it.
  function readNow() { if (!chatOpen() || chat.up || document.hidden) return; if (friend()) social.dmRead(arg); else social.markRead(); }
  function markNew() { // where "New" stands: above the first message that was not read yet
    const t = talk(), n = t.unread, l = t.messages.filter((m) => m.u !== me() && m.kind !== 'event');
    chat.newAfter = friend() && n ? t.read : null; // the messages may still have to come
    chat.newFrom = !friend() && n && l.length ? keyOf(l[Math.max(0, l.length - n)]) : null;
  }
  function hideToast() { if (chat.toast && $('toast').textContent.startsWith(chat.toast)) $('toast').classList.add('hidden'); } // it is on the screen now
  function chatShown() {
    hideToast();
    const t = chatInput();
    if (t) { t.value = chat.drafts.get(friend()) || ''; grow(t); }
    toEnd(); readNow();
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 120)}px`; } // up to five lines
  function sendText() {
    const t = chatInput(), text = t?.value.trim();
    if (!text) return;
    say('text', text);
    chat.drafts.delete(friend()); t.value = ''; grow(t);
    afterSend();
  }
  const say = (kind, body) => (friend() ? social.dmSend(arg, kind, body, chat.re) : social.send(kind, body, chat.re));
  const like = (m) => { if (!m?.id || m.kind === 'gone') return; const on = !m.hearts?.includes(me()); if (friend()) social.dmHeart(arg, m.id, on); else social.heart(m.id, on); };
  const typing = (on) => (friend() ? social.dmTyping(arg, on) : social.typing(on));
  const byId = (id) => talk().messages.find((m) => m.id === Number(id));
  function afterSend() { chat.newFrom = chat.newAfter = chat.re = null; chat.up = false; const l = talk().messages, m = l[l.length - 1]; if (m) chat.fresh.add(keyOf(m)); refreshPanel(); toEnd(); }
  $('sheet-body').addEventListener('input', (e) => { if (e.target !== chatInput()) return; const low = !chat.up; chat.drafts.set(friend(), e.target.value); grow(e.target); if (low) toEnd(); typing(!!e.target.value.trim()); });
  $('sheet-body').addEventListener('keydown', (e) => { if (e.target === chatInput() && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); sendText(); } });
  // The keyboard stays open while you send one message after the other.
  $('sheet-body').addEventListener('mousedown', (e) => { if (e.target.closest('.composer .send, .quick-msgs .chip, .to-end') && document.activeElement === chatInput()) e.preventDefault(); });
  $('sheet-body').addEventListener('scroll', (e) => {
    const c = e.target;
    if (!c.classList?.contains('chat')) return;
    const up = c.scrollHeight - c.scrollTop - c.clientHeight > 80;
    if (up !== chat.up) { chat.up = up; readNow(); refreshPanel(); }
    if (up && c.scrollTop < 200 && friend() && talk().more) social.dmOlder(arg);
  }, { capture: true, passive: true });
  // One tap on a message: its time, like, reply. Two quick ones: like it.
  let tapped = { k: null, timer: 0 };
  function tapMessage(k) {
    clearTimeout(tapped.timer);
    const m = talk().messages.find((x) => keyOf(x) === k);
    if (tapped.k === k && m?.id) { tapped.k = null; like(m); refreshPanel(); return; }
    tapped = { k, timer: setTimeout(() => { tapped.k = null; chat.open = chat.open === k ? null : k; refreshPanel(); if (chat.open) document.querySelector('.chat .state.open')?.scrollIntoView({ block: 'nearest' }); }, 260) };
  }
  function answer(m) {
    if (!m?.id || m.kind === 'gone') return;
    chat.re = { id: m.id, u: m.u, name: m.name, kind: m.kind, body: m.body }; chat.open = null;
    refreshPanel(); chatInput()?.focus();
  }
  function findMessage(id) { // the message a quote is about
    const i = document.querySelector(`.chat [data-id="${Number(id)}"]`);
    if (!i) { toast(tr('That message is too old to show')); return; }
    i.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    i.animate?.([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 900 });
  }
  // Swiping a message towards the middle answers it.
  let swipe = null;
  $('sheet-body').addEventListener('pointerdown', (e) => {
    const li = e.pointerType !== 'mouse' && e.target.closest?.('.chat .msg[data-id]');
    swipe = li ? { li, id: e.pointerId, x: e.clientX, y: e.clientY, dir: li.classList.contains('mine') ? -1 : 1, dx: 0 } : null;
  });
  $('sheet-body').addEventListener('pointermove', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = (e.clientX - swipe.x) * swipe.dir;
    if (!swipe.on) { if (Math.abs(e.clientY - swipe.y) > 12) { swipe = null; return; } if (dx < 10) return; swipe.on = true; }
    swipe.dx = Math.max(0, Math.min(72, dx));
    swipe.li.style.transform = `translateX(${swipe.dx * swipe.dir}px)`;
    swipe.li.classList.toggle('answer', swipe.dx > 52);
  });
  for (const ev of ['pointerup', 'pointercancel']) $('sheet-body').addEventListener(ev, (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const { li, dx, on } = swipe;
    swipe = null;
    if (!on) return;
    li.style.transform = ''; li.classList.remove('answer');
    if (ev === 'pointerup' && dx > 52) answer(byId(li.dataset.id));
  });
  // The keyboard covers the page instead of making it smaller. The chat takes the part that is left, so that the field
  // stands right above the keyboard and the messages above it.
  const vv = window.visualViewport;
  function fitKeyboard() {
    const open = chatOpen() && document.activeElement === chatInput() && document.body.clientHeight - vv.height > 100 && vv.scale < 1.05, low = !chat.up;
    document.body.classList.toggle('keys', open);
    document.body.classList.toggle('keys-low', open && vv.height < 330);
    if (open) { document.body.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`); document.body.style.setProperty('--vv-h', `${Math.round(vv.height)}px`); if (low) toEnd(); }
  }
  if (vv) for (const e of ['resize', 'scroll']) vv.addEventListener(e, fitKeyboard);
  for (const e of ['focusin', 'focusout']) $('sheet-body').addEventListener(e, () => { if (vv) setTimeout(fitKeyboard, 50); });

  function hostHtml() {
    const p = st().party;
    if (!p || !isHost()) return pages.home();
    const c = p.settings;
    return `${head(tr('Host settings'))}
      <form class="inline-form" data-form="rename"><input name="name" value="${esc(p.name)}" maxlength="40" aria-label="${tr('Name of the party')}"><button class="btn" type="submit">${tr('Rename')}</button></form>
      ${row(tr('Everybody can change destination and stops'), c.plan !== 'host', 'set:plan')}
      ${row(tr('Everybody can invite'), c.invite !== 'host', 'set:invite')}
      ${row(tr('Friends of members can join without a code'), c.friends !== false, 'set:friends')}
      ${row(tr('Closed: nobody new can join'), c.locked === true, 'set:locked')}
      ${row(tr('Text chat'), c.chat !== false, 'set:chat')}
      ${row(tr('Same map style for everybody (mine)'), !!c.look, 'set:look')}
      <div class="row"><button class="btn" data-p="newcode">${tr('New invite code')}</button><button class="btn danger" data-p="end">${tr('End the party for everybody')}</button></div>
      <p class="note">${tr('A new code makes old invitations useless. To remove a player, tap them in the list.')}</p>`;
  }

  function personHtml() {
    const s = st(), m = s.members.find((x) => x.id === arg), f = s.friends.find((x) => x.id === arg), p = m || f;
    if (!p) return pages.home();
    if (p.id === me()) return profileHtml();
    const l = s.locations.get(p.id);
    const sp = l?.speed > 0.8 ? `${Math.round(l.speed * (S.imperial ? 2.236936 : 3.6))} ${S.imperial ? 'mph' : 'km/h'}` : '';
    const manage = m && isMod() && m.role !== 'host' && !(m.role === 'mod' && !isHost());
    return `${head(`${face(p)} ${nameOf(p)}`)}
      <div class="sub">${[m ? tr(STATUS[m.status]) : '', l ? fmtAgo(social.now() - l.t) : tr('not sharing location'), sp, l && S.here ? tr('{d} away', { d: fmtDistance(distance(S.here, [l.lon, l.lat]), S.imperial) }) : ''].filter(Boolean).join(' · ')}</div>
      <div class="row">${l ? `<button class="btn primary" data-p="goto:${p.id}">${icon('directions', 20)}${tr('Go there')}</button><button class="btn" data-p="show:${p.id}">${tr('Show')}</button>` : ''}
        ${f && s.canDm ? `<button class="btn" data-p="dm:${p.id}">${icon('chat', 20)}${tr('Message')}</button>` : ''}
        ${!f && !s.outgoing.some((x) => x.id === p.id) ? `<button class="btn" data-p="befriend:${p.id}">${icon('plus', 20)}${tr('Add as friend')}</button>` : ''}</div>
      ${manage ? `<h3>${tr('Host')}</h3><div class="row">${isHost() ? `<button class="btn" data-p="cohost:${p.id}">${tr(m.role === 'mod' ? 'No longer co-host' : 'Make co-host')}</button><button class="btn" data-p="handover:${p.id}">${tr('Make host')}</button>` : ''}
        <button class="btn danger" data-p="kick:${p.id}">${tr('Remove from the party')}</button></div>` : ''}
      ${f ? `<div class="row"><button class="btn small" data-p="unfriend:${p.id}">${tr('End friendship')}</button></div>` : ''}`;
  }

  function profileHtml() {
    const p = st().profile;
    return `${head(tr('My profile'))}
      <form class="inline-form" data-form="username"><input name="name" value="${esc(p.username)}" maxlength="20" autocapitalize="none" autocomplete="off" aria-label="${tr('Username')}"><button class="btn" type="submit">${tr('Save')}</button></form>${err()}
      <h3>${tr('Colour')}</h3><div class="picks">${COLORS.map((c) => `<button class="pick${p.color === c ? ' on' : ''}" style="background:${c}" data-p="color:${c}" aria-label="${c}"></button>`).join('')}</div>
      <h3>${tr('Icon')}</h3><div class="picks">${Object.entries(ICONS).map(([k, e]) => `<button class="pick ico${p.icon === k ? ' on' : ''}" data-p="icon:${k}" aria-label="${k}">${e || esc(p.username.slice(0, 2).toUpperCase())}</button>`).join('')}</div>
      <h3>${tr('Privacy')}</h3>
      ${row(tr('Share my location with friends'), st().shareFriends, 'sharefriends')}${row(tr('Share my location with the party'), st().shareParty, 'shareparty')}
      <p class="note">${tr('Only accepted friends and the people in your party can see you, and nobody once this is off. Your last position is deleted when you stop sharing; technical copies of it are gone within a day. Chat messages are deleted when the party ends, technical copies of them within a day. Private messages are shown only to you and that friend. They are not end-to-end encrypted, are kept for a year at most, and are deleted with the account of either of you. The others see when you write and what you have read.')}</p>
      <div class="row"><button class="btn" data-p="signout">${tr('Sign out')}</button><button class="btn danger" data-p="delete">${tr('Delete my account')}</button></div>`;
  }

  function placeHtml() {
    return `${head(esc(arg?.name || tr('Dropped pin')))}
      <div class="choices"><button class="btn primary" data-p="use:dest">${icon('flag', 20)}${tr('Party destination')}</button><button class="btn" data-p="use:stop_add">${icon('plus', 20)}${tr('Stop on the way')}</button><button class="btn" data-p="use:meet">${icon('meet', 20)}${tr('Meeting point')}</button></div>
      <p class="note">${tr('A new destination replaces the old one. A meeting point comes first, until somebody taps Done.')}</p>`;
  }

  function current() {
    const s = st();
    if (!social.configured()) return 'setup';
    if (!s.ready) return 'wait';
    if (!s.user) return 'auth';
    if (s.needsUsername) return 'username';
    if (!s.profile) return 'wait';
    if (view === 'dm' && !(s.canDm && s.friends.some((f) => f.id === arg))) return s.canDm ? 'chats' : 'home';
    if (view === 'chats' && !s.canDm) return 'home';
    if (view === 'chat' && !s.party) return s.canDm ? 'chats' : 'home';
    if (view === 'invite' && !invite) return 'home';
    return view;
  }
  let shown = '', lastPage = '';
  function openFriends(v, a = null) {
    if (v) { view = v; arg = a; message = ''; }
    const page = current();
    const talking = page === 'chat' || page === 'dm';
    social.dmOpen(page === 'dm' ? arg : null);
    if (talking) { const of = friend() || 'party'; Object.assign(chat, { of, up: false, open: null, re: chat.of === of && talk().messages.some((m) => m.id === chat.re?.id) ? chat.re : null }); chat.fresh.clear(); markNew(); }
    const html = pages[page]();
    shown = html;
    app.openSheet('friends', html, talking || page === 'chats');
    if (page !== lastPage) $('sheet').scrollTop = 0;
    lastPage = page;
    if (talking) chatShown(); else if (page === 'chats') hideToast();
  }
  // Something changed while the panel is open: draw it again, but keep the scroll position and what is being typed.
  function refreshPanel() {
    if (S.panel !== 'friends') return;
    const page = current(), html = pages[page]();
    if (html === shown) return;
    if (page !== lastPage) { openFriends(); return; }
    shown = html;
    const c = chatList(), top = () => Number(c?.querySelector('.msg[data-id]')?.dataset.id) || 0, was = top(), rest = c ? c.scrollHeight - c.scrollTop : 0;
    patch($('sheet-body'), html);
    if (!chatOpen()) return;
    if (!chat.up) toEnd(); else if (top() < was) c.scrollTop = c.scrollHeight - rest; // older ones came in above: what you read stays in place
    readNow();
  }
  function showPerson(id) { openFriends('person', id); }

  // ---------- What the buttons do ----------
  const sure = (key, text, run) => { if (sure.key === key && Date.now() - sure.at < 5000) { sure.key = ''; run(); } else { sure.key = key; sure.at = Date.now(); toast(text); } };
  const acts = {
    open: () => (S.panel === 'friends' && view === 'home' ? app.closeSheet() : openFriends('home')),
    home: () => openFriends('home'), chat: () => openFriends('chat'), chats: () => openFriends('chats'), dm: (id) => openFriends('dm', id), host: () => openFriends('host'), profile: () => openFriends('profile'), person: (id) => openFriends('person', id),
    google: () => social.signInWith('google').catch((e) => { message = e.message; openFriends(); }),
    email: () => { authMode = 'email'; message = ''; openFriends(); }, auth: () => { authMode = ''; message = ''; openFriends(); },
    signup: (_, el) => {
      const f = el.closest('form');
      if (!f.reportValidity()) return undefined;
      message = f.elements.pass.value.length < 10 ? tr('Use at least 10 characters for the password.') : ''; // older accounts may have a shorter one
      return message ? undefined : signIn(f, true);
    },
    signout: () => { view = 'home'; social.signOut(); },
    delete: () => sure('delete', tr('Tap again to delete your account and everything stored with it'), async () => { await social.deleteAccount(); toast(tr('Your account is deleted')); }),
    create: async () => { await social.createParty(partyName(), null); },
    joinfriend: async (id) => joined(await social.joinFriendParty(id)),
    joininvite: async () => { if (!invite) return; joined(await social.joinParty(invite.code)); invite = null; }, notnow: () => { invite = null; view = 'home'; app.closeSheet(); },
    copy: async () => { await navigator.clipboard.writeText(st().party.code); toast(tr('Code copied')); },
    invite: () => {
      const p = st().party, url = `${location.origin}${location.pathname}?party=${p.code}`, text = tr('Join my Waybound party with code {code}', { code: p.code });
      if (navigator.share) navigator.share({ title: tr('Waybound party'), text, url }).catch(() => {});
      else return navigator.clipboard.writeText(`${text}: ${url}`).then(() => toast(tr('Invite link copied')));
    },
    leave: () => { const go = async () => { await social.leaveParty(); view = 'home'; }; if (st().members.length > 1 && isHost()) sure('leave', tr('Tap again to leave. Somebody else becomes the host.'), go); else return go(); },
    end: () => sure('end', tr('Tap again to end the party for everybody'), async () => { await social.endParty(); view = 'home'; }),
    claim: () => social.claimHost(), route: () => routeToParty(), follow: () => routeToParty(true), shareroute: shareRoute, everyone: () => { app.closeSheet(); showEveryone(); },
    regroup: async () => { await social.plan('meet', { name: tr("{name}'s place", { name: st().profile.username }), lat: S.here[1], lon: S.here[0] }); toast(tr('Everybody gets the meeting point')); },
    meetdone: () => social.plan('meet_clear'), stopdel: (id) => social.plan('stop_remove', { id }),
    stopup: (id) => { const ids = st().party.plan.stops.map((x) => x.id), i = ids.indexOf(id); if (i > 0) [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; return social.plan('stops_order', { ids }); },
    use: async (op) => { await social.plan(op, arg); toast(tr({ dest: 'Party destination updated', stop_add: 'Stop added', meet: 'Everybody gets the meeting point' }[op])); openFriends('home'); },
    quick: (k) => { say('quick', k); afterSend(); },
    when: tapMessage, like: (id) => { like(byId(id)); chat.open = null; refreshPanel(); },
    unsend: (id) => sure('unsend' + id, tr('Tap again to delete the message for both of you'), async () => { await social.dmUnsend(arg, Number(id)); chat.open = null; if (chat.re?.id === Number(id)) chat.re = null; }), older: () => social.dmOlder(arg),
    answer: (id) => answer(byId(id)), unanswer: () => { chat.re = null; refreshPanel(); }, find: findMessage, retry: (k) => (friend() ? social.dmRetry(arg, k) : social.retry(k)), toend: () => { chat.up = false; refreshPanel(); },
    shareparty: () => social.setSharing({ party: !st().shareParty }), sharefriends: () => social.setSharing({ friends: !st().shareFriends }),
    readchat: () => { store.set('readChat', !store.get('readChat', true)); refreshPanel(); }, partylook: () => { store.set('partyLook', !store.get('partyLook', true)); syncLook(); refreshPanel(); },
    set: (k) => { const c = st().party.settings;
      const v = { plan: c.plan === 'host' ? 'all' : 'host', invite: c.invite === 'host' ? 'all' : 'host', friends: c.friends === false, locked: c.locked !== true, chat: c.chat === false }[k];
      return social.settings({ settings: k === 'look' ? (c.look ? { look: null, theme: null } : { look: S.look, theme: S.themeMode }) : { [k]: v } }); },
    newcode: async () => { await social.settings({ code: true }); toast(tr('New code: {code}', { code: st().party.code })); },
    accept: (id) => social.respond(id, true), decline: (id) => social.respond(id, false),
    unfriend: (id) => { const f = st().friends.find((x) => x.id === id); const go = async () => { await social.removeFriend(id); openFriends('home'); }; if (f) sure('un' + id, tr(st().dms.get(id)?.last ? 'Tap again to end the friendship with {name}. Your private chat is hidden for both of you.' : 'Tap again to end the friendship with {name}', { name: f.username }), go); else return go(); },
    befriend: async (id) => { const p = social.profileOf(id); await befriend(p.username); },
    goto: (id) => { const l = st().locations.get(id), p = social.profileOf(id); app.directions({ title: p.username, subtitle: tr('Friend'), kind: 'friend', coord: [l.lon, l.lat] }); },
    show: (id) => { const l = st().locations.get(id); app.freeMap(); map.flyTo({ center: [l.lon, l.lat], zoom: 16 }); },
    cohost: (id) => social.member(id, 'role', st().members.find((m) => m.id === id).role === 'mod' ? 'member' : 'mod'),
    handover: (id) => sure('host' + id, tr('Tap again to make {name} the host', { name: social.profileOf(id).username }), () => social.member(id, 'host')),
    kick: (id) => sure('kick' + id, tr('Tap again to remove {name}. They can not come back.', { name: social.profileOf(id).username }), async () => { await social.member(id, 'kick'); openFriends('home'); }),
    color: (c) => social.setProfile({ username: st().profile.username, color: c }), icon: (i) => social.setProfile({ username: st().profile.username, icon: i }),
  };
  const run = async (fn) => { try { await fn(); } catch (e) { tell(e); } refreshPanel(); paintBar(); };
  function onClick(e) {
    const b = e.target.closest('[data-p]');
    if (!b || e.target.closest('a')) return;
    const [a, ...rest] = b.dataset.p.split(':');
    run(() => acts[a](rest.join(':'), b));
  }
  $('sheet-body').addEventListener('click', onClick);
  slot.addEventListener('click', onClick);
  $('sheet-body').addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const val = (n) => f.elements[n].value.trim();
    run({
      email: () => signIn(f, false),
      username: async () => { try { const first = !st().profile; await social.setProfile({ username: val('name') }); message = ''; if (first) { view = 'home'; toast(tr('Welcome to Waybound')); } else toast(tr('Saved')); } catch (x) { message = x.message; } openFriends(); },
      join: async () => { if (val('code')) joined(await social.joinParty(val('code'))); },
      friend: async () => { if (val('name')) { await befriend(val('name')); f.reset(); } },
      chat: () => sendText(),
      rename: () => social.settings({ name: val('name') }),
    }[f.dataset.form]);
  });
  async function befriend(name) { const r = await social.addFriend(name); toast(r === 'accepted' ? tr('You and {name} are now friends', { name }) : r === 'already' ? tr('You are friends already') : tr('Request sent to {name}', { name })); }
  async function signIn(f, create) {
    try { message = await social.emailSignIn(f.elements.email.value.trim(), f.elements.pass.value, create) === 'confirm' ? tr('Open the link in the mail we sent you, then sign in.') : ''; }
    catch (e) { message = e.message; }
    openFriends();
  }
  function joined(p) { view = 'home'; toast(tr('Joined {name}', { name: p.name }), targetOf(p.plan) ? { label: tr('Route'), run: () => routeToParty() } : null); }

  // ------------------------------------------------------------------------------------------------
  // Invite links: ?party=CODE, kept while you sign in
  // ------------------------------------------------------------------------------------------------
  const inLink = new URLSearchParams(location.search).get('party');
  if (inLink) { store.set('joinCode', { code: inLink.slice(0, 6), at: Date.now() }); const u = new URL(location.href); u.searchParams.delete('party'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
  const pendingCode = () => { const j = store.get('joinCode', null); return j && Date.now() - j.at < 3600e3 ? String(j.code) : null; };
  // A link alone never puts you into a party: anybody can make one, and the people in it see where you are. So it asks once.
  let invite = null, looking = false; // { code, party: { id, name, host, people } or null }
  async function showInvite() {
    const c = pendingCode();
    if (!c || looking || !st().profile || st().needsUsername) return;
    looking = true;
    try {
      const p = await social.peekParty(c), mine = st().party;
      localStorage.removeItem('wb.joinCode');
      if (mine && (p ? p.id === mine.id : c.toUpperCase() === mine.code)) openFriends('home'); // you are in it already
      else { invite = { code: c, party: p }; openFriends('invite'); }
    } catch (e) { if (!['network', 'server', 'too_fast'].includes(e.code)) localStorage.removeItem('wb.joinCode'); tell(e); }
    setTimeout(() => { looking = false; }, 5000);
  }

  // ------------------------------------------------------------------------------------------------
  // What the others do
  // ------------------------------------------------------------------------------------------------
  function onEvent(e) {
    if (e.type === 'error') { message = e.text; openFriends(); } // stays in the sign-in panel; a toast would be gone with the next one
    else if (e.type === 'kicked') toast(tr('The host removed you from the party'));
    else if (e.type === 'gone') { toast(tr('You are no longer in {name}', { name: e.party })); if (view !== 'dm' && view !== 'chats') view = 'home'; passed.clear(); }
    else if (e.type === 'message' && !e.mine) {
      const m = e.message, text = chatText(m);
      if (m.kind === 'event') { if (m.u !== me() && !onScreen(null)) toast(text); return; }
      if (onScreen(null)) { chat.fresh.add(keyOf(m)); return; }
      chat.toast = `${m.name}: ${text.length > 90 ? text.slice(0, 88) + '…' : text}`;
      if (!listOpen()) toast(chat.toast, { label: tr('Reply'), run: () => openFriends('chat') }, 3500);
      if ((S.nav || S.drive) && store.get('readChat', true)) app.speakText(tr('{name} says: {text}', { name: m.name, text: m.kind === 'quick' ? tr(one(QUICK, m.body)?.[1] || m.body) : text.slice(0, 200) }), 'chat:' + (m.id || m.cid));
    } else if (e.type === 'dm' && !e.mine) {
      const m = e.message, text = chatText(m), name = social.profileOf(m.u)?.username || '?';
      if (onScreen(e.with)) { chat.fresh.add(keyOf(m)); return; }
      chat.toast = `${tr('{name} (private)', { name })}: ${text.length > 90 ? text.slice(0, 88) + '…' : text}`;
      if (!listOpen()) toast(chat.toast, { label: tr('Reply'), run: () => openFriends('dm', e.with) }, 3500);
      // Not read out what it says: there may be others in the car.
      if ((S.nav || S.drive) && store.get('readChat', true)) app.speakText(tr('Private message from {name}', { name }), 'chat:dm' + m.id);
    } else if (e.type === 'heart') {
      if (e.mine && !onScreen(e.with || null)) { const t = chatText(e.message); toast(tr('{name} likes "{text}"', { name: social.profileOf(e.by)?.username || '?', text: t.length > 40 ? t.slice(0, 38) + '…' : t }), { label: tr('Chat'), run: () => (e.with ? openFriends('dm', e.with) : openFriends('chat')) }, 2500); }
    } else if (e.type === 'party') {
      const was = e.before.plan, is = e.party.plan, a = targetOf(was), b = targetOf(is);
      if (b && b.id !== a?.id && b.by !== me()) toast(tr(is.meet && b === is.meet ? 'Meeting point: {place}' : 'Party destination: {place}', { place: b.name || tr('new place') }), { label: tr('Route'), run: () => routeToParty() }, 4000);
      else if (is.route && is.route.id !== was.route?.id && is.route.by !== me()) toast(tr('{name} shared their route', { name: social.profileOf(is.route.by)?.username || '?' }), { label: tr('Follow'), run: () => routeToParty(true) }, 4000);
      else if ((is.stops || []).length > (was.stops || []).length) { const x = is.stops[is.stops.length - 1]; if (x.by !== me()) toast(tr('New stop: {place}', { place: x.name || tr('Stop') }), S.nav ? { label: tr('Route'), run: () => routeToParty() } : null); }
      if (e.party.role === 'host' && e.before.role !== 'host') toast(tr('You are the host now'));
    }
  }

  // The host's map style for everybody. Your own comes back when the party ends or you switch this off;
  // picking another style yourself switches it off, too.
  let own = null, applied = '';
  function syncLook() {
    const p = st().party, want = p?.settings.look && !isHost() && store.get('partyLook', true) ? { look: p.settings.look, theme: p.settings.theme || 'auto' } : null;
    if (want) {
      if (own && `${S.look}|${S.themeMode}` !== applied) { own = null; applied = ''; store.set('partyLook', false); return; }
      const key = `${want.look}|${want.theme}`;
      if (key === applied || !app.isLook(want.look)) return;
      own ||= { look: S.look, theme: S.themeMode };
      applied = key; app.showLook(want.look, want.theme);
    } else if (own) { const o = own; own = null; if (`${S.look}|${S.themeMode}` === applied) app.showLook(o.look, o.theme); applied = ''; }
    // The host changed their own style: pass it on.
    if (p && isHost() && p.settings.look && (p.settings.look !== S.look || (p.settings.theme || 'auto') !== S.themeMode) && !lookTimer) lookTimer = setTimeout(() => { lookTimer = 0; if (isHost() && st().party.settings.look) social.settings({ settings: { look: S.look, theme: S.themeMode } }).catch(() => {}); }, 2000);
  }
  let lookTimer = 0;

  let lastTarget = '';
  function update() {
    const goal = `${st().party?.id} ${targetOf(st().party?.plan)?.id}`;
    if (goal !== lastTarget && S.here) { lastTarget = goal; updateTrip(); } // a new destination: the others want your arrival time now
    syncPeople(); drawPlan(); paintBar(); refreshPanel(); syncLook(); showInvite();
    const badge = $('friends-badge'), n = st().incoming.length + (st().party ? 0 : dmUnread()); // in a party the bar at the top counts the messages
    if (badge.textContent !== String(n)) badge.textContent = n;
    badge.classList.toggle('hidden', !n);
  }
  let due = 0;
  social.onChange(() => { if (!due) due = setTimeout(() => { due = 0; update(); }, 60); });
  social.onEvent(onEvent);
  setInterval(() => { if (st().party) { updateTrip(); paintBar(); drawPlan(); } if (S.panel === 'friends') refreshPanel(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (chatOpen() && talk().unread) markNew(); update(); readNow(); });
  $('btn-friends').onclick = () => (S.panel === 'friends' ? app.closeSheet() : openFriends(st().party && view === 'chat' ? 'chat' : !st().party && dmUnread() && !st().incoming.length ? 'chats' : 'home'));

  return { openFriends, partyHere, routeToParty, navStarted, updateTrip, relabel: () => { barHtml = ''; people.forEach((p) => { p.look = ''; }); update(); } };
}
