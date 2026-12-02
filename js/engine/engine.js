// THE SCIENCE QUEST: authoritative game engine.
// Pure JavaScript, no DOM. Runs inside the host (smartboard or demo phone) and in Node tests.
// The engine owns every timer, answer, score and transition. Clients only send intents.

export const TEAMS = [
  { id: '9A', name: 'Grade 9A', color: '#38BDF8' },
  { id: '9B', name: 'Grade 9B', color: '#818CF8' },
  { id: '9C', name: 'Grade 9C', color: '#34D399' },
  { id: '10A', name: 'Grade 10A', color: '#FBBF24' },
  { id: '10B', name: 'Grade 10B', color: '#F472B6' },
  { id: '11', name: 'Grade 11', color: '#FB923C' },
  { id: '12', name: 'Grade 12', color: '#F87171' },
];
// Wheel order (clockwise from the top pointer), matching the design guide.
export const CATS = [
  { id: 'bio', name: 'Biology', short: 'Biology', color: '#22C55E' },
  { id: 'chem', name: 'Chemistry', short: 'Chemistry', color: '#A855F7' },
  { id: 'phys', name: 'Physics', short: 'Physics', color: '#0EA5E9' },
  { id: 'earth', name: 'Earth and Space Science', short: 'Earth & Space', color: '#F97316' },
  { id: 'env', name: 'Environmental Science', short: 'Environment', color: '#14B8A6' },
  { id: 'gen', name: 'General Science', short: 'General Science', color: '#EAB308' },
];
export const CAT = Object.fromEntries(CATS.map((c, i) => [c.id, { ...c, index: i }]));
export const TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, t]));

export const TIMINGS = {
  full: {
    opIntro: 40, opTeams: 42, opRules: 80, opCountdown: 10, roundIntro: 30, turn: 3, autoSpinBot: 3, spinning: 6.5, category: 2.5,
    boxPick: 25, boxOpen: 4.5, getReady: 5, countdown: 3, grace: 1.5, earlyLock: 2, reveal: 11, leaderboard: 5,
    roundResults: 25, tbIntro: 8, tbResult: 7, qualify: 20, break: 600, versus: 30, stageIntro: { A: 10, B: 10, C: 15 },
    finalResults: 10, awDrumroll: 8, awWinner: 30, answer: { r1: 60, r2: 90, A: 30, B: 120, C: 180, tb: 60 },
  },
  demo: {
    opIntro: 8, opTeams: 14, opRules: 12, opCountdown: 5, roundIntro: 6, turn: 2, autoSpinBot: 2.5, spinning: 5, category: 2,
    boxPick: 15, boxOpen: 3, getReady: 3, countdown: 3, grace: 1.5, earlyLock: 1.5, reveal: 6, leaderboard: 3,
    roundResults: 8, tbIntro: 4, tbResult: 4, qualify: 6, break: 30, versus: 8, stageIntro: { A: 4, B: 4, C: 5 },
    finalResults: 5, awDrumroll: 4, awWinner: 10, answer: { r1: 20, r2: 25, A: 12, B: 25, C: 30, tb: 20 },
  },
};
export const SCALES = {
  full: { r1PerTeam: 5, r2PerTeam: 6, A: 10, B: 5, C: 1 },
  quick: { r1PerTeam: 1, r2PerTeam: 2, A: 3, B: 2, C: 1 },
};
export const POINTS = { r1: 10, r2: 20, A: 10, B: 20, C: 30 };
export const QUALIFY = { 1: 4, 2: 2, 3: 1 };

const DP_PHASES = { r1: ['turn', 'spin_wait', 'spinning', 'category', 'get_ready'], r2: ['turn', 'box_pick', 'box_open', 'get_ready'] };
const EMERGENCY_PHASES = ['category', 'box_open', 'get_ready', 'countdown', 'question', 'grace', 'reveal', 'leaderboard'];
const Q_VISIBLE = ['question', 'grace', 'reveal', 'leaderboard', 'tb_result'];
const REVEALED = ['reveal', 'leaderboard', 'tb_result'];

// ---------- helpers ----------
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function checkAnswer(q, a) {
  if (a == null) return false;
  switch (q.type) {
    case 'mcq':
    case 'blank':
      return a === q.answer;
    case 'numeric': {
      const x = parseFloat(String(a).replace(/\s/g, '').replace(',', '.'));
      return Number.isFinite(x) && Math.abs(x - q.answer) <= q.tol + 1e-9;
    }
    case 'tf':
      return typeof a === 'object' && a.tf === q.answer.tf && a.j === q.answer.j;
    case 'match':
      return Array.isArray(a) && a.length === q.answer.length && a.every((v, i) => v === q.answer[i]);
    default:
      return false;
  }
}

export function normaliseAnswer(q, a) {
  switch (q.type) {
    case 'mcq':
    case 'blank':
      return Number.isInteger(a) && a >= 0 && a < q.options.length ? a : undefined;
    case 'numeric': {
      const s = String(a ?? '').trim().slice(0, 24);
      const x = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
      return Number.isFinite(x) ? s : undefined;
    }
    case 'tf':
      return a && typeof a.tf === 'boolean' && Number.isInteger(a.j) && a.j >= 0 && a.j < q.justifications.length ? { tf: a.tf, j: a.j } : undefined;
    case 'match':
      return Array.isArray(a) && a.length === q.left.length && a.every((v) => Number.isInteger(v) && v >= 0 && v < q.right.length) ? a.slice() : undefined;
    default:
      return undefined;
  }
}

export function answerText(q, a) {
  if (a == null) return '—';
  switch (q.type) {
    case 'mcq':
    case 'blank':
      return `${'ABCD'[a]} · ${q.options[a]}`;
    case 'numeric':
      return `${a}${q.unit ? ' ' + q.unit : ''}`;
    case 'tf':
      return `${a.tf ? 'True' : 'False'} · ${'ABCD'[a.j]}`;
    case 'match':
      return a.map((v, i) => `${q.left[i]} → ${'ABCD'[v]}`).join(', ');
    default:
      return String(a);
  }
}

export function publicQuestion(q, cluesShown) {
  const p = { id: q.id, cat: q.cat, format: q.format, type: q.type, prompt: q.prompt };
  for (const k of ['info', 'figure', 'sentence', 'options', 'statement', 'justifications', 'left', 'right', 'unit']) if (q[k] != null) p[k] = q[k];
  if (q.clues) {
    p.clueCount = q.clues.length;
    p.clues = q.clues.slice(0, cluesShown == null ? q.clues.length : cluesShown);
  }
  return p;
}

// ---------- engine ----------
export class Engine {
  constructor({ bank, clock, onChange, state, settings = {}, room = 'DEMO', seed }) {
    this.bank = bank;
    this.byId = Object.fromEntries(bank.map((q) => [q.id, q]));
    this.clock = clock || { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h) };
    this.onChange = onChange || (() => {});
    this.timer = null;
    this.presence = {};
    if (state) this.s = state;
    else this.s = this.freshState(room, settings, seed ?? Math.floor(Math.random() * 2 ** 31));
    this.rand = mulberry(this.s.rng);
  }

  now() { return this.clock.now(); }
  get T() { return TIMINGS[this.s.settings.timing] || TIMINGS.full; }
  get S() { return SCALES[this.s.settings.scale] || SCALES.full; }
  r() { const v = this.rand(); this.s.rng = (this.s.rng + 0x9e3779b1) >>> 0; this.rand = mulberry(this.s.rng); return v; }
  pick(arr) { return arr[Math.floor(this.r() * arr.length)]; }
  shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  q(id) { return this.byId[id]; }

  freshState(room, settings, seed) {
    const st = {
      v: 1, room, seed, rng: seed >>> 0, createdAt: this.now(), savedAt: this.now(),
      settings: { mode: 'full', timing: 'full', scale: 'full', doublePoints: true, bots: [], autoSpinBots: true, sound: true, ...settings },
      phase: 'lobby', phaseStart: this.now(), phaseDur: null, phaseEnd: null, seq: 0, paused: false, pausedAt: null, pauseRemaining: null,
      round: 0, stage: null,
      teams: {}, alive: TEAMS.map((t) => t.id), scores: { 1: {}, 2: {}, 3: {} },
      r1: null, r2: null, r3: null, cur: null, cut: null,
      qualified: {}, winner: null, standings: null,
      used: [], cancelled: [], history: [], log: [], botQueue: [], wheelAngle: 0, endedEarly: false,
      auth: { pin: null, codes: {} },
    };
    TEAMS.forEach((t) => (st.teams[t.id] = { id: t.id, ready: false, dp: { 1: true, 2: true }, eliminatedIn: null }));
    return st;
  }

  // Credentials (kept in state so a restarted host keeps the same codes)
  makeCredentials() {
    const rnd = (n, chars = '0123456789') => Array.from({ length: n }, () => chars[Math.floor(this.r() * chars.length)]).join('');
    const used = new Set();
    this.s.auth.pin = rnd(6);
    TEAMS.forEach((t) => {
      let c;
      do c = rnd(4); while (used.has(c));
      used.add(c);
      this.s.auth.codes[t.id] = c;
    });
    return this.s.auth;
  }

  // ---------- timing ----------
  enter(phase, sec) {
    const s = this.s, now = this.now();
    s.phase = phase;
    s.phaseStart = now;
    s.phaseDur = sec == null ? null : Math.round(sec * 1000);
    s.phaseEnd = sec == null ? null : now + s.phaseDur;
    s.seq++;
    this.log('phase', { phase });
    this.changed();
    this.schedule();
  }
  changed() { this.s.savedAt = this.now(); this.onChange(this); }
  log(type, data = {}) { this.s.log.push({ t: this.now(), type, ...data }); if (this.s.log.length > 600) this.s.log.splice(0, this.s.log.length - 600); }

  remaining() {
    const s = this.s;
    if (s.phaseEnd == null) return null;
    return s.paused ? s.pauseRemaining : Math.max(0, s.phaseEnd - this.now());
  }

  cluesShown() {
    const s = this.s, c = s.cur;
    if (!c || !c.qid) return 0;
    const q = this.q(c.qid);
    if (!q.clues) return 0;
    if (s.phase !== 'question') return Q_VISIBLE.includes(s.phase) ? q.clues.length : 0;
    const total = c.answerSec * 1000;
    const elapsed = total - Math.max(0, c.qEnd - (s.paused ? s.pausedAt : this.now()));
    return Math.min(q.clues.length, 1 + Math.floor((elapsed / total) * q.clues.length + 1e-9));
  }

  nextWake() {
    const s = this.s;
    if (s.paused) return null;
    const times = [];
    if (s.phaseEnd != null) times.push(s.phaseEnd);
    s.botQueue.forEach((b) => times.push(b.at));
    if (s.phase === 'question' && s.cur && s.cur.qid && this.q(s.cur.qid).clues) {
      const q = this.q(s.cur.qid), total = s.cur.answerSec * 1000, start = s.cur.qEnd - total;
      for (let i = 1; i < q.clues.length; i++) times.push(start + (i * total) / q.clues.length + 5);
    }
    const now = this.now();
    const future = times.filter((t) => t > now);
    const due = times.some((t) => t <= now);
    return due ? now : future.length ? Math.min(...future) : null;
  }

  schedule() {
    if (this.timer) this.clock.clearTimeout(this.timer);
    this.timer = null;
    const at = this.nextWake();
    if (at == null) return;
    this.timer = this.clock.setTimeout(() => { this.timer = null; this.tick(); }, Math.max(0, at - this.now()));
  }

  tick() {
    let guard = 0;
    let lastClues = this.cluesShown();
    while (guard++ < 200 && !this.s.paused) {
      const now = this.now();
      const due = this.s.botQueue.filter((b) => b.at <= now);
      if (due.length) {
        this.s.botQueue = this.s.botQueue.filter((b) => b.at > now);
        due.forEach((b) => this.runBot(b));
        continue;
      }
      if (this.s.phaseEnd != null && now >= this.s.phaseEnd) { this.advance(); continue; }
      break;
    }
    const c = this.cluesShown();
    if (c !== lastClues) this.changed();
    this.schedule();
  }

  start() { this.schedule(); }
  stop() { if (this.timer) this.clock.clearTimeout(this.timer); this.timer = null; }

  // ---------- flow ----------
  advance() {
    const s = this.s, T = this.T;
    switch (s.phase) {
      case 'op_intro': return this.enter('op_teams', T.opTeams);
      case 'op_teams': return this.enter('op_rules', T.opRules);
      case 'op_rules': this.enter('op_ready', null); return this.checkReady();
      case 'op_countdown': return this.startRound(1);
      case 'round_intro': return s.round === 1 ? this.r1Next() : this.r2Next();
      case 'turn':
        if (s.round === 1) return this.enter('spin_wait', this.isBot(s.cur.team) && s.settings.autoSpinBots ? T.autoSpinBot : null);
        this.enter('box_pick', T.boxPick);
        if (this.isBot(s.cur.team)) this.queueBot({ at: this.now() + 1200 + this.r() * 1800, team: s.cur.team, kind: 'pick' });
        return;
      case 'spin_wait': return this.doSpin('auto');
      case 'spinning': return this.enter('category', T.category);
      case 'category': return this.enter('get_ready', T.getReady);
      case 'box_pick': return this.openBox(this.pick(this.availableBoxes()), 'auto');
      case 'box_open': return this.enter('get_ready', T.getReady);
      case 'get_ready': return this.enter('countdown', T.countdown);
      case 'countdown': {
        s.cur.qEnd = this.now() + s.cur.answerSec * 1000;
        s.used.includes(s.cur.qid) || s.used.push(s.cur.qid);
        this.enter('question', s.cur.answerSec);
        return this.queueBotAnswers();
      }
      case 'question': return this.enter('grace', T.grace);
      case 'grace': return this.reveal();
      case 'reveal':
        if (s.cur.kind === 'tb') { this.tbEvaluate(); return this.enter('tb_result', T.tbResult); }
        return this.enter('leaderboard', T.leaderboard);
      case 'leaderboard': return this.afterQuestion();
      case 'round_results':
      case 'final_results':
        return s.cut.resolved ? this.finishCut() : this.enter('tb_intro', T.tbIntro);
      case 'tb_intro': return this.tbNext();
      case 'tb_result': return s.cut.resolved ? this.finishCut() : this.tbNext();
      case 'qualify':
        if (s.cut.round === 1) return this.startRound(2);
        return this.enter('break', T.break);
      case 'break': return this.startRound(3);
      case 'versus':
        s.r3.stage = 'A'; s.r3.idx = 0; s.stage = 'A';
        return this.enter('stage_intro', T.stageIntro.A);
      case 'stage_intro': return this.r3Next();
      case 'aw_drumroll': return this.enter('aw_winner', T.awWinner);
      case 'aw_winner': return this.enter('aw_board', null);
      default:
        s.phaseEnd = null;
    }
  }

  startRound(n) {
    const s = this.s, T = this.T, S = this.S;
    s.round = n; s.stage = null; s.cur = null; s.cut = null;
    s.scores[n] = Object.fromEntries(s.alive.map((t) => [t, 0]));
    if (n === 1) {
      const pool = {};
      CATS.forEach((c) => (pool[c.id] = this.bank.filter((q) => q.pool === 'R1' && q.cat === c.id).map((q) => q.id)));
      const turns = [];
      for (let k = 0; k < S.r1PerTeam; k++) s.alive.forEach((t) => turns.push(t));
      s.r1 = { turns, idx: 0, pool, teamCats: {}, lastCat: null };
      return this.enter('round_intro', T.roundIntro);
    }
    if (n === 2) {
      const order = s.qualified[1];
      const turns = [];
      for (let k = 0; k < S.r2PerTeam; k++) order.forEach((t) => turns.push(t));
      const qs = this.shuffle(this.bank.filter((q) => q.pool === 'R2').map((q) => q.id));
      s.r2 = { turns, idx: 0, boxes: qs.map((qid, i) => ({ n: i + 1, qid, opened: false, by: null })) };
      return this.enter('round_intro', T.roundIntro);
    }
    const finalists = s.qualified[2];
    const A = this.shuffle(this.bank.filter((q) => q.pool === 'R3A').map((q) => q.id)).slice(0, S.A);
    const B = this.bank.filter((q) => q.pool === 'R3B').map((q) => q.id).slice(0, S.B);
    const C = this.bank.filter((q) => q.pool === 'R3C').map((q) => q.id).slice(0, S.C);
    s.r3 = { finalists, lists: { A, B, C }, stage: null, idx: 0 };
    this.enter('versus', T.versus);
  }

  newCur(kind, extra) {
    return { kind, qid: null, teams: [], points: 0, answerSec: 0, dpUsed: {}, answers: {}, results: null, replaced: 0, emergency: null, allIn: false, ...extra };
  }

  r1Next() {
    const s = this.s, r = s.r1;
    if (r.idx >= r.turns.length) return this.roundEnd(1);
    const team = r.turns[r.idx];
    s.cur = this.newCur('r1', { team, teams: [team], points: POINTS.r1, answerSec: this.T.answer.r1, turn: r.idx });
    this.enter('turn', this.T.turn);
    this.botDoublePoints(team);
  }

  r2Next() {
    const s = this.s, r = s.r2;
    if (r.idx >= r.turns.length) return this.roundEnd(2);
    const team = r.turns[r.idx];
    s.cur = this.newCur('r2', { team, teams: [team], points: POINTS.r2, answerSec: this.T.answer.r2, turn: r.idx, box: null });
    this.enter('turn', this.T.turn);
    this.botDoublePoints(team);
  }

  r3Next() {
    const s = this.s, r = s.r3;
    const list = r.lists[r.stage];
    if (r.idx >= list.length) {
      const next = { A: 'B', B: 'C', C: null }[r.stage];
      if (!next) return this.roundEnd(3);
      r.stage = next; r.idx = 0; s.stage = next;
      return this.enter('stage_intro', this.T.stageIntro[next]);
    }
    const qid = list[r.idx];
    s.cur = this.newCur('r3', { qid, teams: r.finalists.slice(), points: POINTS[r.stage], answerSec: this.T.answer[r.stage], stage: r.stage, cat: this.q(qid).cat });
    this.enter('get_ready', this.T.getReady);
  }

  afterQuestion() {
    const s = this.s;
    if (s.cur.kind === 'r1') { s.r1.idx++; return this.r1Next(); }
    if (s.cur.kind === 'r2') { s.r2.idx++; return this.r2Next(); }
    if (s.cur.kind === 'r3') { s.r3.idx++; return this.r3Next(); }
  }

  // ----- Round 1 wheel: controlled randomness -----
  wheelWeights(team) {
    const r = this.s.r1;
    const had = r.teamCats[team] || [];
    return CATS.map((c) => {
      const left = r.pool[c.id].length;
      if (!left) return 0;
      let w = left;
      if (had.includes(c.id)) w *= 0.35;
      if (r.lastCat === c.id) w *= 0.5;
      return w;
    });
  }

  doSpin(by) {
    const s = this.s, r = s.r1, c = s.cur;
    const w = this.wheelWeights(c.team);
    const total = w.reduce((a, b) => a + b, 0);
    let x = this.r() * total, idx = 0;
    for (; idx < w.length; idx++) { x -= w[idx]; if (x <= 0 && w[idx] > 0) break; }
    if (idx >= w.length) idx = w.findIndex((v) => v > 0);
    const cat = CATS[idx].id;
    const qid = this.pick(r.pool[cat]);
    r.pool[cat] = r.pool[cat].filter((q) => q !== qid);
    (r.teamCats[c.team] = r.teamCats[c.team] || []).push(cat);
    r.lastCat = cat;
    const centre = idx * 60;
    const jitter = (this.r() - 0.5) * 36; // stay well inside the segment
    const rest = (((360 - centre + jitter) % 360) + 360) % 360;
    const from = s.wheelAngle;
    const delta = (((rest - (from % 360)) % 360) + 360) % 360;
    const to = from + 360 * (5 + Math.floor(this.r() * 2)) + delta;
    s.wheelAngle = to;
    c.cat = cat; c.qid = qid; c.spin = { from, to, cat, by };
    this.log('spin', { team: c.team, cat, by });
    this.enter('spinning', this.T.spinning);
  }

  // ----- Round 2 boxes -----
  availableBoxes() { return this.s.r2.boxes.filter((b) => !b.opened).map((b) => b.n); }
  openBox(n, by) {
    const s = this.s, c = s.cur;
    const box = s.r2.boxes[n - 1];
    if (!box || box.opened) return { ok: false, error: 'That box is already open.' };
    box.opened = true; box.by = c.team; box.turn = s.r2.idx;
    c.box = n; c.qid = box.qid; c.cat = this.q(box.qid).cat;
    this.log('box', { team: c.team, n, by });
    this.enter('box_open', this.T.boxOpen);
    return { ok: true };
  }

  // ----- answering -----
  reveal() {
    const s = this.s, c = s.cur, q = this.q(c.qid);
    c.results = {};
    for (const t of c.teams) {
      const a = c.answers[t];
      const correct = a ? checkAnswer(q, a.ans) : false;
      const pts = c.kind !== 'tb' && correct ? c.points * (c.dpUsed[t] ? 2 : 1) : 0;
      c.results[t] = { correct, points: pts, answered: !!a };
      if (pts) s.scores[s.round][t] = (s.scores[s.round][t] || 0) + pts;
    }
    s.history.push({ round: s.round, stage: c.stage || null, kind: c.kind, qid: c.qid, cat: q.cat, teams: c.teams.slice(), box: c.box || null,
      answers: Object.fromEntries(Object.entries(c.answers).map(([t, a]) => [t, a.ans])), results: clone(c.results), dp: { ...c.dpUsed }, at: this.now(), cancelled: false });
    s.botQueue = s.botQueue.filter((b) => b.kind !== 'answer');
    this.enter('reveal', this.T.reveal);
  }

  // ----- qualification and sudden death -----
  ranking(round) {
    const sc = this.s.scores[round] || {};
    const teams = Object.keys(sc);
    const order = TEAMS.map((t) => t.id);
    teams.sort((a, b) => sc[b] - sc[a] || order.indexOf(a) - order.indexOf(b));
    let rank = 0, prev = null;
    return teams.map((t, i) => { if (sc[t] !== prev) { rank = i + 1; prev = sc[t]; } return { team: t, score: sc[t], rank }; });
  }

  roundEnd(round) {
    const s = this.s;
    s.cur = null;
    const k = QUALIFY[round];
    const rk = this.ranking(round);
    const sure = [], groups = [];
    let i = 0;
    while (i < rk.length) {
      const g = rk.filter((x) => x.score === rk[i].score).map((x) => x.team);
      groups.push(g); i += g.length;
    }
    let group = [], slots = 0;
    for (const g of groups) {
      if (sure.length + g.length <= k) { sure.push(...g); continue; }
      if (sure.length < k) { group = g.slice(); slots = k - sure.length; }
      break;
    }
    s.cut = { round, k, sure, group, slots, decided: [], out: [], resolved: group.length === 0, tbCount: 0 };
    this.log('cut', { round, sure, group, slots });
    this.enter(round === 3 ? 'final_results' : 'round_results', round === 3 ? this.T.finalResults : this.T.roundResults);
  }

  tbNext() {
    const s = this.s, cut = s.cut;
    const qid = this.pickReserve({ tier: 3 });
    if (!qid) { s.cur = null; return this.enter('tb_manual', null); }
    cut.tbCount++;
    s.cur = this.newCur('tb', { qid, teams: cut.group.slice(), points: 0, answerSec: this.T.answer.tb, cat: this.q(qid).cat, tbNo: cut.tbCount });
    this.enter('get_ready', this.T.getReady);
  }

  tbEvaluate() {
    const s = this.s, cut = s.cut, c = s.cur;
    const correct = c.teams.filter((t) => c.results[t].correct);
    const wrong = c.teams.filter((t) => !c.results[t].correct);
    const outcome = { advanced: [], out: [], continuing: [] };
    if (correct.length === 0) {
      outcome.continuing = c.teams.slice();
    } else if (correct.length <= cut.slots) {
      cut.decided.push(...correct); outcome.advanced = correct.slice();
      cut.slots -= correct.length;
      cut.group = wrong;
      if (cut.slots === 0) { outcome.out = wrong.slice(); cut.out.push(...wrong); cut.group = []; }
      else outcome.continuing = wrong.slice();
    } else {
      outcome.out = wrong.slice(); cut.out.push(...wrong);
      cut.group = correct; outcome.continuing = correct.slice();
    }
    if (!cut.resolved && cut.group.length > 0 && cut.group.length <= cut.slots) {
      cut.decided.push(...cut.group); outcome.advanced.push(...cut.group);
      outcome.continuing = []; cut.slots -= cut.group.length; cut.group = [];
    }
    if (cut.slots === 0 || cut.group.length === 0) cut.resolved = true;
    c.tbOutcome = outcome;
    this.log('tiebreak', outcome);
  }

  finishCut() {
    const s = this.s, cut = s.cut;
    const qualified = [...cut.sure, ...cut.decided];
    const out = s.alive.filter((t) => !qualified.includes(t));
    out.forEach((t) => (s.teams[t].eliminatedIn = cut.round));
    s.alive = qualified.slice();
    s.qualified[cut.round] = qualified;
    s.cur = null;
    if (cut.round === 3) {
      s.winner = qualified[0];
      s.standings = this.standings();
      return this.enter('aw_drumroll', this.T.awDrumroll);
    }
    this.enter('qualify', this.T.qualify);
  }

  standings() {
    const s = this.s, list = [];
    const push = (teams, round) => {
      const sc = s.scores[round] || {};
      const sorted = teams.slice().sort((a, b) => (sc[b] || 0) - (sc[a] || 0));
      let prevScore = null, prevPlace = 0;
      sorted.forEach((t) => {
        const place = sc[t] === prevScore ? prevPlace : list.length + 1;
        list.push({ team: t, place, round, score: sc[t] || 0 });
        prevScore = sc[t]; prevPlace = place;
      });
    };
    if (s.winner) {
      list.push({ team: s.winner, place: 1, round: 3, score: s.scores[3][s.winner] || 0 });
      const ru = (s.qualified[2] || []).filter((t) => t !== s.winner);
      ru.forEach((t) => list.push({ team: t, place: 2, round: 3, score: s.scores[3][t] || 0 }));
    } else if (s.round >= 1) {
      push(s.alive, s.round);
    }
    for (const round of [2, 1]) {
      const elim = TEAMS.map((t) => t.id).filter((t) => s.teams[t].eliminatedIn === round && !list.some((x) => x.team === t));
      if (elim.length) push(elim, round);
    }
    TEAMS.forEach((t) => { if (!list.some((x) => x.team === t.id)) list.push({ team: t.id, place: list.length + 1, round: 0, score: 0 }); });
    return list;
  }

  pickReserve({ cat, tier }) {
    const used = new Set(this.s.used);
    const cands = this.bank.filter((q) => q.pool === 'RES' && !used.has(q.id));
    if (!cands.length) return null;
    const score = (q) => (cat && q.cat !== cat ? 10 : 0) + Math.abs(q.tier - (tier || 3));
    const best = Math.min(...cands.map(score));
    const pick = this.pick(cands.filter((q) => score(q) === best)).id;
    this.s.used.push(pick);
    return pick;
  }

  reserveLeft() { const used = new Set(this.s.used); return this.bank.filter((q) => q.pool === 'RES' && !used.has(q.id)).length; }

  // ---------- bots (demo mode) ----------
  isBot(t) { return this.s.settings.bots.includes(t); }
  queueBot(b) { this.s.botQueue.push(b); this.schedule(); }
  botDoublePoints(team) {
    const s = this.s;
    if (!this.isBot(team) || !s.settings.doublePoints || !s.teams[team].dp[s.round]) return;
    const turnsLeft = (s.round === 1 ? s.r1 : s.r2).turns.slice((s.round === 1 ? s.r1 : s.r2).idx).filter((t) => t === team).length;
    if (turnsLeft <= 1 || this.r() < 0.3) this.queueBot({ at: this.now() + 600, team, kind: 'dp' });
  }
  queueBotAnswers() {
    const s = this.s, c = s.cur;
    c.teams.filter((t) => this.isBot(t)).forEach((t) => this.queueBot({ at: this.now() + c.answerSec * 1000 * (0.2 + 0.55 * this.r()), team: t, kind: 'answer', qid: c.qid }));
  }
  botAnswer(q) {
    const p = { 1: 0.82, 2: 0.66, 3: 0.52 }[q.tier] || 0.6;
    if (this.r() < p) return q.answer;
    switch (q.type) {
      case 'mcq': case 'blank': return this.pick(q.options.map((_, i) => i).filter((i) => i !== q.answer));
      case 'numeric': return String(+(q.answer * (1.5 + this.r())).toFixed(2));
      case 'tf': return { tf: !q.answer.tf, j: q.answer.j };
      case 'match': { const a = q.answer.slice(); [a[0], a[1]] = [a[1], a[0]]; return a; }
    }
  }
  runBot(b) {
    const s = this.s;
    if (b.kind === 'answer' && ['question', 'grace'].includes(s.phase) && s.cur && s.cur.qid === b.qid) this.submit(b.team, { qid: b.qid, answer: this.botAnswer(this.q(b.qid)) });
    if (b.kind === 'pick' && s.phase === 'box_pick' && s.cur.team === b.team) this.openBox(this.pick(this.availableBoxes()), 'bot');
    if (b.kind === 'dp') this.useDouble(b.team);
  }

  // ---------- actions ----------
  dispatch(actor, act) {
    const res = this._dispatch(actor, act || {});
    this.schedule();
    return res;
  }

  _dispatch(actor, act) {
    const s = this.s;
    const fail = (error) => ({ ok: false, error });
    if (actor.role === 'teacher') {
      switch (act.type) {
        case 'start': return this.teacherStart();
        case 'spin':
          if (s.paused) return fail('Resume the game first.');
          if (s.phase !== 'spin_wait') return fail('The wheel can only be spun when a team is waiting.');
          this.doSpin('teacher'); return { ok: true };
        case 'pause': return this.pause();
        case 'resume': return this.resume();
        case 'emergency': return this.emergency(act.reason || 'replace');
        case 'sound': s.settings.sound = !!act.on; this.changed(); return { ok: true };
        case 'end':
          if (!act.confirm) return fail('Confirmation required.');
          s.endedEarly = !['aw_board', 'aw_winner', 'aw_drumroll'].includes(s.phase);
          if (!s.standings) s.standings = this.standings();
          s.botQueue = []; s.paused = false;
          this.enter('ended', null); return { ok: true };
        case 'settings':
          if (s.phase !== 'lobby') return fail('Settings can only change before the start.');
          if (typeof act.doublePoints === 'boolean') s.settings.doublePoints = act.doublePoints;
          this.changed(); return { ok: true };
        case 'decide': return this.manualDecision(act.teams || []);
        default: return fail('Unknown action.');
      }
    }
    if (actor.role === 'team') {
      const t = actor.team;
      if (!s.teams[t]) return fail('Unknown team.');
      switch (act.type) {
        case 'ready':
          s.teams[t].ready = true; this.log('ready', { team: t }); this.changed(); this.checkReady(); return { ok: true };
        case 'dp': return this.useDouble(t);
        case 'pick':
          if (s.paused) return fail('The game is paused.');
          if (s.phase !== 'box_pick') return fail('Boxes cannot be opened right now.');
          if (s.cur.team !== t) return fail('Only the active team can choose a box.');
          return this.openBox(Number(act.box), 'team');
        case 'submit': return this.submit(t, act);
        default: return fail('Unknown action.');
      }
    }
    return fail('Not allowed.');
  }

  teacherStart() {
    const s = this.s;
    if (s.paused) return { ok: false, error: 'Resume the game first.' };
    if (s.phase === 'lobby') { this.log('start'); this.enter('op_intro', this.T.opIntro); return { ok: true }; }
    if (s.phase === 'op_ready') { this.enter('op_countdown', this.T.opCountdown); return { ok: true, forced: true }; }
    if (s.phase === 'break') { this.startRound(3); return { ok: true }; }
    return { ok: false, error: 'Nothing to start right now.' };
  }

  checkReady() {
    const s = this.s;
    if (s.phase !== 'op_ready') return;
    if (s.alive.every((t) => s.teams[t].ready || this.isBot(t))) this.enter('op_countdown', this.T.opCountdown);
  }

  useDouble(t) {
    const s = this.s, c = s.cur;
    if (!s.settings.doublePoints) return { ok: false, error: 'Double Points is switched off.' };
    if (!c || !['r1', 'r2'].includes(c.kind) || c.team !== t) return { ok: false, error: 'Double Points is only for your own turn.' };
    if (!DP_PHASES[c.kind].includes(s.phase)) return { ok: false, error: 'Too late: Double Points must be chosen before the question appears.' };
    if (c.dpUsed[t]) return { ok: true, duplicate: true };
    if (!s.teams[t].dp[s.round]) return { ok: false, error: 'Your Double Points for this round is already used.' };
    s.teams[t].dp[s.round] = false; c.dpUsed[t] = true;
    this.log('dp', { team: t, round: s.round });
    this.changed();
    return { ok: true };
  }

  submit(t, act) {
    const s = this.s, c = s.cur;
    if (!c || !['question', 'grace'].includes(s.phase)) return { ok: false, error: 'Answers are closed.' };
    if (s.paused) return { ok: false, error: 'The game is paused.' };
    if (!c.teams.includes(t)) return { ok: false, error: 'Your team is not answering this question.' };
    if (act.qid !== c.qid) return { ok: false, error: 'That question has been replaced.' };
    if (c.answers[t]) return { ok: true, duplicate: true, receipt: c.answers[t].receipt, at: c.answers[t].at };
    const q = this.q(c.qid);
    const ans = normaliseAnswer(q, act.answer);
    if (ans === undefined) return { ok: false, error: 'Incomplete answer.' };
    const at = this.now();
    const receipt = (t + '-' + ((at % 100000) + s.seq * 7).toString(36)).toUpperCase();
    c.answers[t] = { ans, at, receipt };
    this.log('answer', { team: t, qid: c.qid });
    if (s.phase === 'question' && c.teams.every((x) => c.answers[x])) {
      c.allIn = true;
      s.phaseEnd = Math.min(s.phaseEnd, at + this.T.earlyLock * 1000);
    }
    this.changed();
    return { ok: true, receipt, at };
  }

  pause() {
    const s = this.s;
    if (s.paused) return { ok: true, duplicate: true };
    if (['lobby', 'ended'].includes(s.phase)) return { ok: false, error: 'Nothing is running.' };
    s.paused = true; s.pausedAt = this.now();
    s.pauseRemaining = s.phaseEnd == null ? null : Math.max(0, s.phaseEnd - s.pausedAt);
    this.log('pause'); this.changed();
    return { ok: true };
  }

  resume() {
    const s = this.s;
    if (!s.paused) return { ok: true, duplicate: true };
    const now = this.now(), dt = now - s.pausedAt;
    s.paused = false;
    if (s.phaseEnd != null) { s.phaseEnd = now + s.pauseRemaining; s.phaseStart += dt; }
    if (s.cur && s.cur.qEnd) s.cur.qEnd += dt;
    s.botQueue.forEach((b) => (b.at += dt));
    s.pausedAt = null; s.pauseRemaining = null;
    this.log('resume'); this.changed();
    this.tick();
    return { ok: true };
  }

  emergency(reason) {
    const s = this.s, c = s.cur;
    if (!c || !c.qid || !EMERGENCY_PHASES.includes(s.phase)) return { ok: false, error: 'No question is active to replace.' };
    const old = this.q(c.qid);
    if (c.results) {
      for (const [t, r] of Object.entries(c.results)) if (r.points) s.scores[s.round][t] -= r.points;
      const h = s.history[s.history.length - 1];
      if (h && h.qid === c.qid) h.cancelled = true;
    }
    for (const t of Object.keys(c.dpUsed)) if (c.dpUsed[t] && s.round <= 2) s.teams[t].dp[s.round] = true;
    s.cancelled.push({ qid: c.qid, reason, at: this.now(), round: s.round, kind: c.kind });
    s.used.includes(c.qid) || s.used.push(c.qid);
    s.botQueue = s.botQueue.filter((b) => b.kind !== 'answer');
    this.log('emergency', { qid: c.qid, reason });
    const rep = this.pickReserve({ cat: old.cat, tier: old.tier });
    if (!rep) {
      if (c.kind === 'tb') { s.cur = null; this.enter('tb_manual', null); return { ok: true, voided: true }; }
      c.voided = true; c.dpUsed = {};
      this.log('void', { qid: c.qid });
      this.afterQuestion();
      return { ok: true, voided: true, error: 'No reserve questions remain: this question was voided with no points.' };
    }
    if (c.kind === 'r2' && c.box) s.r2.boxes[c.box - 1].qid = rep;
    Object.assign(c, { qid: rep, answers: {}, results: null, dpUsed: {}, allIn: false, replaced: c.replaced + 1, emergency: reason, cat: c.kind === 'r1' ? c.cat : this.q(rep).cat, tbOutcome: null });
    if (c.kind === 'r1' || c.kind === 'r2') this.botDoublePoints(c.team);
    this.enter('get_ready', this.T.getReady);
    return { ok: true, replacement: rep };
  }

  manualDecision(teams) {
    const s = this.s, cut = s.cut;
    if (s.phase !== 'tb_manual' || !cut) return { ok: false, error: 'No manual decision is needed.' };
    const valid = teams.filter((t) => cut.group.includes(t));
    if (valid.length !== cut.slots) return { ok: false, error: `Choose exactly ${cut.slots} team(s).` };
    cut.decided.push(...valid);
    cut.out.push(...cut.group.filter((t) => !valid.includes(t)));
    cut.group = []; cut.slots = 0; cut.resolved = true;
    this.log('manual', { teams: valid });
    this.finishCut();
    return { ok: true };
  }

  // ---------- presence ----------
  setPresence(team, info) { this.presence[team] = { ...(this.presence[team] || {}), ...info }; }

  // ---------- serialisation ----------
  serialize() { return JSON.stringify({ ...this.s, savedAt: this.now() }); }
  static restore(json, opts) {
    const st = typeof json === 'string' ? JSON.parse(json) : json;
    const e = new Engine({ ...opts, state: st });
    const now = e.now(), delta = now - (st.savedAt || now);
    if (st.paused) {
      const d = now - (st.pausedAt || now);
      st.phaseStart += d;
      if (st.cur && st.cur.qEnd) st.cur.qEnd += d;
      st.botQueue.forEach((b) => (b.at += d));
      st.pausedAt = now;
    } else if (st.phaseEnd != null) {
      st.phaseEnd += delta; st.phaseStart += delta;
      if (st.cur && st.cur.qEnd) st.cur.qEnd += delta;
      st.botQueue.forEach((b) => (b.at += delta));
      st.paused = true; st.pausedAt = now; st.pauseRemaining = Math.max(1500, st.phaseEnd - now);
      st.recovered = now;
    }
    e.log('recovered', { delta });
    return e;
  }

  // ---------- views ----------
  view(role, team) {
    const s = this.s, c = s.cur;
    const showQ = c && c.qid && Q_VISIBLE.includes(s.phase);
    const revealed = c && c.qid && REVEALED.includes(s.phase);
    const q = c && c.qid ? this.q(c.qid) : null;
    const round = s.round;
    const v = {
      room: s.room, mode: s.settings.mode, timing: s.settings.timing, scale: s.settings.scale, doublePoints: s.settings.doublePoints, sound: s.settings.sound,
      phase: s.phase, seq: s.seq, phaseStart: s.phaseStart, phaseDur: s.phaseDur, phaseEnd: s.phaseEnd, paused: s.paused, remaining: this.remaining(), now: this.now(), recovered: s.recovered || null,
      round, stage: s.stage,
      teams: TEAMS.map((t) => ({ id: t.id, name: t.name, color: t.color, ready: s.teams[t.id].ready, bot: this.isBot(t.id), connected: this.isBot(t.id) || !!(this.presence[t.id] && this.presence[t.id].connected),
        alive: s.alive.includes(t.id), eliminatedIn: s.teams[t.id].eliminatedIn, dp: round >= 1 && round <= 2 ? s.teams[t.id].dp[round] : false,
        score: round >= 1 && round <= 3 ? s.scores[round][t.id] ?? null : null })),
      ranking: round >= 1 && round <= 3 ? this.ranking(round) : [],
      scores: s.scores, qualified: s.qualified, winner: s.winner, standings: s.standings, endedEarly: s.endedEarly,
      r1: s.r1 ? { idx: s.r1.idx, total: s.r1.turns.length, left: Object.fromEntries(CATS.map((k) => [k.id, s.r1.pool[k.id].length])) } : null,
      r2: s.r2 ? { idx: s.r2.idx, total: s.r2.turns.length, boxes: s.r2.boxes.map((b) => ({ n: b.n, opened: b.opened, by: b.by, cat: b.opened ? this.q(b.qid).cat : null })) } : null,
      r3: s.r3 ? { finalists: s.r3.finalists, stage: s.r3.stage, idx: s.r3.idx, total: s.r3.stage ? s.r3.lists[s.r3.stage].length : 0 } : null,
      cut: s.cut ? { round: s.cut.round, k: s.cut.k, sure: s.cut.sure, group: s.cut.group, slots: s.cut.slots, decided: s.cut.decided, out: s.cut.out, resolved: s.cut.resolved, tbCount: s.cut.tbCount } : null,
      cancelledCount: s.cancelled.length, reserveLeft: this.reserveLeft(), wheelAngle: s.wheelAngle,
      cur: null,
    };
    if (c) {
      v.cur = { kind: c.kind, team: c.team || null, teams: c.teams, points: c.points, answerSec: c.answerSec, cat: c.cat || null, box: c.box || null, spin: c.spin || null,
        dpUsed: c.dpUsed, answered: Object.keys(c.answers), allIn: c.allIn, replaced: c.replaced, emergency: c.emergency, stage: c.stage || null, turn: c.turn ?? null, tbNo: c.tbNo || null,
        format: q && !['turn', 'spin_wait', 'spinning', 'box_pick'].includes(s.phase) ? q.format : null,
        qEnd: c.qEnd || null, cluesShown: this.cluesShown(),
        q: showQ ? publicQuestion(q, this.cluesShown()) : null,
        reveal: revealed ? { answer: q.answer, answerText: answerText(q, q.answer), explain: q.explain, results: c.results,
          answers: Object.fromEntries(Object.entries(c.answers).map(([t, a]) => [t, answerText(q, a.ans)])), tbOutcome: c.tbOutcome || null } : null };
    }
    if (role === 'team' && team) {
      const a = c && c.answers[team];
      v.me = { team, active: !!(c && c.teams.includes(team)), answer: a ? { receipt: a.receipt, at: a.at, ans: a.ans } : null,
        canDP: !!(c && ['r1', 'r2'].includes(c.kind) && c.team === team && s.settings.doublePoints && s.teams[team].dp[round] && DP_PHASES[c.kind].includes(s.phase) && !c.dpUsed[team]),
        canPick: s.phase === 'box_pick' && c && c.team === team && !s.paused };
    }
    if (role === 'teacher') {
      v.admin = { codes: s.auth.codes, presence: this.presence, canSpin: s.phase === 'spin_wait' && !s.paused, canEmergency: !!(c && c.qid && EMERGENCY_PHASES.includes(s.phase)),
        canStart: ['lobby', 'op_ready', 'break'].includes(s.phase), cancelled: s.cancelled, log: s.log.slice(-25), bots: s.settings.bots };
    }
    if (['aw_board', 'ended'].includes(s.phase) && role === 'teacher') v.report = this.report();
    if (['aw_board', 'ended', 'aw_winner'].includes(s.phase) && role === 'team') v.standings = s.standings;
    return v;
  }

  report() {
    const s = this.s;
    return {
      room: s.room, createdAt: s.createdAt, endedAt: this.now(), mode: s.settings.mode, winner: s.winner, endedEarly: s.endedEarly,
      standings: s.standings || this.standings(), scores: s.scores, qualified: s.qualified, doublePoints: s.settings.doublePoints,
      history: s.history.map((h) => {
        const q = this.q(h.qid);
        return { ...h, prompt: q.prompt, format: q.format, answerText: answerText(q, q.answer), explain: q.explain, teamAnswers: Object.fromEntries(Object.entries(h.answers).map(([t, a]) => [t, answerText(q, a)])) };
      }),
      cancelled: s.cancelled.map((x) => ({ ...x, prompt: this.q(x.qid).prompt })),
    };
  }
}
