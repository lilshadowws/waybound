// Sign-in, friends and parties for the app, on one shared Supabase project (address in js/config.js).
// The work is done in js/party/core.js; this file makes its one instance, signs people in, listens to the
// phone (online, background) and turns the server's error codes into sentences.
import { tr } from './i18n.js';
import { CONFIG } from './config.js';
import { createCore, PartyError } from './party/core.js';

const cfg = CONFIG.supabase;
let sb = null, core = null, opening = null;
const waiting = []; // what was asked of the core before it was there
const blank = { ready: false, user: null, needsUsername: false, profile: null, friends: [], incoming: [], outgoing: [], friendParties: [], locations: new Map(), party: null, members: [], messages: [], unread: 0, typing: new Map(), dms: new Map(), canDm: false, live: false, link: 'off', sharing: true, shareFriends: true, shareParty: true };
export let state = blank;

export const configured = () => Boolean(cfg.url && cfg.key);
const AUTH_KEY = 'wb.auth';
const signedInBefore = () => { try { return !!localStorage.getItem(AUTH_KEY); } catch { return false; } };
const cameBack = () => /[?&#](code|error|error_code|error_description|access_token)=/.test(location.search + location.hash);

// Signing in did not work: the address says why. Only the code counts, the sentence that comes with it is not shown:
// anybody can make a link with a sentence of their own.
function refused() {
  const q = [location.search, location.hash.slice(1)].map((x) => new URLSearchParams(x)), get = (k) => q[0].get(k) || q[1].get(k), code = get('error_code') || get('error');
  if (!code && !get('error_description')) return '';
  return TEXT[['access_denied', 'otp_expired'].includes(code) ? code : 'no_sign_in'];
}

// The library (60 kB) is only loaded for people who are signed in or about to.
function open() {
  return (opening ||= import('../vendor/supabase/supabase.js').then(({ createClient }) => {
    sb = createClient(cfg.url, cfg.key, {
      auth: { flowType: 'pkce', storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      realtime: { heartbeatIntervalMs: 15000 },
    });
    core = createCore({ sb, storage: localStorage });
    state = core.state;
    for (const [fn, ...args] of waiting.splice(0)) core[fn](...args);
    // Not inside the callback itself: the library waits for it before it answers anything else.
    sb.auth.onAuthStateChange((ev, session) => setTimeout(() => {
      if (session) core.start(session.user);
      else { core.stop(); state.ready = true; ping(); }
    }, 0));
  }).catch((err) => { opening = null; throw err; }));
}

export async function init() {
  if (!configured()) return false;
  addEventListener('pagehide', () => core?.bye(), { capture: true }); // before the library closes the line
  document.addEventListener('visibilitychange', () => { if (!core) return; core.setAway(document.hidden); if (!document.hidden) core.wake(); });
  addEventListener('online', () => core?.wake());
  addEventListener('pageshow', (e) => { if (e.persisted) core?.wake(); });
  if (!signedInBefore() && !cameBack()) { blank.ready = true; ping(); return true; }
  const no = refused();
  if (no) setTimeout(() => { for (const f of eventFns) f({ type: 'error', text: tr(no) }); }, 0);
  await open();
  if (cameBack()) history.replaceState(null, '', location.pathname);
  return true;
}

// ---------- Listening ----------
// Works before the core exists, so callers don't have to care.
const changeFns = new Set(), eventFns = new Set();
function ping() { for (const f of changeFns) f(state); }
waiting.push(['onChange', ping], ['onEvent', (e) => { for (const f of eventFns) f(e); }]);
const later = (fn) => (...args) => { if (core) return core[fn](...args); waiting.push([fn, ...args]); return undefined; };
export const onChange = (f) => { changeFns.add(f); return () => changeFns.delete(f); };
export const onEvent = (f) => { eventFns.add(f); return () => eventFns.delete(f); };
export const onAlert = later('onAlert');   // (alert, member): { type, lat, lon, dir, t } from somebody in your party

export function profileOf(id) { return state.members.find((m) => m.id === id) || state.friends.find((f) => f.id === id) || (state.profile?.id === id ? state.profile : null); }
export const now = () => (core ? core.now() : Date.now()); // the clock shared by everybody

// ---------- Doing things ----------
export const TEXT = {
  network: 'No connection. Try again when you are online.', server: 'The server did not answer properly. Try again in a moment.',
  access_denied: 'You did not allow the sign-in', otp_expired: 'That link is too old or was used already', no_sign_in: 'Signing in did not work. Please try again.',
  not_signed_in: 'Sign in first', no_profile: 'Pick a username first',
  bad_username: 'Username: 3 to 20 letters, numbers or _', username_taken: 'That username is taken', no_user: 'There is nobody with that username',
  thats_you: 'That is you', too_many: 'That is too many', wrong_code: 'There is no party with that code', too_many_tries: 'Too many wrong codes. Wait 10 minutes.',
  removed: 'The host removed you from this party', locked: 'This party is locked. Ask the host to open it.', full: 'This party is full',
  no_party: 'You are not in a party any more', not_allowed: 'Only the host can do that', not_member: 'That player is not in the party any more', host_is_here: 'The host was here a moment ago. You can take over after 2 minutes.',
  chat_off: 'The host switched the chat off', not_friends: 'You are not friends any more', too_fast: 'Slow down a little', bad_place: 'That place can not be used', too_big: 'That is too much to share', bad_request: 'That did not work',
};
export function explain(err) { return err instanceof PartyError ? tr(TEXT[err.code] || TEXT.server) : err.message; }
const does = (fn) => async (...args) => {
  if (!core) throw new Error(tr(TEXT.not_signed_in));
  try { return await core[fn](...args); } catch (e) { const x = new Error(explain(e)); x.code = e.code; throw x; }
};
export const setProfile = does('setProfile'), addFriend = does('addFriend'), respond = does('respond'), removeFriend = does('removeFriend');
export const createParty = does('createParty'), peekParty = does('peekParty'), joinParty = does('joinParty'), joinFriendParty = does('joinFriendParty'), leaveParty = does('leaveParty'), endParty = does('endParty');
export const member = does('member'), claimHost = does('claimHost'), settings = does('settings'), plan = does('plan'), setSharing = does('setSharing'), rpc = does('rpc');
export const send = (...a) => core?.send(...a), markRead = () => core?.markRead(), setTrip = (t) => core?.setTrip(t);
export const typing = (on) => core?.typing(on), retry = (cid) => core?.retry(cid), heart = (id, on) => core?.heart(id, on);
// Direct messages; the first argument is the friend's id
export const dmOpen = (id) => core?.dmOpen(id), dmOlder = (id) => core?.dmOlder(id), dmSend = (...a) => core?.dmSend(...a), dmRetry = (id, cid) => core?.dmRetry(id, cid);
export const dmHeart = (...a) => core?.dmHeart(...a), dmTyping = (id, on) => core?.dmTyping(id, on), dmRead = (id) => core?.dmRead(id), dmUnsend = does('dmUnsend');
export const listen = (topic, handlers, onUp) => core?.open(topic, handlers, onUp), unlisten = (topic) => core?.close(topic);
// { type, lat, lon, dir }: warns the others in your party; does nothing outside of one
export const sendAlert = (a) => !!core?.sendAlert(a);

// Called with every position the phone reports. The core decides what is worth sending.
export function publishLocation(p, { speed = p.coords.speed, course = p.coords.heading } = {}) {
  if (!core || !state.profile) return;
  const age = Math.min(Math.max(0, Date.now() - p.timestamp), 10000);
  core.position({ lat: p.coords.latitude, lon: p.coords.longitude, h: Number.isFinite(course) ? Math.round(course) : null, s: Number.isFinite(speed) ? Math.round(speed * 10) / 10 : 0, a: Math.round(p.coords.accuracy || 0), t: core.now() - age });
}

// ---------- Account ----------
export async function signInWith(provider) {
  await open();
  // A way of signing in that is not set up would end on a bare error page, so ask first.
  try { const r = await fetch(`${cfg.url}/auth/v1/settings`, { headers: { apikey: cfg.key } }); if (r.ok && (await r.json()).external?.[provider] === false) throw friendly({ code: 'provider_disabled' }); } catch (e) { if (!(e instanceof TypeError)) throw e; }
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined } });
  if (error) throw friendly(error);
}
// Returns 'confirm' when a mail has to be answered first.
export async function emailSignIn(email, password, create) {
  await open();
  const { data, error } = create ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }) : await sb.auth.signInWithPassword({ email, password });
  if (error) throw friendly(error);
  return data.session ? 'in' : 'confirm';
}
function friendly(err) {
  const map = {
    invalid_credentials: 'Wrong email or password.', user_already_exists: 'That email already has an account. Sign in instead.', email_exists: 'That email already has an account. Sign in instead.',
    weak_password: 'Use at least {n} characters for the password.', email_not_confirmed: 'Open the link in the mail we sent you first.',
    over_email_send_rate_limit: 'Too many mails were sent just now. Use Google, or try again in an hour.', provider_disabled: 'This way of signing in is not switched on yet.',
  };
  const n = /at least (\d+)/.exec(err.message)?.[1] || 12; // how long a password has to be is set on the server, which says so
  return new Error(map[err.code] ? tr(map[err.code], { n }) : /provider is not enabled/i.test(err.message) ? tr(map.provider_disabled) : /fetch|network/i.test(err.message) ? tr(TEXT.network) : err.message);
}
export async function signOut() {
  if (!core) return;
  core.bye();
  if (state.sharing) await core.rpc('beat', { p: {} }).catch(() => {}); // takes the last position away
  await sb.auth.signOut({ scope: 'local' });
  core.forget();
}
export async function deleteAccount() { await does('deleteAccount')(); await sb.auth.signOut({ scope: 'local' }).catch(() => {}); }
