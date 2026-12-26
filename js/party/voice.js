// Voice chat in a party: every phone sends its microphone straight to every other one (WebRTC, up to 12 people),
// so no sound goes through a server of ours. The party's channel is only used to set the calls up.
//
//  * Of two phones the one with the smaller id calls; so both never call at the same moment.
//  * A call that breaks is repaired (ICE restart) and, if that fails, made again, for as long as you stay in the chat.
//  * All voices run through one volume control of the app's audio mixer, which turns them down while a direction or
//    warning is spoken.
//  * The same calls carry the live positions, which then cost no messages (see core.js, pump).

export const MAX_VOICE = 12;
const BITRATE = 24000;

// Opus for speech: small, with repair data for lost packets, and nearly silent when nobody talks. Written into what the
// other phone sent, which is what this one's encoder follows; browsers do not like their own descriptions changed.
export function tuneSdp(sdp) {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  const want = { useinbandfec: 1, usedtx: 1, stereo: 0, maxaveragebitrate: BITRATE };
  const line = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const m = line.exec(sdp);
  const have = m ? Object.fromEntries(m[1].split(';').map((x) => x.trim().split('='))) : {};
  const text = `a=fmtp:${pt} ${Object.entries({ ...have, ...want }).map(([k, v]) => `${k}=${v}`).join(';')}`;
  return m ? sdp.replace(line, text) : sdp.replace(new RegExp(`(a=rtpmap:${pt} [^\\r\\n]*)`), `$1\r\n${text}`);
}

export function createVoice({ social, mixer, onChange = () => {}, win = globalThis, giveUp = 12000 }) {
  const peers = new Map();   // member id -> { pc, dc, out, meter, sid, up, timer, tries, quiet }
  const present = new Map(); // member id -> their call id: who is in the voice chat, also shown to those who are not
  const silenced = new Set(); // muted by me, on this phone only
  const st = { on: false, busy: false, muted: false, error: '', volume: 1, speaking: new Set(), present, silenced, connected: () => [...peers.values()].filter((p) => p.up).length,
    // How the call with somebody in the chat stands: 'on', 'connecting' or 'failed' (it keeps trying)
    call: (id) => (peers.get(id)?.up ? 'on' : (fails.get(id) || 0) >= 2 ? 'failed' : 'connecting') };
  const fails = new Map();   // member id -> calls in a row that never worked
  let mic = null, bus = null, sid = '', ping = null, meterTimer = null, lastNews = '';
  const me = () => social.state.profile?.id;
  const others = () => social.state.members.filter((m) => !m.me);
  const news = () => onChange(st);
  const signal = (to, d) => social.signal(to, { ...d, sid });

  // ---------- Joining and leaving ----------
  async function join() {
    if (st.on || st.busy) return;
    if (!win.RTCPeerConnection || !win.navigator.mediaDevices?.getUserMedia) { st.error = 'unsupported'; news(); return; }
    st.busy = true; st.error = ''; news();
    try {
      mixer.unlock();
      mixer.setVoiceChat(true); // before the microphone opens, so that the phone switches its audio only once
      social.iceServers().catch(() => {}); // have them ready for the first call
      await openMic();
      mixer.unlock(); // opening the microphone can stop the sound of the page
      sid = Math.random().toString(36).slice(2, 10);
      st.on = true; st.muted = false;
      bus = mixer.voiceBus(st.volume);
      social.setPeers(link);
      signal('*', { k: 'here' });
      ping = setInterval(check, 5000);
      meterTimer = setInterval(readMeters, 200);
    } catch (e) {
      st.error = e.name === 'NotAllowedError' ? 'blocked' : e.name === 'NotFoundError' ? 'nomic' : 'failed';
      mixer.setVoiceChat(false);
    }
    st.busy = false; news();
  }
  async function openMic() {
    const stream = await win.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    mic?.getTracks().forEach((t) => t.stop());
    mic = stream;
    const track = mic.getAudioTracks()[0];
    // A phone call or another app can take the microphone away: ask for it again.
    track.onended = () => { if (st.on && mic === stream) setTimeout(() => { if (st.on && mic === stream) openMic().catch(() => { st.error = 'nomic'; news(); }); }, 1500); };
    paintMute();
    for (const p of peers.values()) p.pc.getSenders().find((s) => s.track?.kind === 'audio' || s.wbAudio)?.replaceTrack(track).catch(() => {});
  }
  function leave() {
    if (!st.on) return;
    signal('*', { k: 'left' }); fails.clear();
    st.on = false;
    clearInterval(ping); clearInterval(meterTimer);
    for (const id of [...peers.keys()]) hangUp(id);
    mic?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); mic = null;
    bus?.close(); bus = null;
    social.setPeers(null);
    mixer.setVoiceChat(false);
    st.speaking.clear();
    news();
  }
  const byHost = () => !!social.state.members.find((m) => m.me)?.muted;
  function paintMute() { mic?.getAudioTracks().forEach((t) => { t.enabled = !st.muted && !byHost(); }); }
  function mute(on = !st.muted) { st.muted = on; paintMute(); news(); }
  function silence(id, on = !silenced.has(id)) { if (on) silenced.add(id); else silenced.delete(id); paintGains(); news(); }
  function setVolume(v) { st.volume = v; bus?.setVolume(v); news(); }
  function paintGains() {
    for (const [id, p] of peers) p.out?.setGain(silenced.has(id) || others().find((m) => m.id === id)?.muted ? 0 : 1);
  }

  // ---------- One call ----------
  const caller = (id) => me() < id;
  async function call(id, theirSid) {
    hangUp(id);
    const p = { sid: theirSid, up: false, tries: 0, pend: [], ice: [], since: Date.now() };
    peers.set(id, p);
    const servers = await social.iceServers();
    if (peers.get(id) !== p || !st.on) return null;
    const pc = p.pc = new win.RTCPeerConnection({ iceServers: servers, bundlePolicy: 'max-bundle' });
    const sender = pc.addTrack(mic.getAudioTracks()[0], mic); sender.wbAudio = true;
    const dc = p.dc = pc.createDataChannel('live', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    dc.onmessage = (e) => { try { social.fromPeer(id, JSON.parse(e.data)); } catch { /* not ours */ } };
    pc.ontrack = (e) => {
      p.out?.close();
      const heard = () => { try { return e.receiver.getSynchronizationSources()[0]?.audioLevel ?? null; } catch { return null; } };
      p.out = bus.add(e.streams[0] || new win.MediaStream([e.track]), heard); paintGains();
    };
    // Addresses are collected for a moment and sent together: every message counts for the whole party.
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      p.ice.push(e.candidate.toJSON());
      if (p.sdpSent && !p.iceTimer) p.iceTimer = setTimeout(() => { p.iceTimer = null; signal(id, { k: 'ice', c: p.ice.splice(0), for: p.sid }); }, 400);
    };
    pc.onconnectionstatechange = () => {
      if (peers.get(id) !== p) return;
      const s = pc.connectionState;
      if (s === 'connected') { p.up = true; p.tries = 0; fails.delete(id); tell(id, p, 8000); clearTimeout(p.timer); p.timer = null; limit(pc); }
      else if (s === 'disconnected') { p.up = false; repair(id, p, 2500); } // often comes back by itself
      else if (s === 'failed') { p.up = false; tell(id, p, 0); repair(id, p, 0); }
      news();
    };
    return p;
  }
  function limit(pc) {
    for (const s of pc.getSenders()) {
      if (s.track?.kind !== 'audio') continue;
      try { const q = s.getParameters(); if (q.encodings?.length) { q.encodings[0].maxBitrate = BITRATE; s.setParameters(q).catch(() => {}); } } catch { /* fine without */ }
    }
  }
  async function offer(id, p, restart = false) {
    const pc = p.pc;
    p.sdpSent = false;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart: restart }));
    await gathered(pc);
    if (peers.get(id) !== p) return;
    p.ice.length = 0; // they are in the description
    signal(id, { k: 'offer', sdp: pc.localDescription.sdp, for: p.sid }); p.sdpSent = true;
  }
  // Wait for the addresses, but not for a slow server.
  const gathered = (pc) => new Promise((r) => {
    if (pc.iceGatheringState === 'complete') { r(); return; }
    const t = setTimeout(r, 1000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } });
  });
  function repair(id, p, wait) {
    if (p.timer) return;
    p.timer = setTimeout(() => {
      p.timer = null;
      if (peers.get(id) !== p || p.up || !st.on) return;
      if (social.state.link !== 'on') { repair(id, p, 2000); return; } // no way to tell the other one yet
      if (++p.tries > 2) { failed(id); hangUp(id); signal(id, { k: 'here' }); return; } // start over
      if (caller(id)) offer(id, p, true).catch(() => {}); else signal(id, { k: 'again', for: p.sid });
      repair(id, p, 6000);
    }, wait);
  }
  function failed(id) { fails.set(id, (fails.get(id) || 0) + 1); news(); }
  // Tells our server once per call how it went, so that a silent call can be explained: no names, places, addresses or sound.
  async function tell(id, p, wait) {
    if (p.told || !p.pc) return;
    p.told = true;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (peers.get(id) !== p) return;
    try {
      const all = new Map(); (await p.pc.getStats()).forEach((x) => all.set(x.id, x));
      const list = [...all.values()], pick = (t) => list.find((x) => x.type === t && (x.kind || 'audio') === 'audio') || {};
      const pair = list.find((x) => x.type === 'candidate-pair' && x.state === 'succeeded' && x.nominated) || {};
      const kinds = (t) => [...new Set(list.filter((x) => x.type === t).map((x) => `${x.candidateType}/${x.protocol}`))].join();
      const inn = pick('inbound-rtp'), track = mic?.getAudioTracks()[0];
      social.voiceReport({ state: p.pc.connectionState, ice: p.pc.iceConnectionState, way: [all.get(pair.localCandidateId)?.candidateType, all.get(pair.remoteCandidateId)?.candidateType].join('-'), mine: kinds('local-candidate'), theirs: kinds('remote-candidate'),
        in: inn.bytesReceived || 0, energy: +(inn.totalAudioEnergy || 0).toFixed(5), out: pick('outbound-rtp').bytesSent || 0, mic: track ? `${track.readyState}${track.muted ? ' muted' : ''}${track.enabled ? '' : ' off'}` : 'none', play: bus?.state?.() });
    } catch { /* only for finding faults */ }
  }
  function hangUp(id) {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id);
    clearTimeout(p.timer); clearTimeout(p.iceTimer);
    p.out?.close();
    if (p.pc) { p.pc.onconnectionstatechange = p.pc.onicecandidate = p.pc.ontrack = null; p.pc.close(); }
    st.speaking.delete(id);
  }

  async function onSignal(from, d) {
    if (!d || typeof d.sid !== 'string') return;
    if (d.k === 'left') { present.delete(from); hangUp(from); news(); return; }
    const fresh = present.get(from) !== d.sid;
    present.set(from, d.sid);
    if (fresh) news();
    if (!st.on) return;
    if (d.for && d.for !== sid) return; // meant for a call before the last refresh
    let p = peers.get(from);
    try {
      if (d.k === 'here') {
        if (!fresh && p && (p.up || Date.now() - p.since < giveUp)) return;
        if (caller(from)) { p = await call(from, d.sid); if (p) await offer(from, p); }
        else signal(from, { k: 'here' }); // they are the one who calls
      } else if (d.k === 'offer') {
        if (!p || p.sid !== d.sid || !p.pc || p.pc.signalingState === 'closed') p = await call(from, d.sid);
        if (!p) return;
        const pc = p.pc; p.sdpSent = false;
        await pc.setRemoteDescription({ type: 'offer', sdp: tuneSdp(d.sdp) });
        await late(p);
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (peers.get(from) !== p) return;
        p.ice.length = 0;
        signal(from, { k: 'answer', sdp: pc.localDescription.sdp, for: d.sid }); p.sdpSent = true;
      } else if (!p || p.sid !== d.sid) { /* old */ } else if (d.k === 'ice') {
        p.pend.push(...(d.c || [])); // also while our side of the call is still being made
        if (p.pc?.remoteDescription) await late(p);
      } else if (!p.pc) { /* too early */ } else if (d.k === 'answer') {
        if (p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription({ type: 'answer', sdp: tuneSdp(d.sdp) }); await late(p); }
      } else if (d.k === 'again' && caller(from) && !p.up) await offer(from, p, true);
    } catch (e) { console.warn('Voice:', e.message); if (p && peers.get(from) === p) repair(from, p, 1000); }
  }
  async function late(p) { for (const c of p.pend.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); }

  // Every 5 seconds: call those who are in the chat but not connected; forget those who went.
  let micAt = 0;
  function check() {
    // Another app took the microphone and did not give it back
    const t = mic?.getAudioTracks()[0];
    if (t?.muted && !win.document?.hidden && Date.now() - micAt > 15000) { micAt = Date.now(); openMic().catch(() => {}); }
    const known = new Set(others().map((m) => m.id));
    for (const id of [...present.keys()]) if (!known.has(id)) { present.delete(id); hangUp(id); }
    if (social.state.link !== 'on') return;
    const lost = [...present.keys()].filter((id) => { const p = peers.get(id); return !p || (!p.up && !p.timer && Date.now() - p.since > giveUp); });
    for (const id of lost) { if (peers.has(id)) { tell(id, peers.get(id), 0); failed(id); } hangUp(id); signal(id, { k: 'here' }); }
  }
  // The party changed: tell newcomers that we are in the chat; somebody muted by the host stops sending.
  let before = new Set(), wasOn = false;
  function onParty() {
    const s = social.state;
    if (!s.party) { present.clear(); before = new Set(); if (st.on) leave(); return; }
    const ids = new Set(others().map((m) => m.id));
    const back = s.link === 'on' && !wasOn;
    if (s.link === 'on') {
      const added = [...ids].filter((id) => !before.has(id));
      if (st.on && back) signal('*', { k: 'here' }); else if (st.on) for (const id of added) signal(id, { k: 'here' });
      if (!st.on && (back || (added.length && !before.size))) signalAsk();
      before = ids;
    }
    wasOn = s.link === 'on';
    for (const m of s.members) if (!m.me && m.status === 'offline' && present.has(m.id) && !peers.get(m.id)?.up) { present.delete(m.id); hangUp(m.id); }
    for (const id of [...present.keys()]) if (!ids.has(id)) { present.delete(id); hangUp(id); }
    if (st.on && s.party.settings.voice === false) { leave(); return; }
    paintMute(); paintGains();
    const n = `${byHost()}${[...present.keys()].join()}`;
    if (n !== lastNews) { lastNews = n; news(); }
  }
  // Not in the chat, but want to show who is: ask once. "who" is answered with "here".
  function signalAsk() { social.signal('*', { k: 'who', sid: '' }); }
  function onSignalAll(from, d) {
    if (d?.k === 'who') { if (st.on) signal(from, { k: 'here' }); return; }
    onSignal(from, d);
  }

  function readMeters() {
    const now = new Set([...peers].filter(([id, p]) => p.up && !silenced.has(id) && p.out && p.out.level() > 0.02).map(([id]) => id));
    if (now.size !== st.speaking.size || [...now].some((x) => !st.speaking.has(x))) { st.speaking = now; news(); }
  }

  // Live positions over the calls
  const link = {
    covers: (members) => { const o = members.filter((m) => !m.me && m.status !== 'offline'); return o.length > 0 && o.every((m) => peers.get(m.id)?.dc?.readyState === 'open'); },
    send(msg) { const s = JSON.stringify(msg); for (const p of peers.values()) if (p.dc?.readyState === 'open') { try { p.dc.send(s); } catch { /* closing */ } } },
  };

  social.onSignal(onSignalAll);
  social.onChange(onParty);
  return { state: st, join, leave, mute, silence, setVolume, toggle: () => (st.on ? leave() : join()), peers };
}
