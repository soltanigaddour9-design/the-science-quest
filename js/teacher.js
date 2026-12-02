// Teacher dashboard: remote control of the smartboard host, or host of the two-phone demo.
import { TEAMS, TEAM } from './engine/engine.js';
import { HostApp, savedGames, store } from './net/hostapp.js';
import { ClientNet, LocalClient, deviceId } from './net/peer.js';
import { $, $$, esc, teamBadge, catTag, fmtClock, remaining, qrSvg, toast, modal, confirmBox, shareLink, keepAwake, stageLabel, urlFor, icon, PHASE_TEXT, ROUND_NAME, LETTERS } from './ui/common.js';
import { TEAM_ICON } from './ui/icons.js';
import { startCosmos } from './ui/fx.js';
import { unlock } from './ui/audio.js';

const params = new URLSearchParams(location.search);
let net = null, app = null, v = null, room = null, pin = null, renderedKey = '';
const ui = { preview: false, open: {} };
startCosmos($('canvas.cosmos'), { density: 0.3, maxDpr: 1.25 });

boot();
async function boot() {
  if (params.get('host')) {
    try {
      app = await HostApp.resume(params.get('host').toUpperCase());
      return startHost();
    } catch (e) { toast(e.message, 'err'); }
  }
  if (params.get('room') && params.get('pin')) return connect(params.get('room').toUpperCase(), params.get('pin'));
  const s = (() => { try { return JSON.parse(localStorage.getItem('sq:teacher') || 'null'); } catch { return null; } })();
  setup(s);
}

// ------------------------------------------------------------------ setup
function setup(last) {
  const saved = savedGames().filter((g) => g.hostKind === 'teacher' && g.phase !== 'ended').slice(0, 2);
  const o = { scale: 'quick', dp: true, human: '10A' };
  $('#hdr').innerHTML = '';
  $('#main').innerHTML = `<div class="setup-t">
    <div class="glass panel rise"><div class="lbl">Competition day</div><h2 style="margin:0;font-stretch:78%">Connect to the smartboard</h2>
      <p style="margin:0;color:var(--slate);font-size:14px">Scan the teacher QR code shown on the smartboard setup screen, or type the room and PIN.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><input class="field num" id="room" placeholder="ROOM" maxlength="5" style="text-transform:uppercase" value="${esc(last ? last.room : '')}"/><input class="field num" id="pin" placeholder="PIN" inputmode="numeric" maxlength="6" value="${esc(last ? last.pin : '')}"/></div>
      <button class="btn btn-gold" id="conn">${icon('monitor')} Connect</button></div>
    <div class="glass panel rise d2"><div class="lbl">Two-phone demo <span class="demo-badge">DEMO</span></div><h2 style="margin:0;font-stretch:78%">Run everything on this phone</h2>
      <p style="margin:0;color:var(--slate);font-size:14px">This phone becomes the game server and the teacher dashboard (with a live smartboard preview). Your second phone plays one team; the other six teams are simulated.</p>
      <label class="lbl" for="pass">Teacher passphrase</label><input class="field" id="pass" type="password" autocomplete="off" value="${esc(store.get('sq:pass') || '')}" placeholder="Unlocks the question bank" />
      <label class="lbl">Demo length</label><div class="seg" data-k="scale"><button data-v="quick" class="on">Quick tour<small>≈15 min, all 3 rounds</small></button><button data-v="full">Every question<small>Short timers, ≈1 hour</small></button></div>
      <label class="lbl">Second phone plays</label><select class="field" id="human">${TEAMS.map((t) => `<option value="${t.id}" ${t.id === '10A' ? 'selected' : ''}>${t.name}</option>`).join('')}<option value="">Nobody (all simulated)</option></select>
      <label class="lbl">Double Points</label><div class="seg" data-k="dp"><button data-v="1" class="on">On</button><button data-v="0">Off</button></div>
      <div id="err" style="color:var(--coral);min-height:1em;font-size:14px"></div>
      <button class="btn btn-violet" id="demo">${icon('play')} Start demo on this phone</button></div>
    ${saved.length ? `<div class="glass panel"><div class="lbl">Resume a demo</div>${saved.map((g) => `<button class="btn btn-aqua" data-resume="${g.room}">${icon('refresh')} ${g.room} · ${g.round ? 'Round ' + g.round : 'Lobby'}</button>`).join('')}</div>` : ''}
    <a class="btn" href="index.html">${icon('back')} Home</a></div>`;
  $$('.seg').forEach((seg) => seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $$('button', seg).forEach((x) => x.classList.toggle('on', x === b)); o[seg.dataset.k] = seg.dataset.k === 'dp' ? b.dataset.v === '1' : b.dataset.v; }));
  $('#conn').onclick = () => { const r = $('#room').value.trim().toUpperCase(), p = $('#pin').value.trim(); if (r.length !== 5 || p.length !== 6) return toast('Enter the 5-letter room and 6-digit PIN', 'err'); connect(r, p); };
  $$('[data-resume]').forEach((b) => (b.onclick = () => (location.search = '?host=' + b.dataset.resume)));
  $('#demo').onclick = async () => {
    unlock();
    const pass = $('#pass').value.trim(); if (!pass) return ($('#err').textContent = 'Enter the teacher passphrase.');
    $('#demo').disabled = true; $('#demo').textContent = 'Unlocking question bank…';
    try {
      const human = $('#human').value;
      app = await HostApp.create({ pass, kind: 'teacher', settings: { mode: 'demo', timing: 'demo', scale: o.scale, doublePoints: o.dp, bots: TEAMS.map((t) => t.id).filter((t) => t !== human), autoSpinBots: true } });
      store.set('sq:demohuman:' + app.room, human);
      history.replaceState(null, '', '?host=' + app.room + (params.get('peer') ? '&peer=' + params.get('peer') : ''));
      ui.preview = true;
      startHost();
    } catch (e) { $('#err').textContent = e.message; $('#demo').disabled = false; $('#demo').innerHTML = `${icon('play')} Start demo on this phone`; }
  };
}

function startHost() {
  app.start();
  room = app.room;
  keepAwake();
  addEventListener('beforeunload', (e) => { if (v && !['lobby', 'ended'].includes(v.phase)) { e.preventDefault(); e.returnValue = ''; } });
  app.onStatus(() => header());
  net = new LocalClient({ app, role: 'teacher', onView, onStatus: header });
  net.connect();
  tickLoop();
}

function connect(r, p) {
  room = r; pin = p;
  try { localStorage.setItem('sq:teacher', JSON.stringify({ room: r, pin: p })); } catch {}
  $('#main').innerHTML = `<div class="stack"><div class="glass panel"><h2 style="margin:0">Connecting to ${esc(r)}…</h2><p style="color:var(--slate);margin:0">Make sure the smartboard is showing the competition.</p></div></div>`;
  net = new ClientNet({ room: r, hello: { role: 'teacher', pin: p, device: deviceId() }, onView, onStatus: header,
    onDenied(reason) { net.stop(); toast(reason, 'err'); setup({ room: r, pin: '' }); } });
  net.connect();
  keepAwake();
  tickLoop();
}

function header() {
  const s = net ? net.status : '';
  const hostS = app ? app.net.status : null;
  const ok = s === 'connected' && (!app || hostS === 'online');
  const c = app ? app.net.counts() : null;
  $('#hdr').innerHTML = `${v && v.mode === 'demo' ? '<span class="demo-badge">DEMO</span>' : ''}<span class="chip" style="font-size:12px">${esc(room || '')}</span><span class="netdot" style="color:${ok ? 'var(--mint)' : 'var(--coral)'}"><i class="dot ${ok ? '' : 'live-dot'}"></i>${app ? (hostS === 'online' ? ` ${c.team + c.display} linked` : ' offline') : ok ? '' : ' reconnecting'}</span>`;
}

// ------------------------------------------------------------------ dashboard
function onView(view) {
  v = view;
  header();
  const key = `${v.phase}:${v.seq}:${v.paused}:${v.sound}:${JSON.stringify(v.teams.map((t) => [t.ready, t.connected, t.alive]))}:${v.cur ? v.cur.answered.length + ':' + JSON.stringify(v.cur.dpUsed) : ''}:${v.doublePoints}`;
  if (key === renderedKey) return;
  renderedKey = key;
  render();
}

function primary() {
  const p = v.phase;
  if (v.paused) return { label: 'RESUME', icon: 'play', act: 'resume', cls: 'btn-gold' };
  if (p === 'lobby') { const n = v.teams.filter((t) => t.connected).length; return { label: 'START COMPETITION', icon: 'play', act: 'start', cls: 'btn-gold', note: `${n}/7 teams connected. The opening ceremony then runs automatically.` }; }
  if (p === 'op_ready') { const n = v.teams.filter((t) => t.ready || t.bot).length; return { label: n === 7 ? 'STARTING…' : `START ROUND 1 (${n}/7 READY)`, icon: 'play', act: 'start', cls: 'btn-gold', note: 'Starts automatically when all 7 teams tap READY.', confirm: n < 7 ? 'Not every team is ready. Start anyway?' : null }; }
  if (p === 'spin_wait') return { label: 'SPIN THE WHEEL', icon: 'wheel', act: 'spin', cls: 'btn-gold', note: `${TEAM[v.cur.team].name} is waiting.` };
  if (p === 'break') return { label: 'SKIP BREAK → FINAL BATTLE', icon: 'swords', act: 'start', cls: 'btn-aqua', confirm: 'End the break now and start the Final Battle?' };
  if (p === 'tb_manual') return { label: 'DECIDE BELOW', icon: 'flame', act: null, cls: 'idle' };
  if (p === 'aw_board' || p === 'ended') return { label: 'CERTIFICATES & REPORT', icon: 'print', act: 'report', cls: 'btn-gold' };
  return { label: 'RUNNING AUTOMATICALLY', icon: 'sparkle', act: null, cls: 'idle', note: PHASE_TEXT[p] };
}

function teamChip(t) {
  const c = v.cur, active = c && c.teams && c.teams.includes(t.id);
  const st = t.bot ? ['bot', 'SIM'] : !t.connected ? ['off', 'OFFLINE'] : t.ready ? ['ok', 'READY'] : ['conn', 'ONLINE'];
  const sc = t.score != null ? ` · ${t.score}` : '';
  return `<div class="tchip ${st[0]} ${t.alive ? '' : 'out'} ${active ? 'active' : ''}" style="--tc:${t.color}"><span class="emb">${icon(TEAM_ICON[t.id])}</span>${t.id}<span class="s">${st[1]}${sc}</span></div>`;
}

function render() {
  const p = primary(), c = v.cur;
  let q = '';
  if (c && c.q) q = `<div class="qprev">${c.cat ? catTag(c.cat) + ' ' : ''}<b>${esc(c.q.format)}</b><br>${esc((c.q.prompt || c.q.statement || c.q.sentence || '').slice(0, 220))}${c.reveal ? `<div class="ans">Answer: ${esc(c.reveal.answerText)}</div>` : ''}</div>`;
  else if (c && c.cat) q = `<div class="qprev">${catTag(c.cat)} ${esc(c.format || '')}</div>`;
  const who = c ? c.teams.map((t) => `${teamBadge(t)} ${c.answered.includes(t) ? `<span class="chip mint" style="font-size:11px">${icon('lock')} locked</span>` : ''} ${c.dpUsed && c.dpUsed[t] ? '<span class="chip gold" style="font-size:11px">×2</span>' : ''}`).join('<br>') : '';
  ensureLayout();
  const keepY = scrollY;
  $('#dash').innerHTML = `<div class="stack">
    ${app ? `<div class="hostwarn">${icon('info')} This phone is the game server. Keep this page open and the screen on.</div>` : ''}
    <div class="glass panel"><div class="now"><div><div class="lbl">${esc(stageLabel(v) || 'Lobby')}</div><h2>${esc(v.phase === 'lobby' ? 'Waiting for teams' : PHASE_TEXT[v.phase] || '')}</h2>${v.paused ? '<div class="phase" style="color:var(--coral)">PAUSED · all devices frozen</div>' : ''}</div><div class="clock" data-clock>--:--</div></div>
      ${who ? `<div style="display:grid;gap:6px">${who}</div>` : ''}${q}</div>
    <button class="btn primary ${p.cls}" id="primary" ${p.act ? '' : 'disabled'}>${icon(p.icon)} ${p.label}</button>
    ${p.note ? `<div style="text-align:center;color:var(--slate);font-size:13px;margin-top:-4px">${esc(p.note)}</div>` : ''}
    ${v.phase === 'tb_manual' ? manualPanel() : ''}
    <div class="row3">
      <button class="btn" id="pause" ${['lobby', 'ended'].includes(v.phase) ? 'disabled' : ''}>${icon(v.paused ? 'play' : 'pause')}${v.paused ? 'RESUME' : 'PAUSE'}</button>
      <button class="btn" id="emer" ${c && c.q || (c && c.cat && ['category', 'box_open', 'get_ready', 'countdown'].includes(v.phase)) ? '' : 'disabled'}>${icon('siren')}EMERGENCY<br>QUESTION</button>
      <button class="btn ${v.sound ? 'on' : ''}" id="sound">${icon(v.sound ? 'sound' : 'mute')}SOUND ${v.sound ? 'ON' : 'OFF'}</button>
    </div>
    <div class="glass panel"><div class="lbl">Teams · connection · readiness</div><div class="teams7">${v.teams.map(teamChip).join('')}</div>
      <div style="font-size:12px;color:var(--slate)">${v.reserveLeft} reserve questions left · ${v.cancelledCount} replaced</div></div>
    <details class="glass panel" ${ui.open.codes ? 'open' : ''} data-sec="codes"><summary>${icon('lock')} Team access codes <span class="chev">${icon('arrow')}</span></summary>
      <div class="codes">${TEAMS.map((t) => `<div class="code-row">${teamBadge(t.id)}<span class="c">${esc(v.admin.codes[t.id] || '')}</span><button class="btn" data-qr="${t.id}" style="padding:.5em .7em">${icon('qr')}</button></div>`).join('')}</div>
      <button class="btn" id="cards">${icon('print')} Print team cards</button></details>
    <details class="glass panel" ${ui.open.display ? 'open' : ''} data-sec="display"><summary>${icon('monitor')} Display link (any screen) <span class="chev">${icon('arrow')}</span></summary><div class="qrbox">${qrSvg(urlFor('board.html', { room }))}</div><button class="btn" id="shareBoard">${icon('share')} Share display link</button></details>
    ${v.phase === 'lobby' ? `<details class="glass panel" open data-sec="settings"><summary>${icon('bolt')} Settings <span class="chev">${icon('arrow')}</span></summary><div style="display:flex;justify-content:space-between;align-items:center"><span>Double Points (once per team in Rounds 1–2)</span><button class="btn ${v.doublePoints ? 'btn-gold' : ''}" id="dpToggle">${v.doublePoints ? 'ON' : 'OFF'}</button></div><p style="margin:0;font-size:12px;color:var(--slate)">Maximum per team: Round 1 ${v.doublePoints ? '60' : '50'} points · Round 2 ${v.doublePoints ? '140' : '120'} points. Final Battle has no Double Points (maximum 230).</p></details>` : ''}
    ${app ? `<button class="btn" id="backup">${icon('download')} Download backup now</button>` : ''}
    <div class="danger-zone"><button class="btn btn-danger" id="end" ${v.phase === 'ended' ? 'disabled' : ''}>${icon('power')} END COMPETITION</button></div>
  </div>`;
  if (Math.abs(scrollY - keepY) > 1) scrollTo(0, keepY);
  bind(p);
}

function ensureLayout() {
  if ($('#dash')) return;
  $('#main').innerHTML = '<div id="dash"></div><div id="persist" class="stack"></div>';
  if (!app) return;
  const human = store.get('sq:demohuman:' + room);
  const codes = app.engine.s.auth.codes;
  $('#persist').innerHTML = `<details class="glass panel" open><summary>${icon('monitor')} Smartboard preview <span class="chev">${icon('arrow')}</span></summary><div class="preview"><iframe id="pv" src="board.html?embed=1" title="Smartboard preview"></iframe></div><p style="margin:0;font-size:12px;color:var(--slate)">Turn the phone sideways for a bigger view. Open the full board on any screen with the display link.</p></details>
    ${human ? `<details class="glass panel" open><summary>${icon('phone')} Second phone: ${TEAM[human].name} <span class="chev">${icon('arrow')}</span></summary><div class="qrbox">${qrSvg(urlFor('play.html', { room, team: human, code: codes[human] }))}</div><p style="margin:0;font-size:13px;color:var(--slate);text-align:center">Scan with the second phone’s camera, or share the link.</p><button class="btn btn-aqua" id="shareStu">${icon('share')} Share student link</button></details>` : ''}`;
  const ss = $('#shareStu'); if (ss) ss.onclick = () => shareLink(urlFor('play.html', { room, team: human, code: codes[human] }), 'Science Quest team phone');
  const pv = $('#pv');
  document.addEventListener('pointerdown', () => { try { pv.contentWindow.SQ_BOARD && pv.contentWindow.SQ_BOARD.unlock(); } catch {} });
}

function manualPanel() {
  const cut = v.cut;
  return `<div class="glass panel" style="border-color:var(--crimson)"><div class="lbl" style="color:var(--coral)">Reserve questions exhausted</div><p style="margin:0">Choose exactly ${cut.slots} team(s) to advance (for example after an oral question):</p>
    <div class="teams7" id="mteams">${cut.group.map((t) => `<button class="tchip" data-m="${t}" style="--tc:${TEAM[t].color}"><span class="emb">${icon(TEAM_ICON[t])}</span>${t}</button>`).join('')}</div>
    <button class="btn btn-gold" id="decide">Confirm decision</button></div>`;
}

function bind(p) {
  const act = async (a) => { const r = await net.act(a); if (!r.ok) toast(r.error, 'err'); return r; };
  $('#primary').onclick = async () => {
    if (!p.act) return;
    if (p.act === 'report') return openReport();
    if (p.confirm && !(await confirmBox({ title: 'Please confirm', text: p.confirm, ok: 'Yes' }))) return;
    act({ type: p.act });
  };
  $('#pause').onclick = () => act({ type: v.paused ? 'resume' : 'pause' });
  $('#sound').onclick = () => act({ type: 'sound', on: !v.sound });
  $('#emer').onclick = emergency;
  $('#end').onclick = async () => { if (await confirmBox({ title: 'End the competition?', text: 'This stops the competition on every device and shows the final standings. It cannot be undone.', ok: 'End competition', danger: true, typed: 'END' })) act({ type: 'end', confirm: true }); };
  const dp = $('#dpToggle'); if (dp) dp.onclick = () => act({ type: 'settings', doublePoints: !v.doublePoints });
  $$('[data-qr]').forEach((b) => (b.onclick = () => modal(`<h2 style="margin:0 0 6px">${TEAM[b.dataset.qr].name}</h2><p style="color:var(--slate);margin:0 0 10px">Code <b class="num" style="color:var(--brass);font-size:22px">${v.admin.codes[b.dataset.qr]}</b> · show this only to this team</p><div class="qrbox">${qrSvg(urlFor('play.html', { room, team: b.dataset.qr, code: v.admin.codes[b.dataset.qr] }))}</div><button class="btn" data-close style="width:100%;margin-top:12px">Close</button>`)));
  const cards = $('#cards'); if (cards) cards.onclick = () => { try { localStorage.setItem('sq:cards', JSON.stringify({ room, codes: v.admin.codes, base: urlFor('play.html', {}) })); } catch {} window.open('certificates.html?cards=1', '_blank'); };
  const sb = $('#shareBoard'); if (sb) sb.onclick = () => shareLink(urlFor('board.html', { room }), 'Science Quest display');
  const bk = $('#backup'); if (bk) bk.onclick = () => app.downloadBackup();
  $$('details[data-sec]').forEach((d) => d.addEventListener('toggle', () => { ui.open[d.dataset.sec] = d.open; }));
  const mt = $('#mteams');
  if (mt) {
    const sel = new Set();
    $$('[data-m]', mt).forEach((b) => (b.onclick = () => { sel.has(b.dataset.m) ? sel.delete(b.dataset.m) : sel.add(b.dataset.m); b.classList.toggle('ok', sel.has(b.dataset.m)); b.classList.toggle('active', sel.has(b.dataset.m)); }));
    $('#decide').onclick = () => act({ type: 'decide', teams: [...sel] });
  }
}

async function emergency() {
  let reason = null;
  const close = modal(`<h2 style="margin:0 0 4px">${icon('siren')} Emergency question</h2><p style="color:var(--slate);margin:0">The current question is cancelled and replaced with a reserve question of the same category and difficulty where possible. Any points from it are removed and any Double Points used on it are restored.</p>
    <div class="reasons">${[['ambiguous', 'The question is ambiguous'], ['error', 'A scientific error was found'], ['technical', 'A technical problem affected answering'], ['replace', 'Replace the question']].map(([k, l]) => `<button data-r="${k}">${l}</button>`).join('')}</div>
    <div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="doE" disabled>Replace question</button></div>`, {
    onMount(m) {
      $$('[data-r]', m).forEach((b) => (b.onclick = () => { reason = b.dataset.r; $$('[data-r]', m).forEach((x) => x.classList.toggle('on', x === b)); $('#doE', m).disabled = false; }));
      $('#doE', m).onclick = async () => { const r = await net.act({ type: 'emergency', reason }); m.remove(); toast(r.ok ? (r.voided ? r.error : 'Question replaced. The new question starts after GET READY.') : r.error, r.ok ? 'ok' : 'err'); };
    },
  });
}

function openReport() {
  try { localStorage.setItem('sq:report', JSON.stringify(v.report)); } catch {}
  const w = window.open('certificates.html', '_blank');
  if (!w) { if (app) toast('Allow pop-ups to open the certificates page.', 'err'); else location.href = 'certificates.html'; }
}

function tickLoop() {
  const f = () => { if (v) $$('[data-clock]').forEach((el) => (el.textContent = v.phaseEnd == null && !v.paused ? '—' : fmtClock(remaining(v, net)))); requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
