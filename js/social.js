// Friends, live locations and parties on Supabase.
// Loaded only when a Supabase URL and anon key are configured.
import { CONFIG } from './config.js';

const listeners = new Set();
export const state = {
  ready: false,
  user: null,        // auth user
  profile: null,     // { id, username, color }
  friends: [],       // [{ id, username, color }]
  incoming: [],      // friend requests to me
  outgoing: [],      // my pending requests
  locations: new Map(), // user_id -> { lat, lon, heading, speed, updated_at }
  party: null,       // { id, code, name, owner, dest_name, dest_lat, dest_lon }
  members: [],       // [{ id, username, color }]
  friendParties: [], // parties owned by friends that I could join
  sharing: localStorage.getItem('wb.share') !== 'off',
};

let sb = null;
let channel = null;
let pollTimer = null;
const profileCache = new Map();

export function configured() {
  return Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
}

function emit() { listeners.forEach((fn) => fn(state)); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export async function init() {
  if (!configured()) return false;
  if (!window.supabase) await loadScript('vendor/supabase.js');
  sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user || null;
  sb.auth.onAuthStateChange((_event, session) => {
    const was = state.user?.id;
    state.user = session?.user || null;
    if (state.user?.id !== was) start();
  });
  state.ready = true;
  await start();
  return true;
}

async function start() {
  stop();
  state.profile = null; state.friends = []; state.incoming = []; state.outgoing = [];
  state.locations.clear(); state.party = null; state.members = []; state.friendParties = [];
  if (!state.user) { emit(); return; }
  await refresh();
  channel = sb.channel('waybound')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locations' }, (payload) => {
      if (payload.eventType === 'DELETE') state.locations.delete(payload.old.user_id);
      else state.locations.set(payload.new.user_id, payload.new);
      emit();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => refresh())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'parties' }, () => refresh())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'party_members' }, () => refresh())
    .subscribe();
  // Realtime can drop on mobile networks; a slow poll keeps things honest.
  pollTimer = setInterval(() => { if (!document.hidden) refresh(); }, 20000);
}

function stop() {
  if (channel) { sb.removeChannel(channel); channel = null; }
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

async function profiles(ids) {
  const missing = ids.filter((id) => !profileCache.has(id));
  if (missing.length) {
    const { data } = await sb.from('profiles').select('id, username, color').in('id', missing);
    (data || []).forEach((p) => profileCache.set(p.id, p));
  }
  return ids.map((id) => profileCache.get(id)).filter(Boolean);
}

export function profileOf(id) { return profileCache.get(id) || null; }

let refreshing = null;
export function refresh() {
  if (refreshing) return refreshing;
  refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function doRefresh() {
  if (!state.user) return;
  const me = state.user.id;
  const [{ data: prof }, { data: fr }, { data: locs }, { data: myMember }] = await Promise.all([
    sb.from('profiles').select('id, username, color').eq('id', me).maybeSingle(),
    sb.from('friendships').select('requester, addressee, status'),
    sb.from('locations').select('*'),
    sb.from('party_members').select('party_id').eq('user_id', me).maybeSingle(),
  ]);
  state.profile = prof || null;
  if (prof) profileCache.set(prof.id, prof);
  const rows = fr || [];
  const accepted = rows.filter((r) => r.status === 'accepted').map((r) => (r.requester === me ? r.addressee : r.requester));
  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee === me).map((r) => r.requester);
  const outgoing = rows.filter((r) => r.status === 'pending' && r.requester === me).map((r) => r.addressee);
  await profiles([...accepted, ...incoming, ...outgoing]);
  state.friends = accepted.map((id) => profileCache.get(id)).filter(Boolean).sort((a, b) => a.username.localeCompare(b.username));
  state.incoming = incoming.map((id) => profileCache.get(id)).filter(Boolean);
  state.outgoing = outgoing.map((id) => profileCache.get(id)).filter(Boolean);
  state.locations.clear();
  (locs || []).forEach((l) => state.locations.set(l.user_id, l));

  const { data: parties } = await sb.from('parties').select('*');
  const myPartyId = myMember?.party_id || null;
  state.party = (parties || []).find((p) => p.id === myPartyId) || null;
  state.friendParties = (parties || []).filter((p) => p.id !== myPartyId && p.owner !== me);
  if (state.party) {
    const { data: mem } = await sb.from('party_members').select('user_id').eq('party_id', state.party.id);
    state.members = await profiles((mem || []).map((m) => m.user_id));
  } else {
    state.members = [];
  }
  await profiles(state.friendParties.map((p) => p.owner));
  emit();
}

// ---------- Account ----------

export async function signUp(email, password, username) {
  username = username.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new Error('Username: 3 to 20 letters, numbers or _');
  const { data: free, error: e1 } = await sb.rpc('username_available', { name: username });
  if (e1) throw e1;
  if (!free) throw new Error('That username is taken');
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
  if (error) throw error;
  return { needsConfirm: !data.session };
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  await clearLocation();
  await sb.auth.signOut();
}

// ---------- Friends ----------

export async function addFriend(username) {
  const { data, error } = await sb.rpc('add_friend', { name: username.trim() });
  if (error) throw error;
  await refresh();
  return data;
}
export async function respond(id, accept) {
  const { error } = await sb.rpc('respond_friend', { other: id, accept });
  if (error) throw error;
  await refresh();
}
export async function removeFriend(id) {
  const { error } = await sb.rpc('remove_friend', { other: id });
  if (error) throw error;
  await refresh();
}

// ---------- Location sharing ----------

let lastSent = { t: 0, lat: 0, lon: 0 };

export async function publishLocation(pos) {
  if (!sb || !state.user || !state.sharing) return;
  const { latitude: lat, longitude: lon, heading, speed, accuracy } = pos.coords;
  const now = Date.now();
  const moved = Math.hypot((lat - lastSent.lat) * 111000, (lon - lastSent.lon) * 111000 * Math.cos(lat * Math.PI / 180));
  if (now - lastSent.t < 4000 || (moved < 10 && now - lastSent.t < 30000)) return;
  lastSent = { t: now, lat, lon };
  await sb.from('locations').upsert({
    user_id: state.user.id, lat, lon,
    heading: Number.isFinite(heading) ? heading : null,
    speed: Number.isFinite(speed) ? speed : null,
    accuracy, updated_at: new Date().toISOString(),
  });
}

async function clearLocation() {
  if (!sb || !state.user) return;
  await sb.from('locations').delete().eq('user_id', state.user.id);
  lastSent = { t: 0, lat: 0, lon: 0 };
}

export async function setSharing(on) {
  state.sharing = on;
  localStorage.setItem('wb.share', on ? 'on' : 'off');
  if (!on) await clearLocation();
  emit();
}

// ---------- Parties ----------

export async function createParty(name, dest) {
  const { data, error } = await sb.rpc('create_party', {
    p_name: name, p_dest_name: dest?.title || null, p_lat: dest?.coord[1] ?? null, p_lon: dest?.coord[0] ?? null,
  });
  if (error) throw error;
  await refresh();
  return data;
}
export async function joinParty(code) {
  const { data, error } = await sb.rpc('join_party', { p_code: code });
  if (error) throw error;
  await refresh();
  return data;
}
export async function leaveParty() {
  const { error } = await sb.rpc('leave_party');
  if (error) throw error;
  await refresh();
}
export async function setPartyDestination(dest) {
  const { error } = await sb.rpc('set_party_destination', { p_dest_name: dest.title, p_lat: dest.coord[1], p_lon: dest.coord[0] });
  if (error) throw error;
  await refresh();
}
