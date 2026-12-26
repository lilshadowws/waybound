// The list of chats, and the page of one: the party's or a private one with a friend. The page is laid out like the direct messages everybody knows: your messages on the right in the
// accent colour, the others' on the left with their picture; messages somebody writes in a row form one block; the time
// stands between blocks instead of on every message (tap one to see its time, like it or answer it; two quick taps like
// it, a swipe answers it); the last line says who has seen yours.
// Everything here only turns data into HTML; js/party/ui.js puts it on the screen. Colours and corners come from the look.
import { tr, uiLang } from '../i18n.js';
import { fmtClock, escapeHtml as esc } from '../geo.js';
import { icon } from '../icons.js';

const RUN = 4 * 60e3;    // messages of one person this close together belong to one block
const PAUSE = 20 * 60e3; // after this long without a message the time is shown

const day = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export function whenText(t, now = Date.now()) {
  const days = Math.round((day(now) - day(t)) / 864e5), at = fmtClock(new Date(t));
  if (days <= 0) return at;
  return `${days === 1 ? tr('Yesterday') : new Date(t).toLocaleDateString(uiLang(), { weekday: 'short', day: 'numeric', month: 'short' })}, ${at}`;
}

// In the list of chats: only as exact as it has to be.
function shortWhen(t, now) {
  const days = Math.round((day(now) - day(t)) / 864e5), d = new Date(t);
  return days <= 0 ? fmtClock(d) : days === 1 ? tr('Yesterday') : d.toLocaleDateString(uiLang(), days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
}

// The list of chats: the party you are in, then your friends, the one who wrote last on top.
// v: { state, me, face, textOf, personOf, now, online(id) }
export const lastOf = (list) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].kind !== 'event') return list[i]; return null; };
export function chatsPage(v) {
  const s = v.state, p = s.party;
  const line = (m, names) => `${m.u === v.me ? tr('You') + ': ' : names ? nameIn(m, v) + ': ' : ''}${esc(v.textOf(m).slice(0, 80))}`;
  const row = (act, pic, name, m, unread, small, cls = '') => `<button class="chat-row${unread ? ' unread' : ''}${cls}" data-p="${act}">${pic}<span class="who"><b>${esc(name)}</b><small>${small}</small></span>${m || unread ? `<span class="end">${m ? `<time>${esc(shortWhen(m.t, v.now))}</time>` : ''}${unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}</span>` : ''}</button>`;
  let party;
  if (p) {
    const m = lastOf(s.messages), others = s.members.filter((x) => !x.me), busy = others.filter((x) => s.typing?.has(x.id));
    party = row('chat', `<span class="pile">${(others.length ? others : s.members).slice(0, 3).map((x) => v.face(x, 'tiny')).join('')}</span>`, p.name, m, s.unread, busy.length ? `<i class="busy">${tr('{name} is typing …', { name: esc(busy[0].username) })}</i>` : m ? line(m, true) : tr('No messages yet'));
  } else party = `<div class="chat-row none"><span class="t-ico">${icon('friends', 18)}</span><span class="who"><b>${tr('No active party')}</b><small>${tr('Everybody in it can write here')}</small></span><button class="btn small primary" data-p="create">${tr('Start a party')}</button></div>`;
  const list = s.friends.map((f) => { const t = s.dms.get(f.id); return { f, t, m: t && (lastOf(t.messages) || t.last) }; })
    .sort((a, b) => (b.m?.t || 0) - (a.m?.t || 0) || a.f.username.localeCompare(b.f.username));
  const friends = list.map(({ f, t, m }) => row('dm:' + f.id, `<span class="pic">${v.face(f)}${v.online(f.id) ? `<i class="dot online" role="img" aria-label="${tr('online')}"></i>` : ''}</span>`, f.username, m, t?.unread,
    t?.typing > Date.now() ? `<i class="busy">${tr('typing …')}</i>` : m?.failed ? `<i class="bad">${tr('Not sent')}</i>` : m ? line(m) : tr('Say hello'), m ? '' : ' quiet')).join('');
  return `<h2 class="set-head party-head"><button class="icon-btn" data-p="home" aria-label="${tr('Back')}">${icon('back')}</button> ${tr('Chats')}</h2>
    ${s.live ? '' : `<p class="note link-note">${tr('No connection, messages wait')}</p>`}
    <h3>${tr('Active party')}</h3>${party}
    <h3>${tr('Friends')}</h3>${friends || `<p class="note">${tr('Add friends by their username, then you can write to them here.')}</p><div class="row"><button class="btn" data-p="home">${icon('plus', 20)}${tr('Add friends')}</button></div>`}`;
}

// What stands below each other: { type: 'time' | 'new' | 'event' | 'msg', m, mine, first, last }.
// newFrom: the first message that was unread when the chat was opened (its key).
export const keyOf = (m) => m.cid || String(m.id);
export function layout(messages, me, newFrom = null) {
  const out = [];
  let prev = null; // the message before
  for (const m of messages) {
    if (!prev || m.t - prev.t > PAUSE || day(m.t) !== day(prev.t)) out.push({ type: 'time', t: m.t });
    if (newFrom && keyOf(m) === newFrom) out.push({ type: 'new' });
    prev = m;
    if (m.kind === 'event') { out.push({ type: 'event', m }); continue; }
    const over = out[out.length - 1], joined = over?.type === 'msg' && over.m.u === m.u && m.t - over.m.t < RUN;
    if (joined) over.last = false;
    out.push({ type: 'msg', m, mine: m.u === me, first: !joined, last: true });
  }
  return out;
}

// Up to three emoji and nothing else are shown large, without a bubble.
export function isBigEmoji(s) {
  if (s.length > 40 || !/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s)+$/u.test(s)) return false;
  const n = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s.replace(/\s/g, ''))].length : [...s].length;
  return n > 0 && n <= 3;
}
// Escaped text, with web addresses to tap.
export function rich(s) {
  return s.split(/(https?:\/\/[^\s<>"']+)/i).map((x, i) => {
    if (!(i % 2)) return esc(x);
    const url = x.replace(/[.,;:!?)\]]+$/, '');
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(x.slice(url.length))}`;
  }).join('');
}

// v: { state, me, face(person, cls), textOf(message), personOf(id), quick: [[code, emoji, text]], newFrom, open, below, fresh, now, online, re, dm, more }
//   open: the message whose time and buttons are shown; re: the message that is being answered; below: scrolled up, so offer the way down; fresh: messages that came just now
//   dm: a private chat, { id, line }: with whom, and what stands below the name; the state then looks like a party of two. more: older ones can be fetched
export function chatPage(v) {
  const s = v.state, p = s.party, others = s.members.filter((m) => !m.me);
  const here = others.filter((m) => m.status === 'online' || m.status === 'away');
  const writing = others.filter((m) => s.typing?.has(m.id));
  const names = (l) => l.map((m) => esc(m.username)).join(', ');
  const line = v.dm && s.link === 'on' && !writing.length ? `<small>${v.dm.line}</small>` : s.link !== 'on' ? `<small class="bad">${tr('No connection, messages wait')}</small>`
    : writing.length ? `<small class="busy">${v.dm ? tr('typing …') : writing.length === 1 ? tr('{name} is typing …', { name: names(writing) }) : tr('Several are typing …')}</small>`
      : `<small>${!others.length ? tr('Only you so far') : here.length ? tr('{names} online', { names: here.length > 3 ? here.length : names(here) }) : tr('Nobody else online')}</small>`;
  const pile = `<span class="pile">${(others.length ? others : s.members).slice(0, 3).map((m) => v.face(m, 'tiny')).join('')}</span>`;
  const items = layout(s.messages, v.me, v.newFrom);
  const lastItem = items.findLast?.((x) => x.type === 'msg') ?? [...items].reverse().find((x) => x.type === 'msg');
  const rows = items.map((x) => {
    if (x.type === 'time') return `<li class="when">${esc(whenText(x.t, v.now))}</li>`;
    if (x.type === 'new') return `<li class="new"><span>${tr('New')}</span></li>`;
    if (x.type === 'event') return `<li class="ev">${esc(v.textOf(x.m))}</li>`;
    const m = x.m, k = esc(keyOf(m)), text = v.textOf(m), who = v.personOf(m.u) || { username: m.name }, big = m.kind === 'text' && !m.re && isBigEmoji(m.body), likes = m.hearts?.length || 0;
    const cls = ['msg', x.mine ? 'mine' : '', x.first ? 'first' : '', x.last ? 'last' : '', big ? 'big' : '', m.failed ? 'failed' : m.pending ? 'pending' : '', m.kind === 'gone' ? 'gone' : '', likes ? 'liked' : '', v.fresh?.has(keyOf(m)) ? 'fresh' : ''].filter(Boolean).join(' ');
    return `<li class="${cls}"${m.id ? ` data-id="${m.id}"` : ''}>${!x.mine && x.first && !v.dm ? `<b class="from">${esc(who.username || m.name)}</b>` : ''}${!x.mine && x.last ? v.face(who, 'mini') : ''}<div class="bubble" data-p="${m.failed ? 'retry' : 'when'}:${k}">${m.re ? quote(m.re, v) : ''}${big ? esc(text) : rich(text)}${likes ? hearts(m, v) : ''}</div>${under(x, v, lastItem)}</li>`;
  }).join('');
  const dots = writing.length ? `<li class="msg first last typing">${v.face(writing[0], 'mini')}<div class="bubble" aria-label="${tr('{name} is typing …', { name: names(writing.slice(0, 1)) })}"><i></i><i></i><i></i></div></li>` : '';
  const empty = `<li class="hello">${pile}<b>${esc(p.name)}</b><span>${tr(v.dm?.wait ? 'Loading …' : 'No messages yet. Say hello, or tap a quick message.')}</span></li>`;
  const older = v.more ? `<li class="older"><button class="chip" data-p="older">${tr('Show earlier messages')}</button></li>` : '';
  return `<div class="chat-page">
    <div class="chat-head"><button class="icon-btn" data-p="chats" aria-label="${tr('Back')}">${icon('back')}</button><button class="chat-title" data-p="${v.dm ? 'person:' + v.dm.id : 'home'}">${pile}<span class="who"><b>${esc(p.name)}</b>${line}</span></button></div>
    <ul class="chat" role="log" aria-live="polite" aria-label="${tr('Chat')}">${older}${rows || empty}${dots}</ul>
    ${v.below ? `<button class="to-end" data-p="toend" aria-label="${tr('To the newest message')}">${icon('down', 22)}${s.unread ? `<span class="badge">${s.unread}</span>` : ''}</button>` : ''}
    <div class="quick-msgs">${v.quick.map(([k, e, t]) => `<button class="chip" data-safe data-p="quick:${k}">${e} ${t}</button>`).join('')}</div>
    ${v.re ? `<div class="answering"><span class="who"><b>${icon('reply', 16)} ${v.re.u === v.me ? tr('Answering yourself') : tr('Answering {name}', { name: nameIn(v.re, v) })}</b><small>${esc(v.textOf(v.re))}</small></span><button class="icon-btn" data-p="unanswer" aria-label="${tr('Do not answer this message')}">${icon('close', 20)}</button></div>` : ''}
    ${p.settings.chat === false ? `<p class="note chat-off">${tr('The host switched the chat off. Quick messages still work.')}</p>`
    : `<form class="composer" data-form="chat"><textarea name="text" rows="1" placeholder="${tr('Message …')}" aria-label="${tr('Message')}" maxlength="500" autocomplete="off" enterkeyhint="send"></textarea><button class="send" type="submit" aria-label="${tr('Send')}">${icon('send', 20)}</button></form>`}</div>`;
}

const nameIn = (m, v) => esc(v.personOf(m.u)?.username || m.name || '?');
const quote = (q, v) => `<span class="quote" data-p="find:${q.id}"><b>${q.u === v.me ? tr('You') : nameIn(q, v)}</b><span>${esc(v.textOf(q))}</span></span>`;
const likesIt = (m, v) => !!m.hearts?.includes(v.me);
function hearts(m, v) {
  const names = m.hearts.map((id) => (id === v.me ? tr('You') : v.personOf(id)?.username)).filter(Boolean).map(esc).join(', ');
  return `<button class="hearts" data-p="like:${m.id}" aria-pressed="${likesIt(m, v)}" aria-label="${tr('Liked by {names}', { names })}" title="${names}">❤️${m.hearts.length > 1 ? `<b>${m.hearts.length}</b>` : ''}</button>`;
}

// The small line below a message: its state while it is on its way, its time after a tap, who has seen the last one.
function under(x, v, lastItem) {
  const m = x.m;
  if (m.failed) return `<small class="state bad">${tr('Not sent. Tap to try again.')}</small>`;
  if (m.pending) return x.last ? `<small class="state">${v.state.link === 'on' && v.online && v.now - m.t < 5000 ? tr('Sending …') : tr('Waiting for the connection')}</small>` : '';
  const time = esc(fmtClock(new Date(m.t)));
  if (v.open === keyOf(m) && m.kind === 'gone') return `<small class="state">${time}</small>`;
  if (v.open === keyOf(m)) return `<small class="state open"><span>${time}</span><button class="chip" data-p="like:${m.id}" aria-pressed="${likesIt(m, v)}">${icon('heart', 18)}${tr('Like')}</button><button class="chip" data-p="answer:${m.id}">${icon('reply', 18)}${tr('Reply')}</button>${v.dm && x.mine ? `<button class="chip" data-p="unsend:${m.id}" aria-label="${tr('Delete for both')}" title="${tr('Delete for both')}">${icon('trash', 18)}</button>` : ''}</small>`;
  if (!x.mine || x !== lastItem) return '';
  const seen = v.state.members.filter((p) => !p.me && p.read >= m.id);
  return `<small class="state">${seen.length ? `${tr('Seen')} <span class="pile" aria-label="${seen.map((p) => esc(p.username)).join(', ')}">${seen.slice(0, 5).map((p) => v.face(p, 'micro')).join('')}</span>` : tr('Sent')}</small>`;
}
