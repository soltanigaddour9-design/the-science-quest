import { TEAM, CAT, TEAMS } from '../engine/engine.js';
import { icon, TEAM_ICON } from './icons.js';
import { qrcode } from '../lib/qrcode.mjs';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const LETTERS = 'ABCD';
export const SCHOOL = 'AL KIFAH INTERNATIONAL SCHOOLS';
export const DEPT = 'SCIENCE TEAM';
export const ORGANIZER = 'Dr. Mondher Tarchi';
export const CREDIT = 'Designed & Organized by Dr. Mondher Tarchi';

export const baseUrl = () => new URL('.', location.href).href;
export const urlFor = (page, params = {}) => {
  const u = new URL(page, baseUrl());
  Object.entries(params).forEach(([k, v]) => v != null && u.searchParams.set(k, v));
  const peer = new URLSearchParams(location.search).get('peer') || (() => { try { return sessionStorage.getItem('sq-peer'); } catch { return null; } })();
  if (peer) u.searchParams.set('peer', peer);
  return u.href;
};

export function teamBadge(id, { size = '', name = true } = {}) {
  const t = TEAM[id];
  if (!t) return '';
  return `<span class="tbadge ${size}" style="--tc:${t.color}"><span class="emb">${icon(TEAM_ICON[id] || 'atom')}</span>${name ? `<span>${esc(t.name)}</span>` : ''}</span>`;
}
export function catTag(id, short = true) {
  const c = CAT[id];
  if (!c) return '';
  return `<span class="cat" style="--cc:${c.color}">${icon(id)} ${esc(short ? c.short : c.name)}</span>`;
}

export function fmtClock(ms) {
  if (ms == null) return '--:--';
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function remaining(v, net) {
  if (!v || v.phaseEnd == null) return null;
  if (v.paused) return v.remaining;
  return Math.max(0, v.phaseEnd - net.serverNow());
}
export function questionRemaining(v, net) {
  if (!v || !v.cur || !v.cur.qEnd) return null;
  if (v.paused) return Math.max(0, Math.min(v.remaining ?? 0, v.cur.qEnd - (v.now || 0)));
  return Math.max(0, Math.min(v.phaseEnd - net.serverNow(), v.cur.qEnd - net.serverNow()));
}
export function progress(v, net) {
  if (!v || v.phaseDur == null) return 0;
  const r = remaining(v, net);
  return Math.min(1, Math.max(0, 1 - r / v.phaseDur));
}

export function qrSvg(text, { margin = 2, dark = '#091527', light = '#ffffff' } = {}) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), size = n + margin * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + margin},${r + margin}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}

export function toast(msg, kind = '') {
  let w = $('.toast-wrap');
  if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.append(w); }
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  w.append(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, 3600);
}

export function modal(html, { onMount } = {}) {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="glass">${html}</div>`;
  document.body.append(m);
  const close = () => m.remove();
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  onMount && onMount(m, close);
  return close;
}

export function confirmBox({ title, text, ok = 'Confirm', danger = false, typed }) {
  return new Promise((resolve) => {
    const close = modal(`<h2 style="margin:0 0 8px;font-stretch:80%">${esc(title)}</h2><p style="color:var(--slate);line-height:1.5">${esc(text)}</p>
      ${typed ? `<input class="field" placeholder="Type ${esc(typed)}" style="width:100%;margin:6px 0 4px" />` : ''}
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-gold'}" data-ok ${typed ? 'disabled' : ''}>${esc(ok)}</button></div>`, {
      onMount(m, c) {
        const okBtn = $('[data-ok]', m), inp = $('input', m);
        if (inp) inp.addEventListener('input', () => (okBtn.disabled = inp.value.trim().toUpperCase() !== typed.toUpperCase()));
        okBtn.addEventListener('click', () => { c(); resolve(true); });
        m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) resolve(false); });
      },
    });
  });
}

export async function shareLink(url, title = 'THE SCIENCE QUEST') {
  try { if (navigator.share) { await navigator.share({ title, url }); return true; } } catch {}
  try { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); return true; } catch {}
  prompt('Copy this link', url);
  return false;
}

let wake = null;
export async function keepAwake() {
  try {
    if ('wakeLock' in navigator) {
      wake = await navigator.wakeLock.request('screen');
      document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible') { try { wake = await navigator.wakeLock.request('screen'); } catch {} } }, { once: false });
    }
  } catch {}
}

export function morph(fn) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.visibilityState === 'visible') {
    try {
      const t = document.startViewTransition(fn);
      [t.ready, t.finished, t.updateCallbackDone].forEach((p) => p && p.catch(() => {}));
      return t;
    } catch { fn(); }
  } else fn();
}

export const PHASE_TEXT = {
  lobby: 'Waiting for teams', op_intro: 'Opening ceremony', op_teams: 'Team introductions', op_rules: 'Competition rules', op_ready: 'Readiness check', op_countdown: 'Opening countdown',
  round_intro: 'Round introduction', turn: 'Team announcement', spin_wait: 'Waiting for the wheel', spinning: 'Wheel spinning', category: 'Category revealed',
  box_pick: 'Choosing a box', box_open: 'Box opening', get_ready: 'Get ready', countdown: '3 · 2 · 1', question: 'Answering', grace: 'Locking answers',
  reveal: 'Answer reveal', leaderboard: 'Leaderboard', round_results: 'Round results', final_results: 'Final results', tb_intro: 'Sudden death', tb_result: 'Sudden death result',
  tb_manual: 'Teacher decision needed', qualify: 'Qualification', break: 'Break', versus: 'Final Battle', stage_intro: 'Stage introduction', aw_drumroll: 'Awards: drumroll',
  aw_winner: 'Champion revealed', aw_board: 'Awards ceremony', ended: 'Competition ended',
};
export const ROUND_NAME = { 1: 'Science Wheel', 2: 'Mystery Box', 3: 'Final Battle' };
export const STAGE_NAME = { A: 'Quick Fire', B: 'Visual Challenge', C: 'Ultimate Question' };

export function stageLabel(v) {
  if (!v) return '';
  if (v.phase === 'lobby') return 'LOBBY';
  if (v.phase.startsWith('op_')) return 'OPENING CEREMONY';
  if (['tb_intro', 'tb_result', 'tb_manual'].includes(v.phase) || (v.cur && v.cur.kind === 'tb')) return 'SUDDEN DEATH';
  if (v.phase === 'break') return 'BREAK';
  if (v.phase.startsWith('aw_') || v.phase === 'ended') return 'AWARDS CEREMONY';
  if (v.round === 3) return `ROUND 3 / 3 · FINAL BATTLE${v.stage ? ' · STAGE ' + v.stage : ''}`;
  if (v.round) return `ROUND ${v.round} / 3 · ${ROUND_NAME[v.round].toUpperCase()}`;
  return '';
}

export function themeFor(v) {
  if (!v) return 'gold';
  const p = v.phase;
  if (['tb_intro', 'tb_result', 'tb_manual'].includes(p) || (v.cur && v.cur.kind === 'tb')) return 'sudden';
  if (p === 'break') return 'break';
  if (p.startsWith('aw_') || p === 'ended') return 'awards';
  if (v.round === 1 && !['round_results', 'qualify'].includes(p)) return 'wheel';
  if (v.round === 2 && !['round_results', 'qualify'].includes(p)) return 'mystery';
  if (v.round === 3) return 'final';
  return 'gold';
}

export const TEAM_LIST = TEAMS;
export { icon };
