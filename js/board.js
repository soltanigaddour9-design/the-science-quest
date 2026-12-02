// Smartboard: host the competition (or display one hosted elsewhere) with cinematic scenes.
import { TEAMS, TEAM, CATS, CAT, SCALES, publicQuestion, answerText } from './engine/engine.js';
import { HostApp, savedGames, store, loadBank } from './net/hostapp.js';
import { ClientNet, LocalClient, deviceId } from './net/peer.js';
import { $, $$, esc, teamBadge, catTag, fmtClock, remaining, progress, qrSvg, toast, modal, morph, stageLabel, themeFor, urlFor, icon, LETTERS, ROUND_NAME, STAGE_NAME } from './ui/common.js';
import { TEAM_ICON, iconPaths } from './ui/icons.js';
import { sfx, music, unlock, setEnabled, stopAllLoops, stopLoop, isUnlocked } from './ui/audio.js';
import { startCosmos, confetti } from './ui/fx.js';
import { AUDIENCE } from './audience.js';

const params = new URLSearchParams(location.search);
const EMBED = params.has('embed');
let net = null, app = null, v = null, prev = null, sceneKey = null, sceneEl = null, cosmos = null, netStatus = '';
const S = {}; // per-scene scratch state
let lastRank = {};

if (EMBED) document.body.classList.add('embed');
function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('#stage').style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();
cosmos = startCosmos($('canvas.cosmos'), { density: EMBED ? 0.4 : 1 });

window.SQ_BOARD = { unlock: () => { unlock(); hideTap(); } };
document.addEventListener('pointerdown', () => { unlock(); hideTap(); }, { capture: true });

// ------------------------------------------------------------------ boot
boot();
async function boot() {
  if (EMBED) {
    const host = window.parent && window.parent.SQ_HOST;
    if (!host) { $('#scene').innerHTML = '<div class="scene" style="display:grid;place-items:center"><h1 class="h-m">Waiting for host…</h1></div>'; return setTimeout(boot, 800); }
    app = host;
    return live(new LocalClient({ app, role: 'board', onView }), true);
  }
  if (params.has('preview')) return previewMode();
  if (params.get('room')) return display(params.get('room').toUpperCase());
  if (params.get('host')) {
    try {
      app = await HostApp.resume(params.get('host').toUpperCase());
      app.start();
      app.onStatus((s) => { netStatus = s; chromeStatus(); });
      guardUnload();
      return live(new LocalClient({ app, role: 'board', onView }), true);
    } catch (e) { toast(e.message, 'err'); }
  }
  setupScreen();
}

function guardUnload() { addEventListener('beforeunload', (e) => { if (v && !['lobby', 'ended'].includes(v.phase)) { e.preventDefault(); e.returnValue = ''; } }); }

function display(room) {
  showTap();
  const c = new ClientNet({ room, hello: { role: 'display', device: deviceId() }, onView, onStatus: (s) => { netStatus = s; chromeStatus(); } });
  live(c, false);
}

function live(client, host) {
  net = client;
  net.connect();
  loop();
  if (host) $('#roomChip').classList.remove('hidden');
}

// ------------------------------------------------------------------ setup (host creation)
function setupScreen() {
  const saved = savedGames().filter((g) => g.hostKind === 'board' && g.phase !== 'ended').slice(0, 3);
  const opts = { mode: 'full', dp: true, scale: 'full', human: '10A' };
  $('#stageLabel').textContent = 'HOST SETUP';
  $('#scene').innerHTML = `<div class="scene setup">
    <div class="rise">
      <div class="eyebrow">Smartboard <span class="sep">/</span> Host</div>
      <h1 class="h-l" style="margin:16px 0 22px">This screen runs<br><span class="gold">the competition</span></h1>
      <p class="lede" style="max-width:820px;line-height:1.45">The smartboard is the game server: it keeps every timer, answer and score. Team phones and the teacher phone connect to it with a QR code.</p>
      ${saved.length ? `<div style="margin-top:30px;display:grid;gap:12px"><div class="eyebrow" style="font-size:18px">Resume after an interruption</div>${saved.map((g) => `<button class="btn btn-aqua" style="justify-content:flex-start;font-size:24px" data-resume="${g.room}">${icon('refresh')} Resume ${g.room} · ${g.round ? 'Round ' + g.round : 'Lobby'} · ${new Date(g.savedAt).toLocaleTimeString()}</button>`).join('')}</div>` : ''}
      <div style="margin-top:30px;display:flex;gap:14px;align-items:center"><input class="field" id="dispRoom" placeholder="Room code" style="max-width:260px;text-transform:uppercase" maxlength="5" /><button class="btn" id="dispBtn" style="font-size:22px">${icon('monitor')} Show a competition hosted on another device</button></div>
    </div>
    <div class="glass hud card rise d2">
      <label for="pass">Teacher passphrase</label>
      <input class="field" id="pass" type="password" autocomplete="off" placeholder="Unlocks the encrypted question bank" value="${esc(store.get('sq:pass') || '')}" />
      <label>Mode</label>
      <div class="seg" data-k="mode"><button data-v="full" class="on">Competition<small>Full timers · 7 team phones</small></button><button data-v="demo">Demo<small>Short timers · simulated teams</small></button></div>
      <div class="hidden" id="demoOpts" style="display:grid;gap:14px">
        <label>Demo length</label>
        <div class="seg" data-k="scale"><button data-v="quick">Quick tour<small>1–2 questions per team</small></button><button data-v="full" class="on">All questions<small>Short timers</small></button></div>
        <label>Your test phone plays</label>
        <select class="field" id="human">${TEAMS.map((t) => `<option value="${t.id}" ${t.id === '10A' ? 'selected' : ''}>${t.name}</option>`).join('')}<option value="">No phone (watch only)</option></select>
      </div>
      <label>Double Points</label>
      <div class="seg" data-k="dp"><button data-v="1" class="on">On<small>Once per team, Rounds 1–2</small></button><button data-v="0">Off<small>Fixed points only</small></button></div>
      <div class="err" id="err"></div>
      <button class="btn btn-gold" id="create">${icon('sparkle')} Create competition</button>
      <button class="btn" id="preview" style="font-size:20px;padding:14px">${icon('zoom')} Preview the question bank on this screen</button>
    </div></div>`;
  $$('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
    const k = seg.dataset.k; opts[k] = k === 'dp' ? b.dataset.v === '1' : b.dataset.v;
    $('#demoOpts').classList.toggle('hidden', opts.mode !== 'demo');
  }));
  $$('[data-resume]').forEach((b) => b.addEventListener('click', () => { location.search = '?host=' + b.dataset.resume; }));
  $('#preview').addEventListener('click', () => { const pass = $('#pass').value.trim(); if (!pass) { $('#err').textContent = 'Enter the teacher passphrase.'; return; } store.set('sq:pass', pass); location.search = '?preview=1' + (params.get('peer') ? '&peer=' + params.get('peer') : ''); });
  $('#dispBtn').addEventListener('click', () => { const r = $('#dispRoom').value.trim().toUpperCase(); if (r.length === 5) location.search = '?room=' + r; });
  $('#create').addEventListener('click', async () => {
    unlock();
    const pass = $('#pass').value.trim();
    $('#err').textContent = '';
    if (!pass) { $('#err').textContent = 'Enter the teacher passphrase.'; return; }
    $('#create').disabled = true; $('#create').textContent = 'Unlocking question bank…';
    try {
      const demo = opts.mode === 'demo';
      const human = demo ? $('#human').value : null;
      const settings = { mode: opts.mode, timing: demo ? 'demo' : 'full', scale: demo ? opts.scale : 'full', doublePoints: opts.dp, bots: demo ? TEAMS.map((t) => t.id).filter((t) => t !== human) : [], autoSpinBots: demo };
      app = await HostApp.create({ pass, settings, kind: 'board' });
      app.start();
      app.onStatus((s) => { netStatus = s; chromeStatus(); });
      history.replaceState(null, '', '?host=' + app.room + (params.get('peer') ? '&peer=' + params.get('peer') : ''));
      guardUnload();
      pairScreen(() => live(new LocalClient({ app, role: 'board', onView }), true));
    } catch (e) {
      $('#err').textContent = e.message; $('#create').disabled = false; $('#create').innerHTML = `${icon('sparkle')} Create competition`;
    }
  });
}

function pairScreen(done) {
  const cr = app.credentials();
  const url = urlFor('teacher.html', { room: cr.room, pin: cr.pin });
  $('#stageLabel').textContent = 'PAIR THE TEACHER PHONE';
  $('#scene').innerHTML = `<div class="scene" style="display:grid;place-items:center"><div class="glass hud rise" style="padding:46px;width:1300px">
    <div class="eyebrow">Step 2 <span class="sep">/</span> Teacher phone</div>
    <h2 class="h-m" style="margin:12px 0 28px">Scan with the teacher phone</h2>
    <div class="pair">${qrSvg(url)}<div>
      <p>This opens the teacher dashboard with the private PIN. Do this before students arrive: the PIN is hidden once you continue.</p>
      <div class="pin">ROOM ${cr.room} · PIN ${cr.pin}</div>
      <p>Team access codes appear on the teacher dashboard (and on printable cards).</p>
      <button class="btn btn-gold" id="cont" style="font-size:28px;margin-top:12px">${icon('arrow')} Continue to the lobby</button>
    </div></div></div></div>`;
  $('#cont').addEventListener('click', done);
}

// ------------------------------------------------------------------ view handling
function onView(view) {
  prev = v; v = view;
  setEnabled(v.sound);
  document.body.dataset.theme = themeFor(v);
  const th = { gold: [[243, 200, 115], [114, 222, 214]], wheel: [[125, 211, 252], [243, 200, 115]], mystery: [[196, 181, 253], [243, 200, 115]], break: [[94, 234, 212], [243, 200, 115]], final: [[243, 200, 115], [251, 113, 133]], sudden: [[251, 113, 133], [243, 200, 115]], awards: [[255, 214, 120], [255, 240, 200]] }[themeFor(v)];
  cosmos.setTint(...th);
  chrome();
  art();
  const key = sceneKeyFor(v);
  const phaseChanged = !prev || prev.phase !== v.phase || prev.seq !== v.seq;
  if (key !== sceneKey) {
    sceneKey = key;
    morph(() => mount(key));
  } else {
    const sc = SCENES[key.split(':')[0]];
    if (sc && sc.update && sceneEl && sceneEl.dataset.name === key.split(':')[0]) { try { sc.update(sceneEl, v, prev); } catch (e) { console.error(e); } }
  }
  if (phaseChanged) sounds();
  else if (prev && v.cur && prev.cur && v.cur.answered.length > prev.cur.answered.length) sfx.locked();
  overlays();
}

function sceneKeyFor(v) {
  const p = v.phase;
  const map = { lobby: 'lobby', op_intro: 'opIntro', op_teams: 'opTeams', op_rules: 'opRules', op_ready: 'opReady', op_countdown: 'opCountdown', round_intro: 'roundIntro', turn: 'turn',
    spin_wait: 'wheel', spinning: 'wheel', category: 'wheel', box_pick: 'boxes', box_open: 'boxes', get_ready: 'getReady', countdown: 'countdown', question: 'question', grace: 'question', reveal: 'question',
    leaderboard: 'leaderboard', round_results: 'results', final_results: 'results', tb_intro: 'tbIntro', tb_result: 'tbResult', tb_manual: 'tbManual', qualify: 'qualify', break: 'break',
    versus: 'versus', stage_intro: 'stageIntro', aw_drumroll: 'drumroll', aw_winner: 'winner', aw_board: 'finalBoard', ended: 'finalBoard' };
  let k = map[p] || 'lobby';
  const c = v.cur;
  if (k === 'turn') k += ':' + (c ? c.kind + c.turn : v.seq);
  if (k === 'getReady' || k === 'question') k += ':' + (c ? (c.q ? c.q.id : c.cat || '') + '-' + (c.box || '') + '-' + c.replaced + '-' + (c.tbNo || '') + '-' + (c.turn ?? '') + '-' + (c.stage || '') : v.seq);
  if (k === 'stageIntro') k += ':' + v.stage;
  return k;
}

function mount(key) {
  const name = key.split(':')[0];
  const sc = SCENES[name];
  const el = document.createElement('div');
  el.className = 'scene';
  el.dataset.name = name;
  el.style.setProperty('--T', ((v.phaseDur || 10000) / 1000) + 's');
  el.innerHTML = sc.render(v);
  const host = $('#scene');
  host.innerHTML = '';
  host.append(el);
  sceneEl = el;
  sc.mount && sc.mount(el, v);
}

function chrome() {
  $('#stageLabel').textContent = stageLabel(v) || 'THE SCIENCE QUEST';
  $('#roomChip').textContent = 'ROOM ' + v.room;
  if (!EMBED) $('#roomChip').classList.remove('hidden');
  chromeStatus();
}
function chromeStatus() {
  const el = $('#status'); if (!el) return;
  const online = net && (net.status === 'connected') && (!app || netStatus === 'online');
  let txt = '';
  if (app) {
    const c = app.net.counts();
    txt = netStatus === 'online' ? `Live · ${c.team} team phone${c.team === 1 ? '' : 's'} · ${c.teacher ? 'teacher connected' : 'teacher not connected'}` : netStatus === 'id-busy' ? 'Reclaiming room…' : 'Connecting to network…';
  } else txt = net && net.status === 'connected' ? 'Display connected' : 'Reconnecting…';
  const demo = v && v.mode === 'demo' ? ` · DEMO${v.timing === 'demo' ? ' · SHORT TIMERS' : ''}` : '';
  el.innerHTML = `<span class="netdot" style="color:${online || (app && netStatus === 'online') ? 'var(--mint)' : 'var(--coral)'}"><i class="dot live-dot"></i> ${esc(txt)}${demo}</span>`;
}

function art() {
  const t = themeFor(v), p = v.phase;
  let on = null;
  if (['lobby', 'op_intro', 'op_teams', 'op_ready', 'break', 'round_intro'].includes(p) && t !== 'mystery') on = 'orbit';
  if (t === 'mystery' && ['round_intro', 'box_open'].includes(p)) on = 'cube';
  if (t === 'final' && ['versus', 'stage_intro', 'leaderboard'].includes(p)) on = 'waves';
  if (t === 'sudden') on = 'smoke';
  if (p === 'aw_board' || p === 'ended') on = 'trophy';
  $$('#art .img').forEach((d) => d.classList.toggle('on', d.dataset.art === on));
}

function overlays() {
  const o = $('#overlay');
  let html = '';
  if (v.paused) html += `<div class="paused"><div class="box">${icon('pause')}<b>PAUSED</b><span>${v.recovered ? 'Recovered after an interruption. Waiting for the teacher to resume.' : 'The competition will resume shortly. All timers are frozen.'}</span></div></div>`;
  if (v.cur && v.cur.replaced && ['get_ready', 'countdown'].includes(v.phase)) html += `<div class="emergency-banner" style="top:140px">${icon('siren')} Emergency replacement: the organizer replaced this question. No points were lost.</div>`;
  if (o.dataset.h !== html) { o.innerHTML = html; o.dataset.h = html; }
}

function showTap() {
  if ($('.tapsound')) return;
  const b = document.createElement('button');
  b.className = 'btn btn-gold tapsound'; b.innerHTML = `${icon('sound')} Tap to enable sound`;
  $('#stage').append(b);
}
function hideTap() { const b = $('.tapsound'); if (b && isUnlocked()) b.remove(); }

// ------------------------------------------------------------------ sounds per phase
function sounds() {
  const p = v.phase, T = (v.phaseDur || 3000) / 1000;
  const keep = { op_intro: ['opening'], op_teams: ['opening'], op_rules: ['opening'], op_ready: ['opening'], break: ['chill'], aw_winner: ['celebrate'], aw_board: ['celebrate'], tb_intro: ['suspense'], versus: ['opening'] };
  stopAllLoops(keep[p] || (p === 'question' ? ['think', 'suspense'] : []));
  switch (p) {
    case 'op_intro': music.opening(); sfx.impact(); break;
    case 'op_countdown': stopLoop('opening'); sfx.riser(T); break;
    case 'round_intro': sfx.sting(); break;
    case 'turn': sfx.whoosh(); setTimeout(() => sfx.impact(), 250); break;
    case 'category': sfx.reveal(); break;
    case 'box_pick': sfx.whoosh(); break;
    case 'box_open': sfx.unlockClick(); setTimeout(() => sfx.boxOpen(), T * 400); break;
    case 'get_ready': sfx.riser(T * 0.9); break;
    case 'question': if (v.cur && v.cur.q && v.cur.q.clues) music.suspense(); else music.think(); sfx.go(); break;
    case 'grace': sfx.locked(); break;
    case 'reveal': {
      const r = v.cur && v.cur.reveal && v.cur.reveal.results;
      const any = r && Object.values(r).some((x) => x.correct);
      any ? sfx.correct() : sfx.wrong();
      if (any) setTimeout(() => sfx.sparkle(), 400);
      break;
    }
    case 'leaderboard': sfx.swoosh(); break;
    case 'round_results': case 'final_results': sfx.sting(); break;
    case 'tb_intro': sfx.alarm(); setTimeout(() => music.suspense(), 900); break;
    case 'tb_result': sfx.impact(); break;
    case 'qualify': sfx.fanfare(); setTimeout(() => sfx.boom(), 1300); break;
    case 'break': music.chill(); break;
    case 'versus': sfx.impact(); setTimeout(() => sfx.riser(2.5), 600); music.opening(); break;
    case 'stage_intro': sfx.sting(); break;
    case 'aw_drumroll': sfx.drumroll(T); break;
    case 'aw_winner': sfx.fanfare(); setTimeout(() => music.celebrate(), 1800); burst(); break;
    case 'aw_board': burst(); break;
  }
}
function burst() { confetti($('canvas.confetti'), { count: 260 }); setTimeout(() => confetti($('canvas.confetti'), { count: 160, origin: { x: 0.5, y: 0.95 } }), 1400); }

// ------------------------------------------------------------------ animation loop
function loop() {
  const now = () => (net ? net.serverNow() : Date.now());
  function f() {
    requestAnimationFrame(f);
    if (v && sceneEl) try {
      const rem = remaining(v, net);
      $$('[data-clock]', sceneEl).forEach((el) => (el.textContent = fmtClock(rem)));
      const sc = SCENES[sceneEl.dataset.name];
      sc && sc.tick && sc.tick(sceneEl, v, rem, now());
      timerRing(rem);
    } catch (e) { if (!S.loopErr) { S.loopErr = 1; console.error(e); } }
  }
  requestAnimationFrame(f);
}
function timerRing(rem) {
  const t = $('.timer', sceneEl); if (!t || !v.phaseDur) return;
  const isQ = v.phase === 'question';
  const total = v.cur ? v.cur.answerSec * 1000 : v.phaseDur;
  const r = isQ ? Math.min(rem ?? 0, total) : 0;
  const fg = $('.fg', t), C = 2 * Math.PI * 82;
  fg.style.strokeDasharray = C; fg.style.strokeDashoffset = C * (1 - r / total);
  const low = isQ && r <= 10000 && !v.cur.allIn;
  t.classList.toggle('low', low);
  const txt = $('.t', t);
  if (v.phase === 'grace' || (v.cur && v.cur.allIn && isQ)) { t.classList.add('done'); txt.textContent = 'LOCKED'; }
  else if (['reveal', 'leaderboard'].includes(v.phase)) { t.classList.add('done'); txt.textContent = 'TIME'; }
  else { t.classList.remove('done'); txt.textContent = fmtClock(r); }
  if (low) { const s = Math.ceil(r / 1000); if (S.lastLow !== s) { S.lastLow = s; sfx.tick(); } }
}

// ------------------------------------------------------------------ helpers
const tname = (id) => (TEAM[id] ? TEAM[id].name : id);
const emb = (id) => `<span class="emb" style="--tc:${TEAM[id].color}">${icon(TEAM_ICON[id])}</span>`;
function tslot(t, cls = '') {
  const st = t.bot ? 'Simulated' : t.ready ? 'Ready' : t.connected ? 'Connected' : 'Waiting';
  return `<div class="tslot ${cls} ${t.connected ? 'on' : 'off'} ${t.ready ? 'ready' : ''}" style="--tc:${t.color}">${emb(t.id)}<div class="nm">${esc(t.name)}</div><div class="st">${t.ready ? icon('check') : t.connected ? '<i class="dot"></i>' : icon('wifi')} ${st}</div></div>`;
}
function curLabel(v) {
  const c = v.cur; if (!c) return '';
  if (c.kind === 'r1') return `ROUND 1 <span class="sep">/</span> ${esc(tname(c.team))} <span class="sep">/</span> QUESTION ${c.turn + 1} OF ${v.r1.total}`;
  if (c.kind === 'r2') return `ROUND 2 <span class="sep">/</span> ${esc(tname(c.team))} <span class="sep">/</span> BOX ${String(c.box).padStart(2, '0')}`;
  if (c.kind === 'r3') return `BOTH FINALISTS <span class="sep">/</span> STAGE ${c.stage} <span class="sep">/</span> QUESTION ${v.r3.idx + 1} OF ${v.r3.total}`;
  return `SUDDEN DEATH <span class="sep">/</span> QUESTION ${c.tbNo || 1}`;
}
function pointsChip(v) {
  const c = v.cur; if (!c) return '';
  if (c.kind === 'tb') return '<span class="chip coral">Survive to advance</span>';
  const dp = c.dpUsed && c.team && c.dpUsed[c.team];
  return dp ? `<span class="dp-badge">${icon('bolt')} DOUBLE POINTS · ${c.points * 2}</span>` : `<span class="chip gold">${c.points} points</span>`;
}

// ------------------------------------------------------------------ wheel graphic
function wheelSvg() {
  const R = 360;
  const P = (a, r) => [r * Math.sin(a), -r * Math.cos(a)];
  let defs = '', segs = '', labels = '';
  CATS.forEach((c, i) => {
    defs += `<radialGradient id="wg${i}" cx="0" cy="0" r="${R}" gradientUnits="userSpaceOnUse"><stop offset=".22" stop-color="#0a1830"/><stop offset=".75" stop-color="${c.color}" stop-opacity=".42"/><stop offset="1" stop-color="${c.color}" stop-opacity=".78"/></radialGradient>`;
    const a0 = ((i * 60 - 30) * Math.PI) / 180, a1 = ((i * 60 + 30) * Math.PI) / 180;
    const [x0, y0] = P(a0, R), [x1, y1] = P(a1, R);
    segs += `<path d="M0,0 L${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z" fill="url(#wg${i})" stroke="rgba(243,200,115,.7)" stroke-width="3"/>`;
    labels += `<g transform="rotate(${i * 60})"><g transform="translate(0,-232)"><g transform="translate(-33,-92) scale(2.75)" fill="none" stroke="${c.color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px ${c.color})">${iconPaths(c.id)}</g>
      <text y="${c.short.length > 10 ? 18 : 24}" text-anchor="middle" font-size="${c.short.length > 10 ? 30 : 36}" font-weight="800" fill="#F3F6F8" font-family="SQ Sans" style="font-stretch:80%">${esc(c.short)}</text></g></g>`;
  });
  let ticks = '', bulbs = '';
  for (let k = 0; k < 120; k++) { const a = (k * 3 * Math.PI) / 180, r1 = k % 5 ? 368 : 362; const [x0, y0] = P(a, r1), [x1, y1] = P(a, 374); ticks += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="rgba(243,200,115,.6)" stroke-width="${k % 5 ? 1 : 2}"/>`; }
  for (let k = 0; k < 36; k++) { const [x, y] = P((k * 10 * Math.PI) / 180, 398); bulbs += `<circle class="bulb" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7.5"/>`; }
  return `<svg class="wheel" viewBox="-430 -430 860 860"><defs>${defs}<linearGradient id="rim" x1="0" y1="-1" x2="0" y2="1"><stop offset="0" stop-color="#ffe9b0"/><stop offset=".5" stop-color="#b8893a"/><stop offset="1" stop-color="#f3c873"/></linearGradient><radialGradient id="hub"><stop offset="0" stop-color="#1b335a"/><stop offset="1" stop-color="#08142a"/></radialGradient></defs>
    <circle r="415" fill="rgba(9,21,39,.85)" stroke="url(#rim)" stroke-width="10"/><g>${bulbs}</g>
    <g id="wheelrot"><circle r="${R}" fill="#081428"/>${segs}${labels}${ticks}</g>
    <circle r="${R + 6}" fill="none" stroke="url(#rim)" stroke-width="12"/>
    <circle r="84" fill="url(#hub)" stroke="url(#rim)" stroke-width="8"/><text y="20" text-anchor="middle" font-family="SQ Royal" font-weight="900" font-size="58" fill="#f3c873">SQ</text></svg>
    <svg class="pointer" viewBox="0 0 70 84"><defs><linearGradient id="pg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff2c8"/><stop offset="1" stop-color="#c99a45"/></linearGradient></defs><path d="M35 82 L4 14 Q35 -6 66 14 Z" fill="url(#pg)" stroke="#fff6dc" stroke-width="2"/><circle cx="35" cy="22" r="7" fill="#091527"/></svg>`;
}

// ------------------------------------------------------------------ scenes
const SCENES = {
  lobby: {
    render(v) {
      const url = urlFor('play.html', { room: v.room });
      return `<div class="lobby">
        <div class="rise">
          <div class="eyebrow">Intergrade Science Competition</div>
          <h1 class="title"><span class="q">THE SCIENCE</span><span class="q gold-sheen">QUEST</span></h1>
          <div class="dotline"></div>
          <p class="lede" style="font-size:40px;margin:0 0 16px">Seven teams. Three rounds.</p>
          <p class="lede" style="font-size:30px;margin:0">Grades 9–12 <span style="opacity:.5;margin:0 14px">/</span> 190 minutes</p>
        </div>
        <div class="glass hud join-card rise d3">${qrSvg(url)}<div><h3>Scan to join<br>your team</h3><div class="code">${v.room}</div><p>One phone per team. Enter your team’s private access code from your teacher.</p></div></div>
      </div><div class="team-row" id="trow">${v.teams.map((t) => tslot(t)).join('')}</div>`;
    },
    update(el, v) { $('#trow', el).innerHTML = v.teams.map((t) => tslot(t)).join(''); },
    mount(el) {
      if (!app) return;
      const b = document.createElement('button');
      b.className = 'btn'; b.style.cssText = 'position:absolute;right:0;top:-6px;font-size:18px;opacity:.7';
      b.innerHTML = `${icon('teacher')} Pair teacher phone`;
      b.onclick = () => { const cr = app.credentials(); const close = modal(`<h2 style="margin:0 0 10px">Teacher pairing</h2><div style="background:#fff;border-radius:12px;padding:10px;width:320px">${qrSvg(urlFor('teacher.html', { room: cr.room, pin: cr.pin }))}</div><p style="font-family:var(--f-num);font-size:26px;color:var(--brass)">PIN ${cr.pin}</p><p style="color:var(--slate)">Closes in 30 seconds.</p>`); setTimeout(close, 30000); };
      el.append(b);
    },
  },

  opIntro: {
    render(v) {
      const title = 'THE SCIENCE';
      const letters = (s, base, step) => [...s].map((ch, i) => `<span style="animation-delay:calc(var(--T) * ${(base + i * step).toFixed(3)})">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
      const tag = ['Knowledge.', 'Discovery.', 'Victory.'].map((w, i) => `<span style="animation-delay:calc(var(--T) * ${0.62 + i * 0.06})">${w} </span>`).join('');
      return `<div class="intro" style="height:100%;position:relative">
        ${orbitArt()}
        <div style="position:relative;z-index:2">
          <div class="presents">AL KIFAH INTERNATIONAL SCHOOLS · SCIENCE TEAM · PRESENT</div>
          <div class="big">${letters(title, 0.22, 0.018)}</div>
          <div class="big goldletters" style="font-size:300px;filter:drop-shadow(0 0 40px rgba(243,200,115,.4))">${letters('QUEST', 0.42, 0.03)}</div>
          <div class="tag">${tag}</div>
          <div class="credit" style="animation-delay:calc(var(--T) * .8)">Designed &amp; Organized by Dr. Mondher Tarchi</div>
        </div></div>`;
    },
  },

  opTeams: {
    render() { return `<div class="teamintro"><div class="spot" id="spot"></div><div class="mini-row" id="mini"></div></div>`; },
    tick(el, v) {
      const p = progress(v, net), i = Math.min(6, Math.floor(p * 7));
      if (S.ti === i && S.tiEl === el) return;
      S.ti = i; S.tiEl = el;
      const t = TEAMS[i];
      $('#spot', el).innerHTML = `<div style="--tc:${t.color};display:grid;justify-items:center;position:relative"><div class="ring"></div><div class="emb">${icon(TEAM_ICON[t.id])}</div><div class="nm">${t.name}</div><div class="sub">TEAM ${i + 1} OF 7</div></div>`;
      $('#mini', el).innerHTML = TEAMS.slice(0, i).map((x) => teamBadge(x.id)).join('');
      sfx.whoosh(); setTimeout(() => sfx.impact(), 200);
    },
  },

  opRules: {
    render() { return `<div class="rules"><div style="display:flex;justify-content:space-between;align-items:end"><div><div class="eyebrow">Opening ceremony <span class="sep">/</span> Rules</div><h2 class="h-l" id="rtitle" style="margin-top:10px"></h2></div><div class="progress-dots" id="rdots"></div></div><div id="rbody"></div></div>`; },
    tick(el, v) {
      const p = progress(v, net), i = Math.min(3, Math.floor(p * 4));
      if (S.ri === i && S.riEl === el) return;
      S.ri = i; S.riEl = el;
      const dp = v.doublePoints;
      const slides = [
        ['The journey', [
          ['wheel', 'Round 1 · Science Wheel', `<ul><li>7 teams · 5 questions each</li><li><b class="big">60 s</b> · 10 points</li><li>Top <b>4</b> advance</li></ul>`],
          ['cube', 'Round 2 · Mystery Box', `<ul><li>24 numbered boxes</li><li><b class="big">90 s</b> · 20 points</li><li>Top <b>2</b> advance</li></ul>`],
          ['swords', 'Round 3 · Final Battle', `<ul><li>Quick Fire · 30 s · 10 pts</li><li>Visual Challenge · 120 s · 20 pts</li><li>Ultimate Question · 180 s · 30 pts</li></ul>`]]],
        ['How to answer', [
          ['phone', 'One phone per team', '<p>Discuss as a team. Select an answer, then press LOCK. A receipt confirms the server received it.</p>'],
          ['lock', 'Locked means locked', '<p>Locked answers cannot be changed. The first locked answer is the one that counts.</p>'],
          ['wifi', 'Fair for every phone', '<p>No speed bonus. Network speed never decides a winner. Answers arriving just after zero are still accepted.</p>']]],
        ['Scoring', [
          ['check', 'Fixed points', '<p>Correct answers earn fixed points. Wrong answers lose nothing. No negative marking.</p>'],
          ['refresh', 'Fresh start each round', '<p>Scores reset to zero at the start of every round. Every round is a new battle.</p>'],
          ['bolt', dp ? 'Double Points ×2' : 'Double Points: off', dp ? '<p>Once per team in Round 1 and once in Round 2. Choose it on your phone BEFORE the question appears.</p>' : '<p>The organizer has switched Double Points off for this competition.</p>']]],
        ['Fair play', [
          ['flame', 'Sudden death', '<p>Equal scores at a qualification line? The tied teams answer the same question at the same time until it is decided.</p>'],
          ['siren', 'Emergency questions', '<p>If a question has a problem, the organizer replaces it. No team gains or loses points unfairly.</p>'],
          ['star', 'Respect the quest', '<p>Phones only for answering. Celebrate every team. May the best scientists win.</p>']]],
      ];
      const [title, cards] = slides[i];
      $('#rtitle', el).innerHTML = esc(title);
      $('#rdots', el).innerHTML = [0, 1, 2, 3].map((k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
      $('#rbody', el).innerHTML = `<div class="rule-cards">${cards.map(([ic, h, body], k) => `<div class="glass hud rule-card" style="animation-delay:${k * 0.18}s">${icon(ic)}<h4>${h}</h4>${body}</div>`).join('')}</div>`;
      sfx.swoosh();
    },
  },

  opReady: {
    render(v) { return readyHtml(v); },
    update(el, v) { el.innerHTML = readyHtml(v); },
  },

  opCountdown: {
    render() { return `<div class="count-wrap"><div class="rays"></div><svg class="count-ring" viewBox="0 0 700 700"><circle cx="350" cy="350" r="330" stroke="rgba(243,200,115,.18)"/><circle id="cring" cx="350" cy="350" r="330" stroke="var(--brass)" stroke-linecap="round" transform="rotate(-90 350 350)" style="filter:drop-shadow(0 0 14px var(--brass))"/></svg><div class="count-num" id="cnum"></div><div class="count-label">THE QUEST BEGINS</div></div>`; },
    tick(el, v, rem) { bigCount(el, rem, v.phaseDur, true); },
  },

  roundIntro: {
    render(v) {
      const r = v.round;
      const info = { 1: [['35', 'questions'], ['60 s', 'per question'], ['10', 'points'], ['Top 4', 'advance']], 2: [['24', 'mystery boxes'], ['90 s', 'per question'], ['20', 'points'], ['Top 2', 'advance']] }[r];
      const sub = r === 1 ? 'The teacher spins. The wheel decides your category.' : 'Your team chooses a box. Each one hides a scientific challenge.';
      return `<div class="round-intro"><div class="round-no">${r}</div><div class="round-meta">
        <div class="eyebrow rise">Round ${r} of 3</div>
        <h1 class="h-xl rise d1" style="font-size:170px">${ROUND_NAME[r].toUpperCase()}</h1>
        <p class="lede rise d2" style="margin:0">${sub}</p>
        <div class="stat-row rise d3">${info.map(([b, s]) => `<div class="glass stat"><b>${b}</b><span>${s}</span></div>`).join('')}</div>
        ${r === 1 ? `<div class="cat-strip rise d4">${CATS.map((c) => catTag(c.id)).join('')}</div>` : ''}
        ${v.doublePoints ? `<div class="rise d5" style="font-size:28px;color:var(--brass);display:flex;gap:10px;align-items:center">${icon('bolt')} Double Points available: once per team this round</div>` : ''}
        <div class="rise d6" style="font-size:24px;color:var(--slate)">Scores start at zero.</div>
      </div></div>`;
    },
  },

  turn: {
    render(v) {
      const c = v.cur, t = TEAM[c.team], team = v.teams.find((x) => x.id === c.team);
      const total = v.round === 1 ? v.r1.total : v.r2.total;
      return `<div class="turn"><div class="who" style="--tc:${t.color}">
        <div class="eyebrow">${v.round === 1 ? 'Round 1 · Science Wheel' : 'Round 2 · Mystery Box'} <span class="sep">/</span> Turn ${c.turn + 1} of ${total}</div>
        <div class="emb">${icon(TEAM_ICON[t.id])}</div>
        <div class="nm">${t.name}</div>
        <div class="info"><span>Score <b class="num" style="color:var(--brass)">${team.score ?? 0}</b></span>${v.doublePoints ? (team.dp ? `<span class="dp-avail">${icon('bolt')} Double Points available</span>` : '<span style="opacity:.6">Double Points used</span>') : ''}<span id="dpl"></span></div>
        <div class="lede">${v.round === 1 ? 'Get ready for the wheel' : 'Choose your mystery box on your phone'}</div>
      </div></div>`;
    },
    update(el, v) { const c = v.cur; $('#dpl', el).innerHTML = c.dpUsed[c.team] ? `<span class="dp-badge">${icon('bolt')} DOUBLE POINTS ACTIVATED</span>` : ''; },
    mount(el, v) { this.update(el, v); },
  },

  wheel: {
    render(v) {
      const c = v.cur, t = TEAM[c.team];
      return `<div class="wheel-scene"><div class="wheel-info">
        <div class="eyebrow">Round 1 <span class="sep">/</span> <span style="color:${t.color}">${t.name}</span></div>
        <h2 class="h-l" style="margin:8px 0 6px">Science Wheel</h2>
        <div class="lede" style="font-size:30px">Six categories. One spin.</div>
        <div class="cats" id="wcats">${CATS.map((k) => `<div class="row" data-cat="${k.id}" style="--cc:${k.color}">${icon(k.id)}<span>${k.name}</span><span class="pips">${pips(v, k.id)}</span></div>`).join('')}</div>
        <div id="wcta"></div>
        <div style="display:flex;gap:12px;margin-top:22px"><span class="chip aqua">60 seconds</span><span class="chip gold">10 points</span><span id="wdp"></span></div>
      </div><div class="wheel-wrap idle" id="ww"><div class="wheel-glow"></div>${wheelSvg()}<div id="catrev"></div></div></div>`;
    },
    mount(el, v) { S.wAngle = null; S.wSeg = null; this.update(el, v); },
    update(el, v) {
      const c = v.cur, ww = $('#ww', el);
      ww.classList.toggle('idle', v.phase === 'spin_wait');
      ww.classList.toggle('spinning', v.phase === 'spinning');
      $('#wcta', el).innerHTML = v.phase === 'spin_wait' ? `<div class="spin-cta">${icon('wheel')} ${v.teams.find((t) => t.id === c.team).bot && v.mode === 'demo' ? 'Auto-spin for the simulated team…' : 'Teacher: spin the wheel!'}</div>` : '';
      $('#wdp', el).innerHTML = c.dpUsed[c.team] ? `<span class="dp-badge" style="font-size:20px;padding:6px 14px">${icon('bolt')} ×2</span>` : '';
      $$('#wcats .row', el).forEach((r) => r.classList.toggle('hit', v.phase === 'category' && r.dataset.cat === c.cat));
      if (v.phase === 'category' && !$('.cat-reveal', el)) {
        const k = CAT[c.cat];
        $('#catrev', el).innerHTML = `<div class="cat-reveal"><div class="glass card" style="--cc:${k.color}">${icon(k.id)}<b>${k.name}</b><span>${esc(c.format || '')}</span></div></div>`;
      }
      if (v.phase === 'spin_wait') $('#catrev', el).innerHTML = '';
    },
    tick(el, v) {
      const c = v.cur, rot = $('#wheelrot', el); if (!rot) return;
      let a;
      if (v.phase === 'spinning' && c.spin) {
        const p = progress(v, net);
        const e = 1 - Math.pow(1 - p, 4.2);
        a = c.spin.from + (c.spin.to - c.spin.from) * e;
      } else if (c.spin && v.phase !== 'spin_wait') a = c.spin.to;
      else a = v.wheelAngle + Math.sin(performance.now() / 900) * 1.5;
      if (S.wAngle !== a) {
        rot.setAttribute('transform', `rotate(${a.toFixed(2)})`);
        const seg = Math.floor((a + 15) / 30);
        if (v.phase === 'spinning' && S.wSeg != null && seg !== S.wSeg) {
          const now = performance.now();
          if (!S.lastPeg || now - S.lastPeg > 45) { sfx.peg(); S.lastPeg = now; const p = $('.pointer', el); p.classList.remove('kick'); void p.offsetWidth; p.classList.add('kick'); }
        }
        S.wSeg = seg; S.wAngle = a;
      }
    },
  },

  boxes: {
    render(v) {
      const c = v.cur, t = TEAM[c.team];
      return `<div class="boxes-scene"><div class="boxes-head"><div><div class="eyebrow">Round 2 <span class="sep">/</span> <span style="color:${t.color}">${t.name}</span> to select</div><h2 class="h-l" style="margin-top:6px">Mystery Box</h2></div>
        <div style="display:flex;gap:14px;align-items:center"><span class="chip aqua" style="font-size:22px">90 seconds</span><span class="chip gold" style="font-size:22px">20 points</span><span id="bdp"></span><span class="chip" style="font-size:26px">${icon('timer')} <b class="num" data-clock>--:--</b></span></div></div>
        <div class="box-grid" id="grid"></div>
        <div style="font-size:26px;color:var(--slate)" id="bnote"></div><div id="brev"></div></div>`;
    },
    mount(el, v) { S.boxOpenSeq = null; this.update(el, v); },
    update(el, v) {
      const c = v.cur;
      const grid = $('#grid', el);
      grid.classList.toggle('picking', v.phase === 'box_pick');
      grid.classList.toggle('opening', v.phase === 'box_open');
      grid.innerHTML = v.r2.boxes.map((b, i) => {
        const chosen = b.n === c.box;
        if (b.opened && !(chosen && v.phase === 'box_open')) {
          const k = CAT[b.cat], tc = TEAM[b.by];
          return `<div class="vault opened ${chosen ? 'chosen' : ''}" style="--i:${i};--cc:${k.color};--tc:${tc.color};animation:none"><span class="n">${String(b.n).padStart(2, '0')}</span><span class="op">${icon(b.cat)} ${esc(tc.name)}</span><span class="strip"></span></div>`;
        }
        return `<div class="vault ${chosen ? 'chosen' : ''}" style="--i:${i};animation-delay:${(i * 0.02).toFixed(2)}s"><span class="lk">${icon('lock')}</span><span class="n">${String(b.n).padStart(2, '0')}</span></div>`;
      }).join('');
      $('#bdp', el).innerHTML = c.dpUsed[c.team] ? `<span class="dp-badge" style="font-size:20px;padding:6px 14px">${icon('bolt')} ×2</span>` : '';
      $('#bnote', el).innerHTML = v.phase === 'box_pick' ? `${esc(TEAM[c.team].name)} selects on its team phone. ${v.r2.boxes.filter((b) => !b.opened).length} boxes remain.` : '';
      if (v.phase === 'box_open' && S.boxOpenSeq !== v.seq) {
        S.boxOpenSeq = v.seq;
        const k = CAT[c.cat];
        $('#brev', el).innerHTML = `<div class="box-reveal" style="--T:${v.phaseDur / 1000}s"><div class="burst"></div><div class="big-vault"><div class="door l"><span class="n">${String(c.box).padStart(2, '0').slice(0, 1)}</span></div><div class="door r"><span class="n">${String(c.box).padStart(2, '0').slice(1)}</span></div><div class="seam"></div><div class="lockbig">${icon('lock')}</div><div class="inside" style="--cc:${k.color}"><div>${icon(k.id)}<b>${k.name}</b><span>${esc(c.format || '')}</span></div></div></div></div>`;
      }
      if (v.phase !== 'box_open') $('#brev', el).innerHTML = '';
    },
  },

  getReady: {
    render(v) {
      const c = v.cur;
      const who = c.kind === 'r3' || c.kind === 'tb' ? c.teams.map((t) => teamBadge(t)).join('<span style="opacity:.6;margin:0 10px">VS</span>') : teamBadge(c.team);
      const label = c.kind === 'r3' ? `Stage ${c.stage} · ${STAGE_NAME[c.stage]} · Question ${v.r3.idx + 1} of ${v.r3.total}` : c.kind === 'tb' ? `Sudden death · Question ${c.tbNo}` : c.kind === 'r1' ? `Round 1 · Question ${c.turn + 1} of ${v.r1.total}` : `Round 2 · Box ${String(c.box).padStart(2, '0')}`;
      return `<div class="getready"><div class="rays" style="opacity:.35"></div><div style="position:relative">
        <div class="eyebrow fade">${esc(label)}</div>
        <div class="gr ${c.kind === 'tb' ? '' : 'gold-sheen'}" style="${c.kind === 'tb' ? 'color:var(--crimson)' : ''}">GET READY</div>
        <div class="meta" style="font-size:44px">${who}</div>
        <div class="meta">${c.cat ? catTag(c.cat, false) : ''}<span id="grp">${pointsChip(v)}</span><span class="chip aqua">${c.answerSec} seconds</span></div>
        ${c.format ? `<div class="fmt">${esc(c.format)}</div>` : ''}
        ${(c.kind === 'r1' || c.kind === 'r2') && v.doublePoints && v.teams.find((t) => t.id === c.team).dp ? `<div style="font-size:26px;color:var(--slate);margin-top:16px">${icon('bolt')} Last chance to activate Double Points on the team phone</div>` : ''}
      </div></div>`;
    },
    update(el, v) { const g = $('#grp', el); if (g) g.innerHTML = pointsChip(v); },
  },

  countdown: {
    render(v) { return `<div class="count-wrap"><div class="rays"></div><div class="count-num" id="cnum"></div><div class="count-label">${v.cur && v.cur.kind === 'tb' ? 'SUDDEN DEATH' : 'QUESTION INCOMING'}</div></div>`; },
    tick(el, v, rem) { bigCount(el, rem, v.phaseDur, false); },
  },

  question: {
    render(v) { return questionHtml(v); },
    mount(el, v) { S.qRevealSeq = null; S.clues = null; this.update(el, v); },
    update(el, v, pv) {
      const c = v.cur;
      // progressive clues
      if (c.q && c.q.clues) {
        const box = $('#clues', el);
        if (box && S.clues !== c.q.clues.length) {
          S.clues = c.q.clues.length;
          box.innerHTML = cluesHtml(c.q);
          if (pv && pv.cur && pv.cur.q && pv.cur.q.clues && c.q.clues.length > pv.cur.q.clues.length) sfx.reveal();
        }
      }
      // answered status
      const st = $('#qstatus', el);
      if (st && !c.reveal) st.innerHTML = statusHtml(v);
      if (c.reveal && S.qRevealSeq !== v.seq) { S.qRevealSeq = v.seq; revealInto(el, v); }
    },
  },

  leaderboard: {
    render(v) {
      if (v.round === 3) return vsScore(v);
      const total = v.round === 1 ? v.r1.total : v.r2.total, idx = (v.round === 1 ? v.r1.idx : v.r2.idx) + 1;
      return `<div class="lb"><div style="display:flex;justify-content:space-between;align-items:end"><div><div class="eyebrow">Round ${v.round} <span class="sep">/</span> after question ${idx} of ${total}</div><h2 class="h-l" style="margin-top:6px">Leaderboard</h2></div>
        <div class="progress-dots" style="max-width:700px;flex-wrap:wrap">${Array.from({ length: total }, (_, i) => `<i style="width:${Math.max(8, 560 / total)}px" class="${i < idx ? 'on' : ''}"></i>`).join('')}</div></div><div class="lb-list" id="lbl" style="height:${v.ranking.length * 106}px"></div></div>`;
    },
    mount(el, v) {
      if (v.round === 3) return;
      const list = $('#lbl', el);
      const rk = v.ranking, max = Math.max(10, ...rk.map((r) => r.score));
      const old = lastRank[v.round] || {};
      const oldOrder = Object.keys(old).length ? Object.entries(old).sort((a, b) => a[1].pos - b[1].pos).map((x) => x[0]) : rk.map((r) => r.team);
      list.innerHTML = rk.map((r) => {
        const t = TEAM[r.team], o = old[r.team], gain = o ? r.score - o.score : 0;
        const from = oldOrder.indexOf(r.team);
        return `<div class="lb-row ${r.rank === 1 && r.score > 0 ? 'top' : ''}" data-t="${r.team}" style="--tc:${t.color};position:absolute;left:0;right:0;top:${(from < 0 ? rk.indexOf(r) : from) * 106}px">
          <span class="rk">${String(r.rank).padStart(2, '0')}</span>${teamBadge(r.team)}<span class="bar"><i style="width:${((o ? o.score : 0) / max) * 100}%"></i></span>
          <span class="sc"><span data-to="${r.score}">${o ? o.score : 0}</span>${gain > 0 ? `<span class="gain">+${gain}</span>` : ''}</span></div>`;
      }).join('');
      requestAnimationFrame(() => setTimeout(() => {
        rk.forEach((r, i) => {
          const row = $(`[data-t="${r.team}"]`, list); if (!row) return;
          row.style.transition = 'top 1s var(--ease-out)'; row.style.top = i * 106 + 'px';
          $('.bar i', row).style.width = (r.score / max) * 100 + '%';
          countUp($('[data-to]', row), r.score);
        });
      }, 350));
      lastRank[v.round] = Object.fromEntries(rk.map((r, i) => [r.team, { score: r.score, pos: i }]));
    },
  },

  results: {
    render(v) {
      const cut = v.cut, r = cut.round, k = cut.k;
      const rk = v.ranking;
      const title = cut.resolved ? (r === 3 ? 'We have a champion' : `${k === 4 ? 'Four' : 'Two'} teams advance`) : `Sudden death for ${cut.slots} place${cut.slots > 1 ? 's' : ''}`;
      return `<div class="results"><div><div class="eyebrow">${r === 3 ? 'Final Battle complete' : `Round ${r} complete`}</div><h2 class="h-l" style="margin-top:8px">${title}</h2></div>
        <div class="rtable"><div class="rtr head"><span>RANK</span><span>TEAM</span><span>STANDING</span><span style="text-align:right">POINTS</span></div>
        ${rk.map((x, i) => {
          const q = cut.sure.includes(x.team), tie = cut.group.includes(x.team);
          const st = q ? (r === 3 ? 'Champion' : 'Qualified') : tie ? 'Sudden death' : 'Eliminated';
          return `<div class="rtr ${q ? 'qual' : tie ? 'tie' : ''}" style="animation-delay:${0.15 + i * 0.12}s"><span class="rk">${String(x.rank).padStart(2, '0')}</span><span>${teamBadge(x.team)}</span><span class="stand ${q ? 'q' : tie ? 't' : 'e'}">${st}</span><span class="pts">${x.score}</span></div>`;
        }).join('')}</div>
        <div style="font-size:26px;color:var(--slate)">${r < 3 ? `Scores reset to zero before Round ${r + 1}.` : ''}</div></div>`;
    },
  },

  tbIntro: {
    render(v) {
      const cut = v.cut;
      return `<div class="sd"><div><div class="eyebrow" style="color:var(--coral)">Equal scores at the line</div>
        <div class="t">SUDDEN DEATH</div>
        <svg class="ecg" viewBox="0 0 1400 160"><path d="M0 80 H420 L450 80 L470 20 L500 150 L530 40 L550 80 H780 L800 80 L820 10 L850 155 L880 50 L900 80 H1400"/></svg>
        <div class="teams">${cut.group.map((t) => teamBadge(t)).join('')}</div>
        <div class="rules-line">${cut.slots} place${cut.slots > 1 ? 's' : ''} remaining · Same question, same time · Correct answers survive · Speed does not count</div></div></div>`;
    },
  },

  tbResult: {
    render(v) {
      const o = (v.cur && v.cur.reveal && v.cur.reveal.tbOutcome) || { advanced: [], out: [], continuing: [] };
      const ans = v.cur.reveal;
      const grp = (arr, lbl, col) => (arr.length ? `<div class="tb-out"><div class="lbl" style="color:${col}">${lbl}</div><div class="grp">${arr.map((t) => teamBadge(t)).join('')}</div></div>` : '');
      return `<div class="sd"><div style="display:grid;gap:34px;justify-items:center"><div class="eyebrow" style="color:var(--coral)">Sudden death · result</div>
        <div style="font-size:40px">Correct answer: <b style="color:var(--mint)">${esc(ans.answerText)}</b></div>
        ${grp(o.advanced, 'ADVANCES', 'var(--mint)')}${grp(o.continuing, o.advanced.length || o.out.length ? 'STILL TIED · NEXT QUESTION' : 'NOBODY CORRECT · NEXT QUESTION', 'var(--brass)')}${grp(o.out, 'ELIMINATED', 'var(--coral)')}
      </div></div>`;
    },
  },

  tbManual: {
    render(v) { return `<div class="sd"><div><div class="t" style="font-size:120px">Organizer decision</div><p class="lede">The reserve question bank is exhausted. The organizer will decide the remaining place${v.cut.slots > 1 ? 's' : ''} between:</p><div class="teams">${v.cut.group.map((t) => teamBadge(t)).join('')}</div></div></div>`; },
  },

  qualify: {
    render(v) {
      const r = v.cut.round, q = v.qualified[r];
      const out = v.teams.filter((t) => t.eliminatedIn === r).map((t) => t.id);
      return `<div class="qualify"><div style="text-align:center"><div class="eyebrow">Round ${r} <span class="sep">/</span> Qualification</div><h2 class="h-l" style="margin-top:8px">${r === 1 ? 'To the Mystery Box' : 'Into the Final Battle'}</h2></div>
        <div class="qcards">${q.map((t, i) => `<div class="glass qcard win" style="--tc:${TEAM[t].color};animation-delay:${0.2 + i * 0.2}s"><div class="emb">${icon(TEAM_ICON[t])}</div><div class="nm">${TEAM[t].name}</div><div class="lbl">QUALIFIED</div></div>`).join('')}
        ${out.map((t, i) => `<div class="glass qcard lose" style="--tc:${TEAM[t].color};animation-delay:${0.9 + i * 0.15}s"><div class="emb">${icon(TEAM_ICON[t])}</div><div class="nm">${TEAM[t].name}</div><div class="lbl">THANK YOU</div></div>`).join('')}</div></div>`;
    },
  },

  break: {
    render(v) {
      return `<div class="break"><div style="text-align:center"><div class="eyebrow" style="color:#5eead4">Intermission</div><h2 class="h-xl" style="margin:10px 0">BREAK</h2><div class="clock" data-clock>--:--</div><p class="lede">Finalists: ${v.qualified[2].map((t) => `<b style="color:${TEAM[t].color}">${TEAM[t].name}</b>`).join(' and ')}</p></div>
        <div class="glass hud audience" id="aud"></div></div>`;
    },
    tick(el, v, rem) {
      const elapsed = v.phaseDur - (rem ?? 0), cycle = 40000;
      const i = Math.floor(elapsed / cycle) % AUDIENCE.length, showA = elapsed % cycle > 30000;
      const key = i + ':' + showA;
      if (S.aud === key && S.audEl === el) return;
      S.aud = key; S.audEl = el;
      const a = AUDIENCE[i];
      $('#aud', el).innerHTML = `<div class="eyebrow" style="font-size:20px">${icon('users')} Audience challenge · not scored</div><div class="q">${esc(a.q)}</div>${showA ? `<div class="a">${esc(a.a)}</div><div class="why">${esc(a.why)}</div>` : '<div style="color:var(--slate);font-size:26px">Discuss with the people near you…</div>'}`;
      if (showA) sfx.sparkle();
    },
  },

  versus: {
    render(v) {
      const [a, b] = v.r3.finalists;
      return `<div class="versus"><div class="side left"><div class="emb">${icon(TEAM_ICON[a])}</div><div class="nm">${TEAM[a].name}</div></div><div class="vs gold">VS</div><div class="side right"><div class="emb">${icon(TEAM_ICON[b])}</div><div class="nm">${TEAM[b].name}</div></div>
        <div class="stages"><span class="chip gold" style="animation-delay:1.4s">Stage A · Quick Fire · 30 s · 10 pts</span><span class="chip gold" style="animation-delay:1.6s">Stage B · Visual Challenge · 120 s · 20 pts</span><span class="chip gold" style="animation-delay:1.8s">Stage C · Ultimate Question · 180 s · 30 pts</span></div>
        <div style="position:absolute;top:0;left:0;right:0;text-align:center"><div class="eyebrow">Round 3 <span class="sep">/</span> Final Battle</div></div></div>`;
    },
  },

  stageIntro: {
    render(v) {
      const s = v.stage;
      const n = { A: v.r3 ? v.r3.total : 10, B: v.r3 ? v.r3.total : 5, C: 1 }[s];
      const d = { A: ['30 seconds', '10 points'], B: ['120 seconds', '20 points'], C: ['180 seconds', '30 points'] }[s];
      return `<div class="round-intro"><div class="round-no" style="font-size:440px">${s}</div><div class="round-meta">
        <div class="eyebrow rise">Final Battle <span class="sep">/</span> Stage ${s}</div>
        <h1 class="h-xl rise d1" style="font-size:${s === 'C' ? 150 : 170}px">${s === 'C' ? 'THE ULTIMATE<br>QUESTION' : STAGE_NAME[s].toUpperCase()}</h1>
        <p class="lede rise d2" style="margin:0">${s === 'A' ? 'Rapid questions. Both finalists answer at the same time.' : s === 'B' ? 'Read the evidence. Graphs, gels, tables and light curves.' : 'One advanced multidisciplinary challenge. Everything you know, at once.'}</p>
        <div class="stat-row rise d3"><div class="glass stat"><b>${n}</b><span>question${n > 1 ? 's' : ''}</span></div><div class="glass stat"><b>${d[0].split(' ')[0]} s</b><span>to answer</span></div><div class="glass stat"><b>${d[1].split(' ')[0]}</b><span>points</span></div></div>
      </div></div>`;
    },
  },

  drumroll: {
    render() { return `<div class="drum"><div class="spotlights"><i></i><i></i><i></i></div><div><div class="eyebrow">Awards ceremony</div><div class="t">AND THE CHAMPION IS…</div></div></div>`; },
  },

  winner: {
    render(v) {
      const w = TEAM[v.winner];
      return `<div class="winner"><div><div class="eyebrow">The Science Quest <span class="sep">/</span> Champions</div><div class="champ gold-sheen">${w.name}</div><div class="sub">Winner of the Final Battle</div></div>
        <div class="trophy-stage"><div class="rays"></div><div class="halo"></div><div class="tro"></div></div></div>`;
    },
  },

  finalBoard: {
    render(v) {
      const st = v.standings || (v.report && v.report.standings) || [];
      const pod = (x, cls) => (x ? `<div class="pod ${cls}" style="--tc:${TEAM[x.team].color}">${teamBadge(x.team)}<div class="blk">${x.place}</div></div>` : '<div></div>');
      return `<div style="display:grid;grid-template-columns:1.1fr .9fr;gap:50px;height:100%;align-items:end">
        <div><div class="eyebrow">${v.endedEarly ? 'Competition ended by the organizer' : 'Awards ceremony'}</div><h2 class="h-l" style="margin:8px 0 26px">Final standings</h2>
          <div class="podium">${pod(st[1], 'p2')}${pod(st[0], 'p1')}${pod(st[2], 'p3')}</div></div>
        <div class="glass hud" style="padding:30px;align-self:center"><div class="eyebrow" style="font-size:20px">All teams</div><div class="final-list">${st.map((s) => `<div><span class="p">${String(s.place).padStart(2, '0')}</span>${teamBadge(s.team)}</div>`).join('')}</div>
          <p style="color:var(--slate);font-size:24px;margin:24px 0 0">Certificates and the performance report are ready on the teacher dashboard.</p></div></div>`;
    },
  },
};

// ------------------------------------------------------------------ scene parts
function orbitArt() {
  return `<div class="science-orbit" style="left:-60px;top:80px;width:380px;height:620px;opacity:.75">
    <svg viewBox="0 0 200 400"><g stroke-width="3" fill="none">${Array.from({ length: 14 }, (_, i) => { const y = 20 + i * 26; return `<path d="M40 ${y} Q100 ${y + 13} 160 ${y}" stroke="rgba(114,222,214,.6)"><animate attributeName="d" dur="3s" repeatCount="indefinite" begin="${(i * 0.15).toFixed(2)}s" values="M40 ${y} Q100 ${y + 13} 160 ${y};M160 ${y} Q100 ${y + 13} 40 ${y};M40 ${y} Q100 ${y + 13} 160 ${y}"/></path><circle r="6" fill="${i % 2 ? '#f3c873' : '#72ded6'}"><animate attributeName="cx" dur="3s" repeatCount="indefinite" begin="${(i * 0.15).toFixed(2)}s" values="40;160;40"/><animate attributeName="cy" dur="3s" repeatCount="indefinite" values="${y};${y};${y}"/></circle>`; }).join('')}</g></svg></div>
    <div class="science-orbit" style="right:-40px;top:60px;width:520px;height:520px;opacity:.8"><svg viewBox="-100 -100 200 200"><circle r="8" fill="#f3c873" style="filter:drop-shadow(0 0 6px #f3c873)"/>${[0, 60, 120].map((r, i) => `<g transform="rotate(${r})"><ellipse rx="85" ry="30" fill="none" stroke="rgba(243,200,115,.55)" stroke-width="1.5"/><circle r="5" fill="#72ded6"><animateMotion dur="${2.4 + i * 0.7}s" repeatCount="indefinite" path="M85,0 A85,30 0 1,1 -85,0 A85,30 0 1,1 85,0"/></circle></g>`).join('')}</svg></div>`;
}

function readyHtml(v) {
  const n = v.teams.filter((t) => t.ready || t.bot).length;
  return `<div style="display:flex;justify-content:space-between;align-items:end"><div><div class="eyebrow">Opening ceremony <span class="sep">/</span> Readiness check</div><h2 class="h-l" style="margin-top:8px">Are you ready?</h2><p class="lede" style="margin:8px 0 0">Tap <b style="color:var(--brass)">I’M READY</b> on your team phone.</p></div><div style="text-align:right"><div class="ready-count">${n}/7</div><div class="lede" style="margin:0">teams ready</div></div></div>
    <div class="ready-grid">${v.teams.map((t) => tslot({ ...t, ready: t.ready || t.bot })).join('')}<div class="tslot glass" style="justify-content:center;align-content:center"><div class="st" style="font-size:22px;color:var(--brass)">${n === 7 ? 'All set!' : 'Waiting…'}</div></div></div>`;
}

function bigCount(el, rem, dur, long) {
  const n = Math.max(1, Math.ceil((rem ?? 0) / 1000));
  const num = $('#cnum', el);
  if (num && num.dataset.n !== String(n)) {
    num.dataset.n = n; num.textContent = n;
    num.classList.remove('tick'); void num.offsetWidth; num.classList.add('tick');
    if (rem > 50) (n <= 3 ? sfx.beep(n === 1) : sfx.tick());
  }
  const ring = $('#cring', el);
  if (ring) { const C = 2 * Math.PI * 330; ring.style.strokeDasharray = C; ring.style.strokeDashoffset = C * (1 - (rem ?? 0) / dur); }
}

function pips(v, cat) {
  const left = v.r1 ? v.r1.left[cat] : 0;
  const total = { bio: 6, chem: 6, phys: 6, earth: 6, env: 6, gen: 5 }[cat];
  const scaleTotal = v.scale === 'quick' ? total : total;
  return Array.from({ length: scaleTotal }, (_, i) => `<i class="${i >= left ? 'used' : ''}"></i>`).join('');
}

function cluesHtml(q) {
  return Array.from({ length: q.clueCount }, (_, i) => i < q.clues.length ? `<div class="clue"><span class="n">${i + 1}</span><span>${esc(q.clues[i])}</span></div>` : `<div class="clue locked"><span class="n">${i + 1}</span><span>Clue ${i + 1} unlocks soon…</span></div>`).join('');
}

function statusHtml(v) {
  const c = v.cur;
  return c.teams.map((t) => {
    const done = c.answered.includes(t);
    return `<span class="lockchip ${done ? 'in' : ''}" style="--tc:${TEAM[t].color}">${teamBadge(t)} ${done ? `${icon('lock')} Locked` : '<span class="thinking"><i></i><i></i><i></i></span> Thinking'}</span>`;
  }).join('') + (c.allIn ? '<span class="chip mint" style="font-size:24px">All answers locked</span>' : '') + (c.kind !== 'tb' ? pointsChip(v) : '');
}

function promptSize(s) { const n = (s || '').length; return n > 330 ? 's4' : n > 240 ? 's3' : n > 160 ? 's2' : ''; }

const optsHtml = (list, cls = '') => `<div class="options ${cls}">${list.map((o, i) => `<div class="opt ${cls.includes('compact') || o.length > 60 ? 'compact' : ''}" data-i="${i}" style="animation-delay:${0.3 + i * 0.08}s"><span class="L">${LETTERS[i]}</span><span>${esc(o)}</span></div>`).join('')}</div>`;

function questionHtml(v) {
  const c = v.cur, q = c.q;
  if (!q) return '<div></div>';
  const riddle = !!q.clues;
  const fig = q.figure ? `<div class="figure rise d2">${q.figure}</div>` : '';
  const prompt = (extra = '') => `<p class="prompt ${promptSize(q.prompt + (q.info || ''))} ${extra}">${esc(q.prompt)}</p>${q.info ? `<div class="info-box">${icon('info')} ${esc(q.info)}</div>` : ''}`;
  let body = '';
  if (riddle) body = `<div class="riddle-qs">${Array.from({ length: 9 }, (_, i) => `<span style="left:${(i * 11 + 3) % 100}%;top:${(i * 37) % 90}%;font-size:${90 + (i % 3) * 50}px;animation-delay:-${i}s">?</span>`).join('')}</div><div class="clues" id="clues"></div>${optsHtml(q.options, 'compact')}`;
  else if (q.type === 'mcq') body = q.figure ? `<div class="left">${prompt('s3')}</div>${fig}${optsHtml(q.options, 'compact')}` : `${prompt()}${optsHtml(q.options)}`;
  else if (q.type === 'blank') body = `${q.info ? `<div class="info-box" style="margin:0">${icon('info')} ${esc(q.info)}</div>` : ''}<div class="sentence">${esc(q.sentence).replace('___', '<span class="blank" id="blank">?</span>')}</div>${optsHtml(q.options)}`;
  else if (q.type === 'numeric') body = `<div class="left">${prompt(q.figure ? 's2' : '')}<div class="numeric-hint" style="margin-top:22px">${icon('phone')} Type the number on your phone ${q.unit ? `<span class="unit">[ ${esc(q.unit)} ]</span>` : ''}</div></div>${fig}`;
  else if (q.type === 'tf') body = `<div class="statement">“${esc(q.statement)}”</div><div class="tfrow"><span class="opt">TRUE</span><span class="opt">FALSE</span></div><div class="mini-lbl">…and choose the justification</div>${optsHtml(q.justifications, 'compact')}`;
  else if (q.type === 'match') body = `<p class="prompt s2" style="margin:0">${esc(q.prompt)}</p><div class="match"><div class="col">${q.left.map((l, i) => `<div class="li"><span class="k">${i + 1}</span>${esc(l)}</div>`).join('')}</div>${optsHtml(q.right, 'one compact')}</div>`;
  const title = riddle ? q.format : q.type === 'tf' ? 'True or False?' : q.type === 'match' ? 'Matching' : q.format;
  return `<div class="qscene">
    <div class="qhead"><div><div class="eyebrow">${curLabel(v)}</div><h2 class="h-m" style="margin-top:6px">${esc(title)}</h2>
      <div class="fmt-row">${c.cat ? catTag(c.cat, false) : ''}<span class="chip aqua">${c.answerSec} seconds</span>${riddle ? `<span class="chip gold">${q.clueCount} clues</span>` : ''}</div></div>
      <div class="timer"><svg viewBox="0 0 190 190"><circle class="bg" cx="95" cy="95" r="82"/><circle class="fg" cx="95" cy="95" r="82"/></svg><span class="t">--:--</span></div></div>
    <div class="qmain ${riddle ? 'riddle' : ''} ${q.figure ? 'figq' : ''}" id="qmain">${body}</div>
    <div class="status-row" id="qstatus"></div>
  </div>`;
}

function revealInto(el, v) {
  morph(() => { el.innerHTML = revealHtml(v); });
  const c = v.cur, res = c.reveal.results || {};
  const any = c.teams.some((t) => res[t] && res[t].correct);
  if (any && c.teams.length === 1 && !EMBED) confetti($('canvas.confetti'), { count: 140, duration: 3500, origin: { x: 0.3, y: 1 } });
}

function revealHtml(v) {
  const c = v.cur, q = c.q, r = c.reveal, res = r.results || {};
  const single = c.teams.length === 1;
  const any = c.teams.some((t) => res[t] && res[t].correct);
  const pickedIdx = (txt) => (txt && /^[ABCD] ·/.test(txt) ? LETTERS.indexOf(txt[0]) : -1);
  let big = '';
  if (q.type === 'mcq' || q.type === 'blank') {
    const txt = q.options[r.answer];
    big = `<div class="rv-ans ${txt.length > 70 ? 'sm' : txt.length > 34 ? 'md' : ''}"><span class="L">${LETTERS[r.answer]}</span><span>${esc(txt)}</span></div>`;
    if (q.type === 'blank') big += `<div class="rv-sentence">${esc(q.sentence).replace('___', `<b>${esc(txt)}</b>`)}</div>`;
  } else if (q.type === 'tf') big = `<div class="rv-ans">${r.answer.tf ? 'TRUE' : 'FALSE'}</div><div class="rv-sentence"><span class="L">${LETTERS[r.answer.j]}</span> ${esc(q.justifications[r.answer.j])}</div>`;
  else if (q.type === 'numeric') big = `<div class="rv-ans num">${esc(r.answerText)}</div>`;
  else if (q.type === 'match') big = `<div class="rv-pairs">${q.left.map((l, i) => `<div><b>${esc(l)}</b><span>→</span>${esc(q.right[r.answer[i]])}</div>`).join('')}</div>`;
  let side = '';
  if (q.figure) side = `<div class="figure">${q.figure}</div>`;
  else if (q.clues) side = `<div class="rv-clues">${q.clues.map((cl, i) => `<div><span class="n">${i + 1}</span>${esc(cl)}</div>`).join('')}</div>`;
  else if (q.type === 'mcq' || q.type === 'blank') side = `<div class="options one">${q.options.map((o, i) => { const who = Object.entries(r.answers).filter(([, a]) => pickedIdx(a) === i).map(([t]) => t); return `<div class="opt compact ${i === r.answer ? 'correct' : who.length ? 'picked-wrong' : 'dim'}"><span class="L">${LETTERS[i]}</span><span>${esc(o)}</span>${who.length ? `<span class="who">${who.map((t) => teamBadge(t)).join('')}</span>` : ''}</div>`; }).join('')}</div>`;
  else if (q.type === 'tf') side = `<div class="statement">“${esc(q.statement)}”</div>`;
  const shortAns = ['mcq', 'blank', 'numeric'].includes(q.type);
  const chips = c.teams.map((t) => { const x = res[t] || {}; return `<span class="res-chip ${x.correct ? 'ok' : 'bad'}">${teamBadge(t)} ${x.correct ? 'Correct' : x.answered ? 'Incorrect' : 'No answer'}${c.kind !== 'tb' ? ` · +${x.points || 0}` : ''} ${shortAns ? `<small>${esc(r.answers[t] || '')}</small>` : ''}</span>`; }).join('');
  const explainHtml = `<div class="rv-explain"><span class="lbl">WHY</span>${esc(r.explain)}</div><div class="res-chips">${chips}</div>`;
  if (q.type === 'match') return revealFrame(v, any, single, res, big, explainHtml);
  return `<div class="qscene revealed"><div class="flash ${any ? 'ok' : 'bad'}"></div>
    <div class="qhead"><div><div class="eyebrow">${curLabel(v)} <span class="sep">/</span> ANSWER REVEAL</div><h2 class="h-m" style="margin-top:6px">Correct answer</h2></div>
      ${single ? `<div class="v-big ${any ? 'ok' : 'bad'}">${icon(any ? 'check' : 'x')} ${any ? `CORRECT +${res[c.teams[0]].points}` : 'INCORRECT'}</div>` : ''}</div>
    <div class="rv"><div class="rv-left">${big}${explainHtml}</div><div class="rv-right">${side}</div></div>
  </div>`;
}

function revealFrame(v, any, single, res, left, right) {
  const c = v.cur;
  return `<div class="qscene revealed"><div class="flash ${any ? 'ok' : 'bad'}"></div>
    <div class="qhead"><div><div class="eyebrow">${curLabel(v)} <span class="sep">/</span> ANSWER REVEAL</div><h2 class="h-m" style="margin-top:6px">Correct answer</h2></div>
      ${single ? `<div class="v-big ${any ? 'ok' : 'bad'}">${icon(any ? 'check' : 'x')} ${any ? `CORRECT +${res[c.teams[0]].points}` : 'INCORRECT'}</div>` : ''}</div>
    <div class="rv"><div class="rv-left">${left}</div><div class="rv-right" style="display:grid;gap:22px">${right}</div></div></div>`;
}

function vsScore(v) {
  const [a, b] = v.r3.finalists;
  const sa = v.ranking.find((x) => x.team === a).score, sb = v.ranking.find((x) => x.team === b).score;
  return `<div class="vs-score"><div class="vs-side blue glass"><div class="tbadge" style="--tc:${TEAM[a].color};font-size:44px"><span class="emb">${icon(TEAM_ICON[a])}</span></div><div class="nm">${TEAM[a].name}</div><div class="sc" data-to="${sa}">${sa}</div></div>
    <div style="text-align:center"><div class="vs-emblem gold">VS</div><div class="eyebrow">Stage ${v.stage} · ${STAGE_NAME[v.stage]}</div><div class="lede">Question ${v.r3.idx + 1} of ${v.r3.total}</div></div>
    <div class="vs-side red glass"><div class="tbadge" style="--tc:${TEAM[b].color};font-size:44px"><span class="emb">${icon(TEAM_ICON[b])}</span></div><div class="nm">${TEAM[b].name}</div><div class="sc">${sb}</div></div></div>`;
}

function countUp(el, to) {
  if (!el) return;
  const from = +el.textContent || 0; if (from === to) return;
  const t0 = performance.now(), d = 900;
  const f = (now) => { const p = Math.min(1, (now - t0) / d); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}


// ------------------------------------------------------------------ question bank preview (organizer only)
async function previewMode() {
  let bank;
  try { bank = await loadBank(store.get('sq:pass') || ''); } catch (e) { toast(e.message, 'err'); return setupScreen(); }
  net = { serverNow: () => Date.now(), status: 'connected' };
  let i = Math.max(0, +(params.get('q') || 1) - 1), rev = false;
  const POOL = { R1: 'Round 1', R2: 'Round 2', R3A: 'Final · Stage A', R3B: 'Final · Stage B', R3C: 'Final · Stage C', RES: 'Reserve' };
  const bar = document.createElement('div');
  bar.className = 'glass'; bar.style.cssText = 'position:absolute;left:50%;bottom:84px;transform:translateX(-50%);z-index:80;display:flex;gap:12px;align-items:center;padding:10px 14px;font-size:20px';
  $('#stage').append(bar);
  function show() {
    const q = bank[i];
    const kind = { R1: 'r1', R2: 'r2', R3A: 'r3', R3B: 'r3', R3C: 'r3', RES: 'tb' }[q.pool];
    const stage = { R3A: 'A', R3B: 'B', R3C: 'C' }[q.pool] || null;
    const teams = kind === 'r3' || kind === 'tb' ? ['10A', '11'] : ['10A'];
    const ans = kind === 'r1' ? 60 : kind === 'r2' ? 90 : kind === 'tb' ? 60 : { A: 30, B: 120, C: 180 }[stage];
    const pts = kind === 'r1' ? 10 : kind === 'r2' ? 20 : kind === 'tb' ? 0 : { A: 10, B: 20, C: 30 }[stage];
    const now = Date.now();
    const results = Object.fromEntries(teams.map((t, k) => [t, { correct: k === 0, points: k === 0 ? pts : 0, answered: true }]));
    v = { room: 'PREVIEW', mode: 'full', timing: 'full', sound: false, phase: rev ? 'reveal' : 'question', seq: i * 2 + (rev ? 1 : 0), phaseStart: now, phaseDur: ans * 1000, phaseEnd: now + ans * 1000, paused: false, remaining: null, round: kind === 'r1' ? 1 : kind === 'r2' ? 2 : 3, stage,
      teams: TEAMS.map((t) => ({ ...t, alive: true, connected: true, ready: true, score: 0, dp: true })), ranking: [], doublePoints: true,
      r1: { idx: 0, total: 35, left: {} }, r2: { idx: 0, total: 24, boxes: [] }, r3: { finalists: ['10A', '11'], stage, idx: 0, total: { A: 10, B: 5, C: 1 }[stage] || 1 }, cut: null,
      cur: { kind, team: '10A', teams, points: pts, answerSec: ans, cat: q.cat, box: kind === 'r2' ? 7 : null, dpUsed: {}, answered: [], allIn: false, replaced: 0, stage, turn: 0, tbNo: 1, format: q.format, qEnd: now + ans * 1000,
        q: publicQuestion(q, q.clues ? q.clues.length : null), reveal: rev ? { answer: q.answer, answerText: answerText(q, q.answer), explain: q.explain, results, answers: { [teams[0]]: answerText(q, q.answer) } } : null } };
    document.body.dataset.theme = themeFor(v);
    $('#stageLabel').textContent = `PREVIEW · ${q.id} · ${POOL[q.pool]}`;
    sceneKey = 'question:preview';
    const el = document.createElement('div'); el.className = 'scene';
    el.innerHTML = rev ? revealHtml(v) : questionHtml(v);
    $('#scene').innerHTML = ''; $('#scene').append(el); sceneEl = el;
    if (!rev && q.clues) { const box = $('#clues', el); if (box) box.innerHTML = cluesHtml(v.cur.q); }
    if (!rev) { const st = $('#qstatus', el); if (st) st.innerHTML = statusHtml(v); }
    bar.innerHTML = `<button class="btn" data-a="-1">${icon('back')}</button><b class="num">${i + 1} / ${bank.length}</b><button class="btn" data-a="1">${icon('arrow')}</button><button class="btn ${rev ? 'btn-gold' : 'btn-aqua'}" data-a="r">${rev ? 'Show question' : 'Reveal answer'}</button><a class="btn" href="board.html">${icon('x')} Exit</a>`;
    $$('[data-a]', bar).forEach((b) => (b.onclick = () => go(b.dataset.a)));
  }
  function go(a) { if (a === 'r') rev = !rev; else { i = (i + +a + bank.length) % bank.length; rev = false; } show(); }
  addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go('1'); if (e.key === 'ArrowLeft') go('-1'); if (e.key === ' ') { e.preventDefault(); go('r'); } });
  window.SQ_PREVIEW = { count: bank.length, go(n, r) { i = n; rev = !!r; show(); }, scene(name, extra) { show(); v = { ...v, ...extra }; document.body.dataset.theme = themeFor(v); art(); mount(name); }, sounds(on) { setEnabled(on); }, overflow() { const m = $('#qmain') || $('.rv'); const sc = $('.qscene'); return { main: m ? m.scrollHeight - m.clientHeight : 0, scene: sc ? sc.scrollHeight - sc.clientHeight : 0 }; } };
  loop();
  show();
}
