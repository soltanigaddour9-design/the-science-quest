import { readFileSync, existsSync } from 'node:fs';
import { decryptJSON } from '../js/engine/crypto.js';
import { Engine, TEAMS } from '../js/engine/engine.js';

export async function loadBank() {
  const plain = new URL('../bank/questions.json', import.meta.url);
  if (existsSync(plain)) return JSON.parse(readFileSync(plain, 'utf8')).questions;
  if (!process.env.SQ_PASS) throw new Error('Set SQ_PASS (teacher passphrase) to decrypt data/bank.enc.json for tests.');
  const enc = JSON.parse(readFileSync(new URL('../data/bank.enc.json', import.meta.url), 'utf8'));
  return (await decryptJSON(enc, process.env.SQ_PASS)).questions;
}

export function fakeClock(start = 1_800_000_000_000) {
  let t = start, id = 0;
  const timers = new Map();
  return {
    now: () => t,
    setTimeout(f, ms) { const h = ++id; timers.set(h, { at: t + Math.max(0, ms), f }); return h; },
    clearTimeout(h) { timers.delete(h); },
    advance(ms) {
      const end = t + ms;
      for (let guard = 0; guard < 100000; guard++) {
        let best = null;
        for (const [h, x] of timers) if (x.at <= end && (!best || x.at < timers.get(best).at)) best = h;
        if (!best) break;
        const x = timers.get(best);
        timers.delete(best);
        t = Math.max(t, x.at);
        x.f();
      }
      t = end;
    },
    set(v) { t = v; },
  };
}

export const ALL = TEAMS.map((t) => t.id);
export const T = { role: 'teacher' };
export const team = (id) => ({ role: 'team', team: id });

export function makeEngine(bank, { bots = ALL, timing = 'demo', scale = 'full', seed = 7, doublePoints = true, autoSpinBots = true } = {}) {
  const clock = fakeClock();
  const e = new Engine({ bank, clock, room: 'TEST', seed, settings: { mode: 'demo', timing, scale, bots, doublePoints, autoSpinBots } });
  e.makeCredentials();
  e.start();
  return { e, clock };
}

// Run the clock until a predicate is true (or fail after maxMs)
export function runUntil(e, clock, pred, maxMs = 6 * 3600 * 1000, step = 250) {
  let spent = 0;
  while (!pred(e.s)) {
    clock.advance(step); spent += step;
    if (spent > maxMs) throw new Error('runUntil timeout at phase ' + e.s.phase);
  }
  return spent;
}

// Answer the current question for a team, correctly or not
export function answerFor(q, correct) {
  if (correct) return q.answer;
  switch (q.type) {
    case 'mcq': case 'blank': return (q.answer + 1) % q.options.length;
    case 'numeric': return String(q.answer + 1000);
    case 'tf': return { tf: !q.answer.tf, j: q.answer.j };
    case 'match': { const a = q.answer.slice(); [a[0], a[1]] = [a[1], a[0]]; return a; }
  }
}
