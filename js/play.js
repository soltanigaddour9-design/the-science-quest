// Student team phone
import { TEAMS, TEAM, CAT } from './engine/engine.js';
import { ClientNet, LocalClient, deviceId } from './net/peer.js';
import { $, $$, esc, teamBadge, catTag, fmtClock, remaining, progress, toast, confirmBox, keepAwake, themeFor, icon, LETTERS, ROUND_NAME, STAGE_NAME, PHASE_TEXT } from './ui/common.js';
import { TEAM_ICON } from './ui/icons.js';
import { sfx, unlock } from './ui/audio.js';
import { startCosmos, confetti } from './ui/fx.js';

const params = new URLSearchParams(location.search);
let room = (params.get('room') || '').toUpperCase();
let me = null, code = null, net = null, v = null, key = '', draft = {}, submitting = false, lastResultSeq = null;
startCosmos($('canvas.cosmos'), { density: 0.35, maxDpr: 1.25 });
document.addEventListener('pointerdown', () => unlock(), { capture: true, once: true });
const vib = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
const saved = () => { try { return JSON.parse(localStorage.getItem('sq:team:' + room) || 'null'); } catch { return null; } };

function boot() {
  if (params.get('team') && params.get('code')) return join(params.get('team'), params.get('code'));
  const s = room && saved();
  if (s) return join(s.team, s.code);
  joinScreen();
}

// ------------------------------------------------------------------ joining
function joinScreen(err) {
  key = 'join';
  $('#hdr').innerHTML = '';
  $('#main').innerHTML = `<div class="screen">
    <div class="hero"><img src="assets/img/logo.png" alt="" /><h1>THE SCIENCE<br><span class="gold-sheen">QUEST</span></h1><p>AL KIFAH INTERNATIONAL SCHOOLS · GRADES 9–12</p></div>
    ${room ? `<div style="text-align:center"><span class="chip gold">ROOM <b class="num">${esc(room)}</b></span></div>` : `<div><div class="lbl">Room code (on the smartboard)</div><input class="field num" id="room" maxlength="5" placeholder="ABCDE" style="text-transform:uppercase;letter-spacing:.3em;text-align:center;margin-top:6px" /></div>`}
    ${err ? `<div class="chip coral" style="justify-self:center">${esc(err)}</div>` : ''}
    <div class="lbl" style="text-align:center">Choose your team</div>
    <div class="tgrid">${TEAMS.map((t, i) => `<button class="ttile" data-t="${t.id}" style="--tc:${t.color};animation-delay:${i * 0.05}s"><span class="emb">${icon(TEAM_ICON[t.id])}</span>${t.name}</button>`).join('')}</div>
    <p style="text-align:center;color:var(--slate);font-size:13px;margin:0">One phone per team. Your teacher gives each team a private 4-digit code.</p></div>`;
  $$('.ttile').forEach((b) => b.addEventListener('click', () => {
    if (!room) { room = ($('#room').value || '').trim().toUpperCase(); if (room.length !== 5) return toast('Enter the 5-letter room code from the smartboard', 'err'); }
    vib(15); codeScreen(b.dataset.t);
  }));
}

function codeScreen(team, err) {
  key = 'code';
  let digits = '';
  const t = TEAM[team];
  const draw = (bad) => {
    $('#cb').innerHTML = [0, 1, 2, 3].map((i) => `<span class="${digits[i] ? 'f' : ''}">${digits[i] ? '•' : ''}</span>`).join('');
    $('#cb').classList.toggle('err', !!bad);
  };
  $('#main').innerHTML = `<div class="screen">
    <button class="btn" id="back" style="justify-self:start;padding:.5em .9em">${icon('back')} Teams</button>
    <div class="state-card glass" style="--tc:${t.color}"><div class="emb">${icon(TEAM_ICON[team])}</div><h2>${t.name}</h2><p>Enter your team’s private access code</p></div>
    <div class="codebox" id="cb"></div>
    ${err ? `<div class="chip coral" style="justify-self:center">${esc(err)}</div>` : ''}
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, '⌫'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}</div></div>`;
  draw(!!err);
  $('#back').onclick = () => joinScreen();
  $$('.keypad button').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k; vib(8);
    if (k === 'C') digits = ''; else if (k === '⌫') digits = digits.slice(0, -1); else if (digits.length < 4) digits += k;
    draw();
    if (digits.length === 4) setTimeout(() => join(team, digits), 150);
  }));
}

function join(team, c) {
  me = team; code = c;
  $('#main').innerHTML = `<div class="screen"><div class="state-card glass" style="--tc:${TEAM[team].color}"><div class="emb">${icon(TEAM_ICON[team])}</div><h2>Connecting…</h2><p>Room ${esc(room)} · ${TEAM[team].name}</p></div></div>`;
  key = 'connecting';
  net && net.stop();
  const parentHost = params.has('local') && window.parent && window.parent.SQ_HOST;
  if (parentHost) {
    net = new LocalClient({ app: parentHost, role: 'team', team, onView, onStatus: status });
  } else {
    net = new ClientNet({ room, hello: { role: 'team', team, code: c, device: deviceId() }, onView, onStatus: status,
      onWelcome() { try { localStorage.setItem('sq:team:' + room, JSON.stringify({ team, code: c })); } catch {} vib([30, 40, 30]); keepAwake(); },
      onDenied(reason) { net.stop(); try { localStorage.removeItem('sq:team:' + room); } catch {} codeScreen(team, reason); },
      onKicked(reason) { $('#main').innerHTML = `<div class="screen"><div class="state-card glass"><h2>Signed out</h2><p>${esc(reason)}</p><button class="btn btn-gold big-btn" id="rj">Sign in again on this phone</button></div></div>`; $('#rj').onclick = () => join(team, c); key = 'kicked'; } });
  }
  net.connect();
  loop();
}

function status(s) {
  const ok = s === 'connected';
  $('#hdr').innerHTML = me ? `${teamBadge(me, { name: false })}<span class="netdot" style="color:${ok ? 'var(--mint)' : 'var(--coral)'}"><i class="dot ${ok ? '' : 'live-dot'}"></i></span>` : '';
  let b = $('.conn-banner');
  if (!ok && key !== 'connecting' && key !== 'join' && key !== 'code') {
    if (!b) { b = document.createElement('div'); b.className = 'conn-banner'; document.body.append(b); }
    b.innerHTML = `${icon('wifi')} ${s === 'host-offline' ? 'Waiting for the smartboard…' : 'Reconnecting… your team stays signed in.'}`;
  } else if (b) b.remove();
}

// ------------------------------------------------------------------ view → screen
function onView(view) {
  const pv = v; v = view;
  document.body.dataset.theme = themeFor(v);
  status(net.status || 'connected');
  const k = screenKey();
  if (k !== key) { key = k; render(); }
  else patch(pv);
  overlay();
  if (v.cur && v.cur.reveal && lastResultSeq !== v.seq && v.cur.teams.includes(me) && v.phase === 'reveal') {
    lastResultSeq = v.seq;
    const r = v.cur.reveal.results[me];
    if (r) { if (r.correct) { sfx.correct(); vib([40, 40, 80]); confetti($('canvas.confetti'), { count: 90, duration: 3000, origin: { x: 0.5, y: 1 } }); } else { sfx.wrong(); vib(220); } }
  }
}

function screenKey() {
  const c = v.cur, p = v.phase;
  const mine = v.me || {};
  if (['question', 'grace'].includes(p)) return `q:${c.q && c.q.id}:${mine.answer ? 'L' : ''}:${mine.active}`;
  if (p === 'box_pick') return `box:${v.seq}:${mine.canPick}`;
  const t = v.teams.find((x) => x.id === me) || {};
  return `${p}:${v.seq}:${t.ready}:${mine.canDP}:${c && c.dpUsed && c.dpUsed[me]}:${t.alive}`;
}

function myTeam() { return v.teams.find((x) => x.id === me); }
function card(html, tc) { return `<div class="state-card glass" style="--tc:${tc || TEAM[me].color}">${html}</div>`; }
function emb(id = me) { return `<div class="emb" style="--tc:${TEAM[id].color}">${icon(TEAM_ICON[id])}</div>`; }
function dpBlock() {
  const c = v.cur, mine = v.me || {};
  if (!v.doublePoints || !c || !['r1', 'r2'].includes(c.kind) || c.team !== me) return '';
  if (c.dpUsed && c.dpUsed[me]) return `<div class="dp-on">${icon('bolt')} DOUBLE POINTS ACTIVE · this question is worth ${c.points * 2}</div>`;
  if (mine.canDP) return `<button class="dp-btn" id="dp">${icon('bolt')} USE DOUBLE POINTS ×2</button><p style="margin:0;text-align:center;color:var(--slate);font-size:13px">Once per round. Choose before you see the question.</p>`;
  return myTeam().dp === false ? '<p style="text-align:center;color:var(--slate);font-size:13px;margin:0">Double Points already used this round.</p>' : '';
}
function bindDP() {
  const b = $('#dp'); if (!b) return;
  b.onclick = async () => {
    const ok = await confirmBox({ title: 'Use Double Points?', text: `If your answer is correct you earn ${v.cur.points * 2} points instead of ${v.cur.points}. A wrong answer still loses nothing. You can use it only once in this round.`, ok: 'Activate ×2' });
    if (!ok) return;
    const r = await net.act({ type: 'dp' });
    if (r.ok) { vib([30, 30, 60]); sfx.sparkle(); } else toast(r.error, 'err');
  };
}

function render() {
  const p = v.phase, c = v.cur, mine = v.me || {}, t = myTeam();
  const main = $('#main');
  let h = '';
  removeLockbar();
  if (!t) return;
  if (!t.alive && v.round >= 1 && !['aw_winner', 'aw_board', 'ended'].includes(p)) {
    h = card(`${emb()}<h2>Thank you, ${t.name}!</h2><p>Your team finished in Round ${t.eliminatedIn}. Keep watching the smartboard: the quest continues.</p>`);
    h += spectateBlock();
  } else if (p === 'lobby' || p.startsWith('op_')) {
    if (!t.ready) h = card(`${emb()}<h2>${t.name}</h2><p>You’re signed in. When your team is together, tap the button.</p><button class="ready-btn" id="ready">I’M READY</button>`);
    else h = card(`${emb()}<h2>Ready!</h2><p>${p === 'op_ready' ? 'Waiting for the other teams…' : 'Watch the smartboard. The opening ceremony is starting.'}</p><div class="chip mint">${icon('check')} READY</div>`);
    h += `<div class="glass" style="padding:16px;display:grid;gap:10px"><div class="lbl">Tonight’s quest</div>${[1, 2, 3].map((r) => `<div style="display:flex;gap:10px;align-items:center;font-weight:700">${icon(['wheel', 'cube', 'swords'][r - 1])} Round ${r} · ${ROUND_NAME[r]}</div>`).join('')}</div>`;
  } else if (p === 'round_intro') {
    h = card(`<div class="lbl">Round ${v.round} of 3</div><h2>${ROUND_NAME[v.round]}</h2><p>${v.round === 1 ? '5 questions per team · 60 s · 10 points · Top 4 advance' : '6 boxes per team · 90 s · 20 points · Top 2 advance'}</p>${v.doublePoints ? `<div class="chip gold">${icon('bolt')} Double Points ${t.dp ? 'available' : 'used'}</div>` : ''}`);
  } else if (['turn', 'spin_wait', 'spinning', 'category', 'box_open', 'get_ready'].includes(p) && c && ['r1', 'r2'].includes(c.kind)) {
    if (c.team === me) {
      const sub = { turn: v.round === 1 ? 'The teacher will spin the wheel.' : 'Choose a mystery box next.', spin_wait: 'Waiting for the wheel…', spinning: 'The wheel is spinning…', category: `Category: ${c.cat && CAT[c.cat] ? CAT[c.cat].name : ''}`, box_open: `Opening box ${String(c.box).padStart(2, '0')}…`, get_ready: 'Get ready! The question is coming.' }[p];
      h = card(`${emb()}<div class="yourturn">YOUR TURN</div><p>${sub}</p>${c.cat && ['category', 'box_open', 'get_ready'].includes(p) ? catTag(c.cat, false) : ''}`);
      h += dpBlock();
    } else h = card(`${emb(c.team)}<h2>${TEAM[c.team].name}</h2><p>is playing now. Watch the smartboard!</p>`, TEAM[c.team].color) + scoreMini();
  } else if (p === 'box_pick') {
    if (mine.canPick) {
      h = `<div class="yourturn" style="text-align:center">PICK A BOX</div><div class="qtimer"><span>${icon('timer')}</span><span class="bar"><i id="pbar"></i></span><span class="t" data-clock>--:--</span></div>
        <div class="boxgrid">${v.r2.boxes.map((b) => `<button data-n="${b.n}" ${b.opened ? 'disabled' : ''}>${String(b.n).padStart(2, '0')}</button>`).join('')}</div>${dpBlock()}`;
    } else h = card(`${emb(c.team)}<h2>${TEAM[c.team].name}</h2><p>is choosing a mystery box…</p>`, TEAM[c.team].color);
  } else if (['get_ready'].includes(p) && c) {
    const inIt = c.teams.includes(me);
    h = card(`<div class="lbl">${c.kind === 'tb' ? 'Sudden death' : c.kind === 'r3' ? `Stage ${c.stage} · ${STAGE_NAME[c.stage]}` : ''}</div><h2 style="font-size:58px">GET READY</h2><p>${inIt ? 'Your team answers this question.' : 'Watch the smartboard.'}</p>${c.cat ? catTag(c.cat, false) : ''}`);
  } else if (p === 'countdown') {
    h = `<div class="big-num" id="cd">3</div><p style="text-align:center;color:var(--slate)">${c && c.teams.includes(me) ? 'Question incoming…' : 'Watch the smartboard'}</p>`;
  } else if (['question', 'grace'].includes(p)) {
    h = mine.active ? answerScreen() : spectateBlock(true);
  } else if (['reveal', 'leaderboard', 'tb_result'].includes(p) && c) {
    h = resultScreen();
  } else if (['round_results', 'final_results', 'qualify'].includes(p)) {
    const cut = v.cut;
    const status = cut.sure.includes(me) || (cut.decided || []).includes(me) ? 'q' : cut.group.includes(me) ? 't' : (v.qualified[cut.round] || []).includes(me) ? 'q' : t.alive && p !== 'qualify' ? 'e' : 'e';
    const msg = { q: [cut.round === 3 ? 'CHAMPIONS!' : 'QUALIFIED!', cut.round === 1 ? 'You’re into Round 2: Mystery Box.' : cut.round === 2 ? 'You’re into the Final Battle!' : 'You won the Final Battle!'], t: ['SUDDEN DEATH', 'Equal scores at the line. Get ready for a tiebreaker question.'], e: ['Well played', 'Your team’s quest ends here. Thank you for competing!'] }[status];
    h = card(`${emb()}<h2 style="color:${status === 'q' ? 'var(--mint)' : status === 't' ? 'var(--crimson)' : 'var(--ivory)'}">${msg[0]}</h2><p>${msg[1]}</p>`) + scoreMini();
  } else if (p === 'tb_intro' || p === 'tb_manual') {
    const inIt = v.cut && v.cut.group.includes(me);
    h = card(`<h2 style="color:var(--crimson)">SUDDEN DEATH</h2><p>${inIt ? 'Your team is fighting for a place. Same question, same time. Correct answers survive.' : 'Tied teams are battling for a place. Watch the smartboard!'}</p>`);
  } else if (p === 'break') {
    h = card(`<h2>Break</h2><div class="big-num" style="font-size:70px" data-clock>--:--</div><p>Stretch, drink some water, and take a breath. Finalists: ${v.qualified[2].map((x) => TEAM[x].name).join(' vs ')}</p>`, '#2dd4bf');
  } else if (p === 'versus' || p === 'stage_intro') {
    const f = v.r3.finalists;
    h = card(`<div class="lbl">Final Battle</div><h2>${TEAM[f[0]].name}<br><span style="color:var(--brass)">VS</span><br>${TEAM[f[1]].name}</h2>${p === 'stage_intro' ? `<p>Stage ${v.stage}: ${STAGE_NAME[v.stage]}</p>` : ''}`);
  } else if (p.startsWith('aw_') || p === 'ended') {
    const st = v.standings || [];
    const mineSt = st.find((x) => x.team === me);
    h = p === 'aw_drumroll' ? card('<h2>And the champion is…</h2><p>Eyes on the smartboard!</p>') : card(`${emb()}<h2>${v.winner === me ? 'CHAMPIONS!' : mineSt ? `Place ${mineSt.place}` : 'Thank you!'}</h2><p>${v.winner ? `Winner: ${TEAM[v.winner].name}` : 'The competition has ended.'}</p>`);
    if (v.winner === me && p !== 'aw_drumroll') setTimeout(() => confetti($('canvas.confetti'), { count: 200 }), 300);
    if (st.length && p !== 'aw_drumroll') h += `<div class="rank-list">${st.map((x) => `<div class="rank-row ${x.team === me ? 'me' : ''}" style="--tc:${TEAM[x.team].color}"><span class="rk">${x.place}</span>${teamBadge(x.team)}<span></span></div>`).join('')}</div>`;
  } else {
    h = card(`<h2>${esc(PHASE_TEXT[p] || 'Watch the smartboard')}</h2><p>Stay with your team.</p>`);
  }
  main.innerHTML = `<div class="screen">${h}</div>`;
  const rb = $('#ready');
  if (rb) rb.onclick = async () => { vib(40); rb.disabled = true; const r = await net.act({ type: 'ready' }); if (!r.ok) { toast(r.error, 'err'); rb.disabled = false; } else sfx.locked(); };
  bindDP();
  $$('.boxgrid button').forEach((b) => b.addEventListener('click', async () => {
    $$('.boxgrid button').forEach((x) => x.classList.toggle('sel', x === b)); vib(20);
    const ok = await confirmBox({ title: `Open box ${b.textContent}?`, text: 'Your team’s choice is final.', ok: 'Open it' });
    if (!ok) return b.classList.remove('sel');
    const r = await net.act({ type: 'pick', box: +b.dataset.n });
    if (!r.ok) toast(r.error, 'err'); else vib([40, 30, 40]);
  }));
  if (['question', 'grace'].includes(p) && mine.active && !mine.answer) bindAnswer();
}

function patch() {
  const c = v.cur;
  if (['question', 'grace'].includes(v.phase) && c && c.q && c.q.clues) {
    const box = $('#clues');
    if (box && box.dataset.n !== String(c.q.clues.length)) { box.dataset.n = c.q.clues.length; box.innerHTML = cluesHtml(c.q); vib(25); }
  }
  if (v.phase === 'op_ready' || v.phase === 'lobby') {/* static */}
}

function scoreMini() {
  if (!v.ranking || !v.ranking.length) return '';
  return `<div class="rank-list">${v.ranking.map((r) => `<div class="rank-row ${r.team === me ? 'me' : ''}" style="--tc:${TEAM[r.team].color}"><span class="rk">${r.rank}</span>${teamBadge(r.team)}<span class="sc">${r.score}</span></div>`).join('')}</div>`;
}

function cluesHtml(q) {
  return Array.from({ length: q.clueCount }, (_, i) => i < q.clues.length ? `<div class="clue-ph"><span class="n">${i + 1}</span><span>${esc(q.clues[i])}</span></div>` : `<div class="clue-ph locked"><span class="n">${i + 1}</span><span>Next clue soon…</span></div>`).join('');
}

function figThumb(q) {
  return q.figure ? `<div class="thumb" id="thumb">${q.figure}<span class="zoom">${icon('zoom')} Enlarge</span></div>` : '';
}

function questionCard(q, c) {
  const header = `<div class="meta">${c.cat ? catTag(c.cat) : ''}<span class="chip gold">${esc(q.format)}</span>${c.kind !== 'tb' ? `<span class="chip">${c.dpUsed && c.dpUsed[me] ? c.points * 2 : c.points} pts</span>` : ''}</div>`;
  let body = '';
  if (q.clues) body = `<div class="choices" id="clues" data-n="${q.clues.length}">${cluesHtml(q)}</div>`;
  else if (q.type === 'blank') body = `<p class="prompt">${esc(q.sentence).replace('___', '<b style="color:var(--brass)">_____</b>')}</p>`;
  else if (q.type === 'tf') body = `<p class="prompt">“${esc(q.statement)}”</p>`;
  else body = `<p class="prompt">${esc(q.prompt)}</p>`;
  return `<div class="glass qcard">${header}${body}${q.info ? `<div class="info">${esc(q.info)}</div>` : ''}${figThumb(q)}</div>`;
}

function timerBar() { return `<div class="qtimer" id="qt"><span>${icon('timer')}</span><span class="bar"><i id="qbar"></i></span><span class="t" data-clock>--:--</span></div>`; }

function answerScreen() {
  const c = v.cur, q = c.q, mine = v.me;
  let h = timerBar() + questionCard(q, c);
  if (mine.answer) {
    h += `<div class="receipt"><b>${icon('lock')} Answer locked</b><span>Receipt ${esc(mine.answer.receipt)}</span><span>${esc(answerLabel(q, mine.answer.ans))}</span></div><p style="text-align:center;color:var(--slate);margin:0">Locked answers cannot be changed. Watch the smartboard for the reveal.</p>`;
    return h;
  }
  const d = draft[q.id] ?? null;
  if (q.type === 'mcq' || q.type === 'blank') h += `<div class="choices">${q.options.map((o, i) => `<button class="choice ${d === i ? 'sel' : ''}" data-i="${i}"><span class="L">${LETTERS[i]}</span><span>${esc(o)}</span></button>`).join('')}</div>`;
  else if (q.type === 'tf') {
    const dd = d || {};
    h += `<div class="lbl">Step 1 · True or false?</div><div class="tfrow"><button class="choice ${dd.tf === true ? 'sel' : ''}" data-tf="1">TRUE</button><button class="choice ${dd.tf === false ? 'sel' : ''}" data-tf="0">FALSE</button></div>
      <div class="lbl">Step 2 · Choose the justification</div><div class="choices">${q.justifications.map((o, i) => `<button class="choice ${dd.j === i ? 'sel' : ''}" data-j="${i}"><span class="L">${LETTERS[i]}</span><span>${esc(o)}</span></button>`).join('')}</div>`;
  } else if (q.type === 'numeric') {
    h += `<div class="numdisp"><span id="nd">${esc(d || '') || '<span style="opacity:.35">0</span>'}</span>${q.unit ? `<span class="u">${esc(q.unit)}</span>` : ''}</div><div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => `<button data-nk="${k}">${k}</button>`).join('')}</div><button class="btn" data-nk="-" style="justify-self:center">± negative</button>`;
  } else if (q.type === 'match') {
    const dd = d || [];
    h += `<div class="glass" style="padding:12px"><div class="rightlist">${q.right.map((r, i) => `<div><b>${LETTERS[i]}</b>${esc(r)}</div>`).join('')}</div></div>${q.left.map((l, i) => `<div class="matchrow"><span class="k">${i + 1}. ${esc(l)}</span><div class="opts">${q.right.map((_, j) => `<button data-mi="${i}" data-mj="${j}" class="${dd[i] === j ? 'sel' : ''}">${LETTERS[j]}</button>`).join('')}</div></div>`).join('')}`;
  }
  if (q.clues) h = h.replace('<div class="choices">', '<div class="lbl">Your answer</div><div class="choices">');
  return h;
}

function answerLabel(q, a) {
  if (a == null) return '';
  if (q.type === 'mcq' || q.type === 'blank') return `${LETTERS[a]} · ${q.options[a]}`;
  if (q.type === 'tf') return `${a.tf ? 'True' : 'False'} · justification ${LETTERS[a.j]}`;
  if (q.type === 'numeric') return `${a} ${q.unit || ''}`;
  if (q.type === 'match') return a.map((x, i) => `${i + 1}→${LETTERS[x]}`).join('  ');
  return '';
}

function complete(q, d) {
  if (d == null) return false;
  if (q.type === 'mcq' || q.type === 'blank') return Number.isInteger(d);
  if (q.type === 'tf') return typeof d.tf === 'boolean' && Number.isInteger(d.j);
  if (q.type === 'numeric') return /^-?\d*\.?\d+$/.test(String(d));
  if (q.type === 'match') return d.length === q.left.length && d.every((x) => Number.isInteger(x));
  return false;
}

function bindAnswer() {
  const q = v.cur.q;
  const set = (val) => { draft[q.id] = val; vib(10); key = ''; const y = scrollY; render(); scrollTo(0, y); };
  $$('[data-i]').forEach((b) => (b.onclick = () => set(+b.dataset.i)));
  $$('[data-tf]').forEach((b) => (b.onclick = () => set({ ...(draft[q.id] || {}), tf: b.dataset.tf === '1' })));
  $$('[data-j]').forEach((b) => (b.onclick = () => set({ ...(draft[q.id] || {}), j: +b.dataset.j })));
  $$('[data-mi]').forEach((b) => (b.onclick = () => { const a = (draft[q.id] || Array(q.left.length).fill(null)).slice(); a[+b.dataset.mi] = +b.dataset.mj; set(a); }));
  $$('[data-nk]').forEach((b) => (b.onclick = () => {
    let s = String(draft[q.id] || ''); const k = b.dataset.nk;
    if (k === '⌫') s = s.slice(0, -1); else if (k === '-') s = s.startsWith('-') ? s.slice(1) : '-' + s; else if (k === '.') { if (!s.includes('.')) s = (s || '0') + '.'; } else if (s.replace(/[-.]/g, '').length < 9) s += k;
    set(s);
  }));
  const th = $('#thumb');
  if (th) th.onclick = () => openFigure(q.figure);
  // sticky lock bar
  const bar = document.createElement('div');
  bar.className = 'lockbar';
  const ready = complete(q, draft[q.id]);
  bar.innerHTML = `<button class="btn ${ready ? 'btn-gold' : ''}" id="lock" ${ready ? '' : 'disabled'}>${icon('lock')} ${ready ? 'LOCK ANSWER' : q.type === 'tf' ? 'Choose true/false AND a justification' : 'Select your answer'}</button>`;
  document.body.append(bar);
  $('#lock').onclick = async () => {
    if (submitting) return;
    const ok = await confirmBox({ title: 'Lock this answer?', text: `${answerLabel(q, draft[q.id])}. Once locked it cannot be changed.`, ok: 'Lock it' });
    if (!ok) return;
    submitting = true;
    $('#lock').disabled = true; $('#lock').textContent = 'Sending…';
    const r = await net.act({ type: 'submit', qid: q.id, answer: q.type === 'numeric' ? String(draft[q.id]) : draft[q.id] });
    submitting = false;
    if (r.ok) { sfx.locked(); vib([40, 30, 40]); }
    else { toast(r.error, 'err'); key = ''; render(); }
  };
}
function removeLockbar() { $$('.lockbar').forEach((b) => b.remove()); }

function openFigure(svg) {
  const d = document.createElement('div');
  d.className = 'figfull';
  d.innerHTML = `<button class="btn btn-gold close">${icon('x')} Close</button><div class="inner">${svg}</div>`;
  document.body.append(d);
  $('.close', d).onclick = () => d.remove();
}

function spectateBlock(question) {
  const c = v.cur;
  if (!c || !c.q || !question) return '';
  return `<div class="spectate">${timerBar()}<div class="lbl" style="text-align:center;margin:6px 0">${c.teams.map((t) => TEAM[t].name).join(' & ')} ${c.teams.length > 1 ? 'are' : 'is'} answering</div>${questionCard(c.q, c)}${c.q.options && !c.q.clues ? `<div class="choices">${c.q.options.map((o, i) => `<div class="choice"><span class="L">${LETTERS[i]}</span><span>${esc(o)}</span></div>`).join('')}</div>` : ''}</div>`;
}

function resultScreen() {
  const c = v.cur, r = c.reveal;
  if (!r) return card('<h2>Watch the smartboard</h2>');
  const inIt = c.teams.includes(me);
  let h = '';
  if (inIt) {
    const x = r.results[me] || {};
    h += `<div class="verdict-ph ${x.correct ? 'ok' : 'bad'}">${icon(x.correct ? 'check' : 'x')}<b>${x.correct ? 'CORRECT!' : x.answered ? 'NOT THIS TIME' : 'NO ANSWER'}</b>${c.kind !== 'tb' ? `<span class="pts">+${x.points || 0} points</span>` : ''}</div>`;
    if (c.kind === 'tb' && r.tbOutcome) {
      const o = r.tbOutcome;
      h += card(`<h2>${o.advanced.includes(me) ? 'YOU ADVANCE!' : o.out.includes(me) ? 'Eliminated' : 'Still tied: next question'}</h2>`);
    }
  } else h += card(`<p>${c.teams.map((t) => `${TEAM[t].name}: <b style="color:${r.results[t] && r.results[t].correct ? 'var(--mint)' : 'var(--coral)'}">${r.results[t] && r.results[t].correct ? 'correct' : 'incorrect'}</b>`).join('<br>')}</p>`);
  h += `<div class="glass" style="padding:14px;display:grid;gap:6px"><div class="lbl">Correct answer</div><div style="font-size:20px;font-weight:800;color:var(--mint)">${esc(r.answerText)}</div>${inIt && r.answers[me] ? `<div style="font-size:14px;color:var(--slate)">Your answer: ${esc(r.answers[me])}</div>` : ''}</div>`;
  h += `<div class="explain-ph"><b>WHY</b>${esc(r.explain)}</div>`;
  if (v.phase === 'leaderboard') h += scoreMini();
  return h;
}

function overlay() {
  const o = $('#overlay');
  const html = v.paused ? `<div class="paused-ph"><div>${icon('pause')}<b>PAUSED</b><p style="color:var(--slate)">Timers are frozen. Wait for your teacher.</p></div></div>` : '';
  if (o.dataset.h !== html) { o.innerHTML = html; o.dataset.h = html; }
}

let looping = false;
function loop() {
  if (looping) return; looping = true;
  const f = () => {
    requestAnimationFrame(f);
    if (v) try {
      const rem = remaining(v, net);
      $$('[data-clock]').forEach((el) => (el.textContent = fmtClock(rem)));
      const qt = $('#qt');
      if (qt && v.cur && v.phase === 'question') {
        const total = v.cur.answerSec * 1000, r = Math.min(rem ?? 0, total);
        $('#qbar').style.width = (r / total) * 100 + '%';
        qt.classList.toggle('low', r < 10000);
      } else if (qt && v.phase === 'grace') { $('[data-clock]', qt).textContent = 'LOCKING'; $('#qbar').style.width = '0%'; }
      const pb = $('#pbar'); if (pb && v.phaseDur) pb.style.width = (1 - progress(v, net)) * 100 + '%';
      const cd = $('#cd'); if (cd) cd.textContent = Math.max(1, Math.ceil((rem ?? 0) / 1000));
    } catch (e) { if (!window.__sqLoopErr) { window.__sqLoopErr = 1; console.error(e); } }
  };
  requestAnimationFrame(f);
}

boot();
