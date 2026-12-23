// Friends, live locations and parties on Firebase (Google sign-in + Realtime Database).
// Loaded only when a Firebase config is present (js/config.js or pasted in the app).
//
// Database layout (privacy rules in firebase/database.rules.json):
//   users/{uid}               { username, color }
//   usernames/{lowercase}     uid
//   friendRequests/{to}/{from}, outgoing/{from}/{to}   timestamp
//   friends/{uid}/{other}     true
//   locations/{uid}           { lat, lon, heading, speed, accuracy, t }
//   memberOf/{uid}            party code
//   parties/{code}            { name, owner, created, dest: { name, lat, lon }, members: { uid: true } }
import { tr } from './i18n.js';
import { CONFIG } from './config.js';

const listeners = new Set();
export const state = {
  ready: false,
  user: null,        // { id, email, name }
  needsUsername: false,
  profile: null,     // { id, username, color }
  friends: [],
  incoming: [],
  outgoing: [],
  locations: new Map(), // uid -> { lat, lon, heading, speed, updated_at }
  party: null,       // { id, code, name, owner, dest_name, dest_lat, dest_lon }
  members: [],
  friendParties: [],
  sharing: localStorage.getItem('wb.share') !== 'off',
};

let fb = null; // { app, auth, db, A (auth module), D (database module) }
const profileCache = new Map();
const subs = new Map(); // key -> unsubscribe
const friendParty = new Map(); // friend uid -> code
const partyCache = new Map(); // code -> party
let friendIds = new Set();

export function configured() {
  const c = CONFIG.firebase;
  return Boolean(c && c.apiKey && c.databaseURL);
}

let emitQueued = false;
function emit() {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => { emitQueued = false; listeners.forEach((fn) => fn(state)); });
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function handles() { return fb; }
export function profileOf(id) { return profileCache.get(id) || null; }

function listen(key, path, cb) {
  if (subs.has(key)) return;
  const unsub = fb.D.onValue(fb.D.ref(fb.db, path), (snap) => cb(snap.val()), (err) => console.warn(path, err.message));
  subs.set(key, unsub);
}
function unlisten(key) { const u = subs.get(key); if (u) { u(); subs.delete(key); } }
function unlistenPrefix(prefix) { for (const k of [...subs.keys()]) if (k.startsWith(prefix)) unlisten(k); }

const r = (path) => fb.D.ref(fb.db, path);

export async function init() {
  if (!configured()) return false;
  const [appMod, A, D] = await Promise.all([
    import('../vendor/firebase/firebase-app.js'),
    import('../vendor/firebase/firebase-auth.js'),
    import('../vendor/firebase/firebase-database.js'),
  ]);
  const app = appMod.initializeApp(CONFIG.firebase);
  const auth = A.getAuth(app);
  await A.setPersistence(auth, A.browserLocalPersistence).catch(() => {});
  fb = { app, auth, db: D.getDatabase(app), A, D };
  // Local testing against the Firebase emulators: localStorage['wb.emulator'] = '1'.
  if (localStorage.getItem('wb.emulator')) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    D.connectDatabaseEmulator(fb.db, '127.0.0.1', 9000);
  }
  // Finish a redirect sign-in, if one is in progress.
  A.getRedirectResult(auth).catch((err) => console.warn('Sign-in redirect:', err.message));
  A.onAuthStateChanged(auth, (u) => {
    stopAll();
    state.user = u ? { id: u.uid, email: u.email, name: u.displayName } : null;
    state.ready = true;
    if (u) startUser(); else emit();
  });
  return true;
}

function stopAll() {
  for (const k of [...subs.keys()]) unlisten(k);
  Object.assign(state, {
    needsUsername: false, profile: null, friends: [], incoming: [], outgoing: [], party: null, members: [], friendParties: [],
  });
  state.locations.clear(); friendParty.clear(); partyCache.clear(); friendIds = new Set();
}

function startUser() {
  const me = state.user.id;
  listen('me', `users/${me}`, (p) => {
    if (p) { state.profile = { id: me, ...p }; profileCache.set(me, state.profile); state.needsUsername = false; }
    else { state.profile = null; state.needsUsername = true; }
    emit();
  });
  listen('myloc', `locations/${me}`, (l) => { setLoc(me, l); });
  listen('friends', `friends/${me}`, (v) => {
    const ids = new Set(Object.keys(v || {}));
    for (const id of friendIds) if (!ids.has(id)) { unlistenPrefix(`f:${id}:`); state.locations.delete(id); friendParty.delete(id); }
    friendIds = ids;
    for (const id of ids) watchPerson(id, true);
    rebuildFriends();
  });
  listen('incoming', `friendRequests/${me}`, async (v) => {
    const ids = Object.keys(v || {});
    await Promise.all(ids.map(loadProfile));
    state.incoming = ids.map(profileOf).filter(Boolean);
    emit();
  });
  listen('outgoing', `outgoing/${me}`, async (v) => {
    const ids = Object.keys(v || {});
    await Promise.all(ids.map(loadProfile));
    state.outgoing = ids.map(profileOf).filter(Boolean);
    emit();
  });
  listen('memberOf', `memberOf/${me}`, (code) => {
    unlistenPrefix('party:');
    if (!code) { state.party = null; state.members = []; rebuildMembers(); emit(); return; }
    listen(`party:${code}`, `parties/${code}`, (p) => {
      if (!p) { state.party = null; state.members = []; fb.D.remove(r(`memberOf/${me}`)).catch(() => {}); emit(); return; }
      state.party = toParty(code, p);
      const ids = Object.keys(p.members || {});
      state.memberIds = ids;
      for (const id of ids) if (id !== me) watchPerson(id, false, `party:${code}:`);
      rebuildMembers();
    });
  });
}

function toParty(code, p) {
  return {
    id: code, code, name: p.name, owner: p.owner,
    dest_name: p.dest?.name ?? null, dest_lat: p.dest?.lat ?? null, dest_lon: p.dest?.lon ?? null,
    members: p.members || {},
  };
}

function setLoc(id, l) {
  if (l && Number.isFinite(l.lat)) {
    state.locations.set(id, { user_id: id, lat: l.lat, lon: l.lon, heading: l.heading ?? null, speed: l.speed ?? null, updated_at: new Date(l.t).toISOString() });
  } else state.locations.delete(id);
  emit();
}

async function loadProfile(id) {
  if (profileCache.has(id)) return profileCache.get(id);
  const snap = await fb.D.get(r(`users/${id}`));
  if (snap.exists()) profileCache.set(id, { id, ...snap.val() });
  return profileCache.get(id) || null;
}

// Watch a person's profile and location; for friends also which party they are in.
function watchPerson(id, isFriend, prefix = `f:${id}:`) {
  const p = isFriend ? `f:${id}:` : prefix + id + ':';
  listen(p + 'profile', `users/${id}`, (v) => { if (v) profileCache.set(id, { id, ...v }); rebuildFriends(); rebuildMembers(); });
  listen(p + 'loc', `locations/${id}`, (l) => setLoc(id, l));
  if (isFriend) {
    listen(p + 'party', `memberOf/${id}`, (code) => {
      unlisten(p + 'partydata');
      if (code) {
        friendParty.set(id, code);
        listen(p + 'partydata', `parties/${code}`, (pd) => { if (pd) partyCache.set(code, toParty(code, pd)); else partyCache.delete(code); rebuildFriendParties(); });
      } else { friendParty.delete(id); rebuildFriendParties(); }
    });
  }
}

function rebuildFriends() {
  state.friends = [...friendIds].map(profileOf).filter(Boolean).sort((a, b) => a.username.localeCompare(b.username));
  rebuildFriendParties();
  emit();
}
function rebuildMembers() {
  state.members = (state.party ? Object.keys(state.party.members) : []).map(profileOf).filter(Boolean);
  rebuildFriendParties();
  emit();
}
function rebuildFriendParties() {
  const mine = state.party?.code;
  const seen = new Map();
  for (const code of friendParty.values()) {
    const p = partyCache.get(code);
    if (p && code !== mine) seen.set(code, p);
  }
  state.friendParties = [...seen.values()];
  emit();
}

// ---------- Account ----------

export function canUseApple() { return Boolean(CONFIG.firebase?.apple); }

export async function signInWith(providerName) {
  const { A, auth } = fb;
  const provider = providerName === 'apple' ? new A.OAuthProvider('apple.com') : new A.GoogleAuthProvider();
  if (providerName === 'apple') { provider.addScope('email'); provider.addScope('name'); }
  try {
    await A.signInWithPopup(auth, provider);
  } catch (err) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(err.code)) {
      await A.signInWithRedirect(auth, provider);
    } else if (err.code !== 'auth/popup-closed-by-user') {
      throw friendly(err);
    }
  }
}

export async function emailSignIn(email, password, create) {
  const { A, auth } = fb;
  try {
    if (create) await A.createUserWithEmailAndPassword(auth, email, password);
    else await A.signInWithEmailAndPassword(auth, email, password);
  } catch (err) { throw friendly(err); }
}

function friendly(err) {
  const map = {
    'auth/unauthorized-domain': tr('This website is not yet allowed in Firebase. Add it under Authentication > Settings > Authorized domains.'),
    'auth/operation-not-allowed': tr('This sign-in method is not turned on in Firebase yet.'),
    'auth/invalid-credential': tr('Wrong email or password.'),
    'auth/email-already-in-use': tr('That email already has an account. Sign in instead.'),
    'auth/weak-password': tr('Use at least 6 characters for the password.'),
    'PERMISSION_DENIED': tr('Not allowed. Check that the database rules from the README are published.'),
  };
  return new Error(map[err.code] || err.message.replace(/^Firebase: /, ''));
}

export async function chooseUsername(name) {
  name = name.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) throw new Error(tr('Username: 3 to 20 letters, numbers or _'));
  const me = state.user.id;
  const lower = name.toLowerCase();
  const taken = await fb.D.get(r(`usernames/${lower}`));
  if (taken.exists() && taken.val() !== me) throw new Error(tr('That username is taken'));
  const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'];
  try {
    await fb.D.update(r('/'), {
      [`usernames/${lower}`]: me,
      [`users/${me}`]: { username: name, color: colors[Math.floor(Math.random() * colors.length)] },
    });
  } catch (err) {
    throw err.message.includes('PERMISSION') ? new Error(tr('That username is taken')) : err;
  }
}

export async function signOut() {
  await clearLocation();
  await fb.A.signOut(fb.auth);
}

// ---------- Friends ----------

export async function addFriend(username) {
  const me = state.user.id;
  const uid = (await fb.D.get(r(`usernames/${username.trim().toLowerCase()}`))).val();
  if (!uid) throw new Error(tr('No user called {name}', { name: username }));
  if (uid === me) throw new Error(tr('That is you'));
  if (friendIds.has(uid)) return 'already';
  // They already asked me: accept instead.
  if (state.incoming.some((p) => p.id === uid)) { await respond(uid, true); return 'accepted'; }
  await fb.D.update(r('/'), {
    [`friendRequests/${uid}/${me}`]: Date.now(),
    [`outgoing/${me}/${uid}`]: Date.now(),
  });
  return 'requested';
}

export async function respond(id, accept) {
  const me = state.user.id;
  const up = { [`friendRequests/${me}/${id}`]: null, [`outgoing/${id}/${me}`]: null };
  if (accept) { up[`friends/${me}/${id}`] = true; up[`friends/${id}/${me}`] = true; }
  await fb.D.update(r('/'), up);
}

export async function removeFriend(id) {
  const me = state.user.id;
  await fb.D.update(r('/'), { [`friends/${me}/${id}`]: null, [`friends/${id}/${me}`]: null });
}

// ---------- Location sharing ----------

let lastSent = { t: 0, lat: 0, lon: 0 };

export async function publishLocation(pos) {
  if (!fb || !state.user || !state.profile || !state.sharing) return;
  const { latitude: lat, longitude: lon, heading, speed, accuracy } = pos.coords;
  const now = Date.now();
  const moved = Math.hypot((lat - lastSent.lat) * 111000, (lon - lastSent.lon) * 111000 * Math.cos(lat * Math.PI / 180));
  if (now - lastSent.t < 4000 || (moved < 10 && now - lastSent.t < 30000)) return;
  lastSent = { t: now, lat, lon };
  await fb.D.set(r(`locations/${state.user.id}`), {
    lat, lon, t: now,
    heading: Number.isFinite(heading) ? Math.round(heading) : null,
    speed: Number.isFinite(speed) ? Math.round(speed * 10) / 10 : null,
    accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
  });
}

async function clearLocation() {
  if (!fb || !state.user) return;
  await fb.D.remove(r(`locations/${state.user.id}`)).catch(() => {});
  lastSent = { t: 0, lat: 0, lon: 0 };
}

export async function setSharing(on) {
  state.sharing = on;
  localStorage.setItem('wb.share', on ? 'on' : 'off');
  if (!on) await clearLocation();
  emit();
}

// ---------- Parties ----------

function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

export async function createParty(name, dest) {
  const me = state.user.id;
  if (state.party) await leaveParty();
  const code = newCode();
  const party = { name, owner: me, created: Date.now(), members: { [me]: true } };
  if (dest) party.dest = { name: dest.title, lat: dest.coord[1], lon: dest.coord[0] };
  await fb.D.set(r(`parties/${code}`), party);
  await fb.D.set(r(`memberOf/${me}`), code);
  return { code, name };
}

export async function joinParty(code) {
  const me = state.user.id;
  code = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error(tr('Party codes have 6 letters or numbers'));
  const snap = await fb.D.get(r(`parties/${code}`));
  if (!snap.exists()) throw new Error(tr('No party with code {code}', { code }));
  if (state.party && state.party.code !== code) await leaveParty();
  await fb.D.set(r(`parties/${code}/members/${me}`), true);
  await fb.D.set(r(`memberOf/${me}`), code);
  const p = toParty(code, snap.val());
  return p;
}

export async function leaveParty() {
  const me = state.user.id;
  const p = state.party;
  if (!p) return;
  const others = Object.keys(p.members).filter((id) => id !== me);
  await fb.D.remove(r(`memberOf/${me}`));
  if (!others.length) await fb.D.remove(r(`parties/${p.code}`)).catch(() => {});
  else await fb.D.remove(r(`parties/${p.code}/members/${me}`));
}

export async function setPartyDestination(dest) {
  if (!state.party) return;
  await fb.D.set(r(`parties/${state.party.code}/dest`), { name: dest.title, lat: dest.coord[1], lon: dest.coord[0] });
}

export async function refresh() { /* live listeners keep everything current */ }
