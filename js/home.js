import { TEAMS } from './engine/engine.js';
import { $, $$, esc, icon, LETTERS } from './ui/common.js';
import { TEAM_ICON } from './ui/icons.js';
import { startCosmos, confetti } from './ui/fx.js';
import { sfx, unlock } from './ui/audio.js';
import { PRACTICE } from './audience.js';

startCosmos($('canvas.cosmos'), { density: innerWidth < 700 ? 0.5 : 1 });
document.addEventListener('pointerdown', () => unlock(), { capture: true, once: true });

// nav state + cursor glow
const nav = $('#nav');
addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 40), { passive: true });
const glow = $('#glow');
addEventListener('pointermove', (e) => { glow.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }, { passive: true });

// title decode effect
const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&@$∆Σπλμ';
function scramble(el) {
  const text = el.dataset.text;
  let frame = 0;
  const total = 38;
  const tick = () => {
    el.innerHTML = [...text].map((c, i) => {
      if (c === ' ') return '<span>&nbsp;</span>';
      const reveal = frame > (i / text.length) * total * 0.7 + 6;
      return `<span style="color:${reveal ? 'inherit' : 'var(--aqua)'}">${reveal ? c : CH[Math.floor(Math.random() * CH.length)]}</span>`;
    }).join('');
    if (frame++ < total) requestAnimationFrame(() => setTimeout(tick, 28));
  };
  tick();
}
$$('.scramble').forEach((el) => scramble(el));

// tagline morph cycle
const tags = [['Knowledge.', 'Discovery.', 'Victory.'], ['Seven', 'teams.', 'One', 'trophy.'], ['Think', 'fast.', 'Lock', 'smart.'], ['Science', 'is', 'the', 'quest.']];
let ti = 0;
function tagline() {
  const words = tags[ti++ % tags.length];
  $('#tagline').innerHTML = words.map((w, i) => `<span class="w ${i === words.length - 1 ? 'gold' : ''}" style="animation-delay:${i * 0.12}s">${esc(w)}</span>`).join('');
}
tagline(); setInterval(tagline, 3600);

// count up stats
function countUp(el) {
  const to = +el.dataset.count, t0 = performance.now();
  const f = (now) => { const p = Math.min(1, (now - t0) / 1600); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
setTimeout(() => $$('[data-count]').forEach(countUp), 500);

// magnetic buttons
$$('.magnetic').forEach((b) => {
  b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`; });
  b.addEventListener('pointerleave', () => (b.style.transform = ''));
});

// marquees
const formulas = [['E = mc²', 'PHYSICS'], ['C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O', 'BIOLOGY'], ['F = ma', 'MOTION'], ['pH = −log[H⁺]', 'CHEMISTRY'], ['V = IR', 'ELECTRICITY'], ['v = fλ', 'WAVES'], ['A–T · G–C', 'DNA'], ['PV = nRT', 'GASES'], ['Q = mcΔT', 'HEAT'], ['N₂ + 3H₂ ⇌ 2NH₃', 'EQUILIBRIUM'], ['v = H₀d', 'COSMOS'], ['p² + 2pq + q² = 1', 'GENETICS']];
const mq = (arr) => { const s = arr.map(([f, t]) => `<span>${esc(f)} <b>${t}</b> ✦</span>`).join(''); return s + s; };
$('#mq1').innerHTML = mq(formulas);
$('#mq2').innerHTML = mq(['THE SCIENCE QUEST', 'AL KIFAH INTERNATIONAL SCHOOLS', 'SCIENCE TEAM', 'GRADES 9–12', 'KNOWLEDGE · DISCOVERY · VICTORY'].map((x) => [x, '']));

// journey
const STAGES = [
  ['Opening Ceremony', 'Cinematic atmosphere, golden particles, planets, DNA and molecules. Teams introduced, rules explained, readiness check.', 'sparkle', '#f3c873', '10 min'],
  ['Science Wheel', 'An illuminated rotating wheel, six scientific categories and electric-blue lighting.', 'wheel', '#38bdf8', '60 min'],
  ['Mystery Box', 'Twenty-four numbered futuristic vaults with purple lighting and golden locks.', 'cube', '#a78bfa', '60 min'],
  ['Break', 'A relaxed cosmic break with a giant countdown and audience challenges.', 'timer', '#2dd4bf', '10 min'],
  ['Final Battle', 'A blue-versus-red arena with a golden VS emblem. Same question, same time.', 'swords', '#facc15', '40 min'],
  ['Sudden Death', 'Equal scores at the line? A crimson arena decides it. Speed never counts.', 'bolt', '#f43f5e', 'if needed'],
  ['Awards Ceremony', 'Golden trophy, spotlights, podium and confetti. Certificates for every team.', 'trophy', '#f3c873', '10 min'],
];
$('#journeyList').innerHTML = STAGES.map(([h, p, ic, c, t], i) => `<div class="jstep reveal" style="--c:${c};--d:${i * 0.06}s"><span class="no">${String(i + 1).padStart(2, '0')}</span><div><h3>${h}</h3><p>${p}</p><div class="time">${t}</div></div>${icon(ic)}</div>`).join('');

// mystery vault animation
const vaults = $('#vaults');
vaults.innerHTML = Array.from({ length: 24 }, (_, i) => `<i>${String(i + 1).padStart(2, '0')}</i>`).join('');
setInterval(() => { const all = $$('i', vaults); all.forEach((x) => x.classList.remove('open')); all[Math.floor(Math.random() * 24)].classList.add('open'); }, 1400);

// teams with 3D tilt
$('#teamGrid').innerHTML = TEAMS.map((t, i) => `<div class="tcard reveal" style="--tc:${t.color};--d:${i * 0.06}s"><div class="glare"></div><div class="emb">${icon(TEAM_ICON[t.id])}</div><b>${t.name}</b><small>TEAM ${String(i + 1).padStart(2, '0')}</small></div>`).join('');
$$('.tcard').forEach((c) => {
  c.addEventListener('pointermove', (e) => {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.transform = `rotateY(${(x - 0.5) * 22}deg) rotateX(${(0.5 - y) * 22}deg) translateZ(10px)`;
    c.style.setProperty('--gx', x * 100 + '%'); c.style.setProperty('--gy', y * 100 + '%');
  });
  c.addEventListener('pointerleave', () => (c.style.transform = ''));
});

// DNA
$('#dna').innerHTML = Array.from({ length: 16 }, (_, k) => `<i style="--k:${k}"></i>`).join('');

// reveal on scroll
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
$$('.reveal').forEach((el) => io.observe(el));

// join form
$('#joinForm').addEventListener('submit', (e) => { e.preventDefault(); const r = $('#joinRoom').value.trim().toUpperCase(); if (r.length === 5) location.href = 'play.html?room=' + r; else $('#joinRoom').focus(); });

// ------------------------------------------------------------------ Warm-up Lab game
const RANKS = [[0, 'Rookie'], [400, 'Lab Assistant'], [900, 'Researcher'], [1500, 'Scientist'], [2200, 'Professor'], [3000, 'Nobel Laureate']];
const G = { order: [], i: 0, xp: 0, streak: 0, best: +(localStorage.getItem('sq:best') || 0), correct: 0, t: null, left: 20, locked: false };
function rankOf(xp) { return RANKS.filter((r) => xp >= r[0]).pop()[1]; }
function nextRank(xp) { return RANKS.find((r) => r[0] > xp); }
function newGame() {
  G.order = PRACTICE.map((_, i) => i).sort(() => Math.random() - 0.5);
  G.i = 0; G.xp = 0; G.streak = 0; G.correct = 0;
  side(); showQ();
}
function side() {
  const nr = nextRank(G.xp), prevT = RANKS.filter((r) => G.xp >= r[0]).pop()[0];
  const pct = nr ? ((G.xp - prevT) / (nr[0] - prevT)) * 100 : 100;
  $('#gside').innerHTML = `<div class="rankbadge">${icon('star')} ${rankOf(G.xp).toUpperCase()}</div>
    <div class="bigstat"><span class="lbl" style="color:var(--slate);font-weight:700;letter-spacing:.2em;font-size:12px">XP</span><b>${G.xp}</b></div>
    <div class="xp"><div class="bar"><i style="width:${pct}%"></i></div><small style="color:var(--slate)">${nr ? `${nr[0] - G.xp} XP to ${nr[1]}` : 'Maximum rank!'}</small></div>
    <div class="streak ${G.streak >= 3 ? 'hot' : ''}">${icon('flame')} Streak ×${G.streak}</div>
    <div style="display:flex;justify-content:space-between;color:var(--slate);font-size:14px"><span>Question ${Math.min(G.i + 1, PRACTICE.length)} / ${PRACTICE.length}</span><span>Best: <b style="color:var(--brass)">${G.best}</b> XP</span></div>
    <p style="margin:0;color:var(--slate);font-size:13px;line-height:1.5">+100 XP per correct answer, +10 for every second left, and a streak bonus. Practice only: the real competition uses a different, secret question bank.</p>`;
}
function showQ() {
  clearInterval(G.t);
  if (G.i >= G.order.length) return finish();
  const q = PRACTICE[G.order[G.i]];
  G.left = 20; G.locked = false;
  $('#gcard').innerHTML = `<div class="ghead"><div class="gring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" stroke="rgba(182,198,214,.15)"/><circle id="gfg" cx="40" cy="40" r="34" stroke="var(--brass)" stroke-linecap="round" stroke-dasharray="213.6" stroke-dashoffset="0"/></svg><span class="t" id="gt">20</span></div><div><div class="eyebrow" style="font-size:11px">Warm-up · ${G.i + 1} of ${PRACTICE.length}</div></div></div>
    <p class="gq">${esc(q.q)}</p><div class="gopts">${q.o.map((o, k) => `<button class="gopt" data-k="${k}"><span class="L">${LETTERS[k]}</span>${esc(o)}</button>`).join('')}</div><div id="gwhy"></div>`;
  $$('.gopt').forEach((b) => b.addEventListener('click', () => answer(+b.dataset.k, b)));
  G.t = setInterval(() => {
    G.left -= 0.1;
    const fg = $('#gfg'); if (fg) fg.setAttribute('stroke-dashoffset', 213.6 * (1 - G.left / 20));
    const tt = $('#gt'); if (tt) tt.textContent = Math.max(0, Math.ceil(G.left));
    if (G.left <= 0) answer(-1);
  }, 100);
}
function answer(k, btn) {
  if (G.locked) return;
  G.locked = true; clearInterval(G.t);
  const q = PRACTICE[G.order[G.i]], ok = k === q.a;
  $$('.gopt').forEach((b) => { b.disabled = true; if (+b.dataset.k === q.a) b.classList.add('ok'); else if (+b.dataset.k === k) b.classList.add('no'); });
  if (ok) {
    G.streak++; G.correct++;
    const gain = 100 + Math.ceil(G.left) * 10 + (G.streak >= 2 ? G.streak * 25 : 0);
    G.xp += gain; sfx.correct();
    if (btn) { const r = btn.getBoundingClientRect(); const pop = document.createElement('div'); pop.className = 'combo-pop'; pop.style.left = r.left + r.width / 2 - 40 + 'px'; pop.style.top = r.top + 'px'; pop.textContent = `+${gain}${G.streak >= 2 ? ' 🔥' : ''}`; document.body.append(pop); setTimeout(() => pop.remove(), 1300); }
    if (G.streak >= 3) confetti($('canvas.confetti'), { count: 70, duration: 2200, origin: { x: 0.5, y: 1 } });
  } else { G.streak = 0; sfx.wrong(); }
  $('#gwhy').innerHTML = `<div class="gwhy"><b style="color:${ok ? 'var(--mint)' : 'var(--coral)'}">${ok ? 'Correct!' : k < 0 ? 'Time’s up.' : 'Not quite.'}</b> ${esc(q.why)}</div><div style="margin-top:12px"><button class="btn btn-gold" id="gnext">${G.i + 1 < PRACTICE.length ? 'Next challenge →' : 'See results'}</button></div>`;
  $('#gnext').onclick = () => { G.i++; side(); showQ(); };
  side();
}
function finish() {
  const nb = G.xp > G.best;
  if (nb) { G.best = G.xp; try { localStorage.setItem('sq:best', G.xp); } catch {} confetti($('canvas.confetti'), { count: 220 }); sfx.fanfare(); }
  $('#gcard').innerHTML = `<div style="display:grid;gap:16px;justify-items:center;text-align:center;align-content:center;min-height:400px"><div class="eyebrow">Warm-up complete</div><div style="font-family:var(--f-num);font-size:76px;font-weight:900" class="gold">${G.xp} XP</div>
    <div class="rankbadge" style="font-size:20px">${icon('trophy')} ${rankOf(G.xp).toUpperCase()}</div><p style="color:var(--slate);margin:0">${G.correct} of ${PRACTICE.length} correct${nb ? ' · NEW PERSONAL BEST!' : ''}</p><button class="btn btn-gold" id="again">Play again</button></div>`;
  $('#again').onclick = newGame;
  side();
}
$('#gcard').innerHTML = `<div style="display:grid;gap:18px;justify-items:center;text-align:center;align-content:center;min-height:400px"><div style="font-size:70px;color:var(--brass)">${icon('flame')}</div><h3 style="margin:0;font-size:clamp(30px,4vw,46px);font-stretch:78%">Ready to warm up?</h3><p style="color:var(--slate);margin:0;max-width:440px">12 quick-fire practice questions, 20 seconds each. How high can your streak go?</p><button class="btn btn-gold" id="gstart" style="font-size:18px">Start the Warm-up →</button></div>`;
$('#gstart').onclick = () => { unlock(); newGame(); };
side();
