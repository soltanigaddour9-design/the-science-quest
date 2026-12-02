// Host application: decrypts the bank, runs the engine, saves progress and serves all devices.
import { Engine, TEAMS } from '../engine/engine.js';
import { decryptJSON } from '../engine/crypto.js';
import { HostNet, newRoom } from './peer.js';

const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
export const store = LS;

let bankCache = null;
export async function loadBank(pass) {
  if (bankCache && bankCache.pass === pass) return bankCache.questions;
  const res = await fetch(new URL('../../data/bank.enc.json', import.meta.url), { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not download the question bank.');
  const data = await decryptJSON(await res.json(), pass);
  bankCache = { pass, questions: data.questions };
  return data.questions;
}

export function savedGames() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sq:game:')) {
        try {
          const st = JSON.parse(localStorage.getItem(k));
          out.push({ room: st.room, phase: st.phase, round: st.round, mode: st.settings.mode, savedAt: st.savedAt, hostKind: LS.get('sq:hostkind:' + st.room) || 'board' });
        } catch {}
      }
    }
  } catch {}
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

export class HostApp {
  constructor({ engine, room, pass, kind }) {
    this.engine = engine; this.room = room; this.pass = pass; this.kind = kind;
    this.listeners = new Set();
    this.saveT = null; this.backupN = 0;
    engine.onChange = () => { this.saveSoon(); this.net && this.net.broadcastSoon(); };
    this.net = new HostNet({ room, engine, onStatus: (s) => this.listeners.forEach((f) => f(s)) });
  }

  static async create({ pass, settings, kind = 'board', room }) {
    const bank = await loadBank(pass);
    room = room || newRoom();
    const engine = new Engine({ bank, room, settings });
    engine.makeCredentials();
    LS.set('sq:pass', pass);
    LS.set('sq:hostkind:' + room, kind);
    const app = new HostApp({ engine, room, pass, kind });
    app.save();
    return app;
  }

  static async resume(room) {
    const json = LS.get('sq:game:' + room);
    if (!json) throw new Error('No saved competition ' + room);
    const pass = LS.get('sq:pass');
    if (!pass) throw new Error('Passphrase missing on this device.');
    const bank = await loadBank(pass);
    const engine = Engine.restore(json, { bank });
    return new HostApp({ engine, room, pass, kind: LS.get('sq:hostkind:' + room) || 'board' });
  }

  start() {
    this.net.start();
    this.engine.start();
    this.backupT = setInterval(() => this.backup(), 30000);
    window.addEventListener('pagehide', () => this.save());
    window.SQ_HOST = this;
  }

  onStatus(f) { this.listeners.add(f); f(this.net.status); return () => this.listeners.delete(f); }

  saveSoon() { if (this.saveT) return; this.saveT = setTimeout(() => { this.saveT = null; this.save(); }, 300); }
  save() { LS.set('sq:game:' + this.room, this.engine.serialize()); LS.set('sq:last', this.room); }
  backup() { this.backupN = (this.backupN + 1) % 5; LS.set(`sq:backup:${this.room}:${this.backupN}`, this.engine.serialize()); }

  downloadBackup() {
    const blob = new Blob([this.engine.serialize()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `science-quest-backup-${this.room}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    a.click();
  }

  credentials() { return { room: this.room, pin: this.engine.s.auth.pin, codes: this.engine.s.auth.codes }; }

  discard() { this.net.stop(); this.engine.stop(); LS.del('sq:game:' + this.room); }
}

export function teamName(id) { const t = TEAMS.find((x) => x.id === id); return t ? t.name : id; }
