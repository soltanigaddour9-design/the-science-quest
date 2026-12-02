// Real-time transport over WebRTC data channels (PeerJS).
// The host page (smartboard or demo phone) runs the engine; every other device is a client.
/* global Peer */

export const hostPeerId = (room) => `sq-akis-${String(room).toLowerCase()}`;
export const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ROOM_CHARS[b % ROOM_CHARS.length]).join('');

export function peerOptions() {
  let p = new URLSearchParams(location.search).get('peer');
  try { if (p) sessionStorage.setItem('sq-peer', p); else p = sessionStorage.getItem('sq-peer'); } catch {}
  if (p) {
    const [host, port] = p.split(':');
    return { host, port: +port || 9000, path: '/', secure: false, debug: 1 };
  }
  return { debug: 1 };
}

export function deviceId() {
  try {
    let d = localStorage.getItem('sq-device');
    if (!d) { d = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('sq-device', d); }
    return d;
  } catch { return 'dev-' + Math.random().toString(36).slice(2); }
}

const stripNow = (v) => { const { now, remaining, ...rest } = v; return JSON.stringify(rest) + (v.paused ? '|' + remaining : ''); };

// ------------------------------------------------------------------ host
export class HostNet {
  constructor({ room, engine, onStatus = () => {} }) {
    this.room = room; this.engine = engine; this.onStatus = onStatus;
    this.conns = new Map(); this.locals = new Set(); this.acks = new Map(); this.blocked = new Map();
    this.peer = null; this.status = 'starting'; this.pending = false; this.destroyed = false;
  }

  start() {
    this.destroyed = false;
    this.openPeer();
    this.hb = setInterval(() => this.heartbeat(), 1000);
  }

  openPeer() {
    if (typeof Peer === 'undefined') { this.setStatus('offline-lib'); return; }
    try { this.peer && this.peer.destroy(); } catch {}
    const peer = new Peer(hostPeerId(this.room), peerOptions());
    this.peer = peer;
    peer.on('open', () => this.setStatus('online'));
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => { this.setStatus('reconnecting'); setTimeout(() => { if (!this.destroyed && peer === this.peer && !peer.destroyed) peer.reconnect(); }, 1500); });
    peer.on('error', (err) => {
      const t = err && err.type;
      if (t === 'unavailable-id') { this.setStatus('id-busy'); setTimeout(() => !this.destroyed && this.openPeer(), 3000); }
      else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(t)) { this.setStatus('reconnecting'); setTimeout(() => !this.destroyed && this.openPeer(), 4000); }
    });
  }

  setStatus(s) { this.status = s; this.onStatus(s); }

  accept(conn) {
    const c = { conn, role: null, team: null, device: null, fails: 0, lastSeen: Date.now(), last: '', lastSent: 0 };
    this.conns.set(conn, c);
    conn.on('data', (m) => { c.lastSeen = Date.now(); this.onMsg(c, m); });
    conn.on('close', () => this.drop(c));
    conn.on('error', () => this.drop(c));
  }

  drop(c) {
    if (!this.conns.has(c.conn)) return;
    this.conns.delete(c.conn);
    if (c.role === 'team' && ![...this.conns.values()].some((x) => x.role === 'team' && x.team === c.team)) {
      this.engine.setPresence(c.team, { connected: false, lostAt: Date.now() });
      this.broadcastSoon();
    }
  }

  send(c, msg) { try { c.conn.open && c.conn.send(msg); } catch {} }

  onMsg(c, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') return this.send(c, { t: 'pong', id: m.id, now: Date.now() });
    if (m.t === 'hello') return this.hello(c, m);
    if (m.t === 'act') {
      if (!c.role || c.role === 'display') return this.send(c, { t: 'ack', id: m.id, res: { ok: false, error: 'Not signed in.' } });
      const key = c.device + ':' + m.id;
      let res = this.acks.get(key);
      if (!res) {
        res = this.engine.dispatch(c.role === 'teacher' ? { role: 'teacher' } : { role: 'team', team: c.team }, m.a || {});
        this.acks.set(key, res);
        if (this.acks.size > 600) this.acks.delete(this.acks.keys().next().value);
      }
      this.send(c, { t: 'ack', id: m.id, res });
      this.broadcastSoon();
    }
  }

  hello(c, m) {
    const peerKey = c.conn.peer;
    const until = this.blocked.get(peerKey);
    if (until && until > Date.now()) { this.send(c, { t: 'denied', reason: 'Too many wrong codes. Wait one minute.' }); return setTimeout(() => c.conn.close(), 300); }
    const auth = this.engine.s.auth;
    const deny = (reason) => {
      c.fails++;
      if (c.fails >= 5) { this.blocked.set(peerKey, Date.now() + 60000); setTimeout(() => c.conn.close(), 300); }
      this.send(c, { t: 'denied', reason });
    };
    c.device = String(m.device || peerKey).slice(0, 64);
    if (m.role === 'display') { c.role = 'display'; }
    else if (m.role === 'teacher') {
      if (String(m.pin) !== String(auth.pin)) return deny('Wrong teacher PIN.');
      c.role = 'teacher';
    } else if (m.role === 'team') {
      const team = String(m.team || '');
      if (!auth.codes[team] || String(m.code) !== auth.codes[team]) return deny('Wrong team code.');
      if (this.engine.isBot(team)) return deny('This team is simulated in demo mode.');
      for (const other of this.conns.values()) if (other !== c && other.role === 'team' && other.team === team) {
        this.send(other, { t: 'kicked', reason: 'Your team signed in on another phone.' });
        setTimeout(() => { try { other.conn.close(); } catch {} }, 300);
        this.conns.delete(other.conn);
      }
      c.role = 'team'; c.team = team;
      this.engine.setPresence(team, { connected: true, since: Date.now(), device: c.device });
    } else return deny('Unknown role.');
    this.send(c, { t: 'welcome', role: c.role, team: c.team, room: this.room });
    this.pushView(c, true);
    this.broadcastSoon();
  }

  viewFor(c) { return this.engine.view(c.role === 'display' ? 'board' : c.role, c.team); }

  pushView(c, force) {
    if (!c.role) return;
    const v = this.viewFor(c);
    const key = stripNow(v);
    if (!force && key === c.last && Date.now() - c.lastSent < 4000) return;
    c.last = key; c.lastSent = Date.now();
    this.send(c, { t: 'view', v });
  }

  broadcastSoon() {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; this.broadcast(); }, 25);
  }

  broadcast() {
    for (const c of this.conns.values()) this.pushView(c);
    for (const l of this.locals) l.cb(this.engine.view(l.role, l.team));
  }

  heartbeat() {
    const now = Date.now();
    let changed = false;
    for (const c of this.conns.values()) {
      if (c.role === 'team' && now - c.lastSeen > 7000) {
        const p = this.engine.presence[c.team];
        if (p && p.connected) { this.engine.setPresence(c.team, { connected: false, lostAt: now }); changed = true; }
      } else if (c.role === 'team' && now - c.lastSeen < 3000) {
        const p = this.engine.presence[c.team];
        if (p && !p.connected) { this.engine.setPresence(c.team, { connected: true }); changed = true; }
      }
      if (now - c.lastSeen > 30000) { try { c.conn.close(); } catch {} this.drop(c); }
    }
    for (const c of this.conns.values()) this.pushView(c, false);
    if (changed) this.broadcast();
  }

  subscribe(role, team, cb) {
    const l = { role, team, cb };
    this.locals.add(l);
    cb(this.engine.view(role, team));
    return () => this.locals.delete(l);
  }

  counts() {
    const out = { display: 0, teacher: 0, team: 0 };
    for (const c of this.conns.values()) if (c.role) out[c.role]++;
    return out;
  }

  stop() { this.destroyed = true; clearInterval(this.hb); try { this.peer && this.peer.destroy(); } catch {} }
}

// ------------------------------------------------------------------ client
export class ClientNet {
  constructor({ room, hello, onView = () => {}, onStatus = () => {}, onDenied = () => {}, onKicked = () => {}, onWelcome = () => {} }) {
    Object.assign(this, { room, hello, onView, onStatus, onDenied, onKicked, onWelcome });
    this.pending = new Map(); this.offsets = []; this.offset = 0; this.status = 'idle'; this.stopped = false; this.backoff = 1000;
  }

  connect() {
    this.stopped = false;
    this.setStatus('connecting');
    if (typeof Peer === 'undefined') { this.setStatus('offline-lib'); return; }
    try { this.peer && this.peer.destroy(); } catch {}
    const peer = new Peer(undefined, peerOptions());
    this.peer = peer;
    peer.on('open', () => this.openConn());
    peer.on('disconnected', () => { if (!this.stopped && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch {} }, 1500); });
    peer.on('error', (err) => {
      if (this.stopped) return;
      const t = err && err.type;
      this.setStatus(t === 'peer-unavailable' ? 'host-offline' : 'reconnecting');
      if (t === 'peer-unavailable') this.retry(); else if (['network', 'server-error', 'socket-error', 'socket-closed', 'webrtc'].includes(t)) this.retry(true);
    });
    clearInterval(this.pinger);
    this.pinger = setInterval(() => this.ping(), 2000);
    clearInterval(this.watch);
    this.watch = setInterval(() => { if (this.status === 'connected' && Date.now() - this.lastMsg > 9000) { this.setStatus('reconnecting'); this.retry(); } }, 3000);
  }

  retry(full) {
    clearTimeout(this.retryT);
    this.retryT = setTimeout(() => {
      if (this.stopped) return;
      if (full || !this.peer || this.peer.destroyed || this.peer.disconnected) this.connect(); else this.openConn();
    }, this.backoff);
    this.backoff = Math.min(5000, this.backoff * 1.5);
  }

  openConn() {
    if (this.stopped) return;
    try { this.conn && this.conn.close(); } catch {}
    const conn = this.peer.connect(hostPeerId(this.room), { reliable: true, serialization: 'binary' }); // binary mode chunks large messages
    this.conn = conn;
    const timeout = setTimeout(() => { if (this.conn === conn && !conn.open) { this.setStatus('host-offline'); this.retry(); } }, 8000);
    conn.on('open', () => { clearTimeout(timeout); this.lastMsg = Date.now(); conn.send({ t: 'hello', ...this.hello }); this.ping(); });
    conn.on('data', (m) => this.onMsg(m));
    conn.on('close', () => { if (this.conn === conn && !this.stopped) { this.setStatus('reconnecting'); this.retry(); } });
    conn.on('error', () => { if (this.conn === conn && !this.stopped) { this.setStatus('reconnecting'); this.retry(); } });
  }

  setStatus(s) { if (this.status !== s) { this.status = s; this.onStatus(s); } }

  onMsg(m) {
    this.lastMsg = Date.now();
    if (!m) return;
    if (m.t === 'welcome') { this.backoff = 1000; this.setStatus('connected'); this.onWelcome(m); this.flush(); }
    else if (m.t === 'view') { this.lastView = m.v; this.onView(m.v); }
    else if (m.t === 'pong') {
      const sent = this.pings && this.pings[m.id];
      if (sent) {
        const now = Date.now(), rtt = now - sent;
        this.offsets.push({ rtt, off: m.now + rtt / 2 - now });
        if (this.offsets.length > 8) this.offsets.shift();
        const best = this.offsets.slice().sort((a, b) => a.rtt - b.rtt).slice(0, 3);
        this.offset = best.reduce((a, b) => a + b.off, 0) / best.length;
        this.rtt = rtt;
      }
    } else if (m.t === 'ack') {
      const p = this.pending.get(m.id);
      if (p) { this.pending.delete(m.id); clearInterval(p.timer); p.resolve(m.res); }
    } else if (m.t === 'denied') { this.onDenied(m.reason); }
    else if (m.t === 'kicked') { this.stop(); this.onKicked(m.reason); }
  }

  ping() {
    if (!this.conn || !this.conn.open) return;
    this.pings = this.pings || {};
    const id = Math.random().toString(36).slice(2, 8);
    this.pings[id] = Date.now();
    const keys = Object.keys(this.pings); if (keys.length > 20) delete this.pings[keys[0]];
    try { this.conn.send({ t: 'ping', id }); } catch {}
  }

  serverNow() { return Date.now() + this.offset; }

  act(a) {
    const id = Math.random().toString(36).slice(2, 10);
    return new Promise((resolve) => {
      const p = { a, resolve, tries: 0 };
      const trySend = () => {
        p.tries++;
        if (p.tries > 12) { clearInterval(p.timer); this.pending.delete(id); resolve({ ok: false, error: 'No connection. Your answer was not received.', network: true }); return; }
        if (this.conn && this.conn.open && this.status === 'connected') { try { this.conn.send({ t: 'act', id, a }); } catch {} }
      };
      p.timer = setInterval(trySend, 1500);
      this.pending.set(id, p);
      trySend();
    });
  }

  flush() { for (const [id, p] of this.pending) { try { this.conn.send({ t: 'act', id, a: p.a }); } catch {} } }

  stop() { this.stopped = true; clearInterval(this.pinger); clearInterval(this.watch); clearTimeout(this.retryT); try { this.peer && this.peer.destroy(); } catch {} this.setStatus('stopped'); }
}

// ------------------------------------------------------------------ same-page client (host device UI)
export class LocalClient {
  constructor({ app, role, team, onView = () => {}, onStatus = () => {} }) {
    this.app = app; this.role = role; this.team = team; this.onView = onView; this.onStatus = onStatus; this.offset = 0; this.status = 'connected';
  }
  connect() { this.unsub = this.app.net.subscribe(this.role, this.team, (v) => { this.lastView = v; this.onView(v); }); this.onStatus('connected'); }
  serverNow() { return Date.now(); }
  act(a) { const res = this.app.engine.dispatch(this.role === 'teacher' ? { role: 'teacher' } : { role: 'team', team: this.team }, a); this.app.net.broadcastSoon(); return Promise.resolve(res); }
  stop() { this.unsub && this.unsub(); }
}
