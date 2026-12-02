import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, TEAMS, CATS, TIMINGS, checkAnswer, publicQuestion } from '../js/engine/engine.js';
import { loadBank, makeEngine, runUntil, answerFor, ALL, T, team, fakeClock } from './helpers.mjs';

const bank = await loadBank();
const byId = Object.fromEntries(bank.map((q) => [q.id, q]));

// ---------------------------------------------------------------- bank
test('bank: 75 main + 30 reserve, category split and round pools', () => {
  assert.equal(bank.length, 105);
  const main = bank.filter((q) => q.pool !== 'RES');
  assert.equal(main.length, 75);
  assert.equal(bank.filter((q) => q.pool === 'RES').length, 30);
  const per = (c) => main.filter((q) => q.cat === c).length;
  assert.deepEqual([per('bio'), per('chem'), per('phys'), per('earth'), per('env'), per('gen')], [15, 15, 15, 10, 10, 10]);
  assert.equal(bank.filter((q) => q.pool === 'R1').length, 35);
  assert.equal(bank.filter((q) => q.pool === 'R2').length, 24);
  assert.equal(bank.filter((q) => q.pool.startsWith('R3')).length, 16);
  const riddles = bank.filter((q) => q.clues).length;
  assert.ok(riddles >= 14 && riddles <= 16, 'about 15 riddles');
  CATS.forEach((c) => assert.ok(bank.filter((q) => q.pool === 'RES' && q.cat === c.id).length >= 5, 'reserve per category ' + c.id));
});

test('bank: every stored answer is accepted by the auto-marker, and a wrong answer is rejected', () => {
  for (const q of bank) {
    assert.ok(checkAnswer(q, q.answer), 'own answer accepted ' + q.id);
    assert.ok(!checkAnswer(q, answerFor(q, false)), 'wrong answer rejected ' + q.id);
    assert.ok(q.explain && q.explain.length > 20, 'explanation ' + q.id);
  }
});

test('bank: public question payload never contains the answer or explanation', () => {
  for (const q of bank) {
    const p = publicQuestion(q, 1);
    assert.equal(p.answer, undefined);
    assert.equal(p.explain, undefined);
    if (q.clues) assert.equal(p.clues.length, 1, 'only the first clue before time passes');
  }
});

test('numeric answers accept comma decimals and tolerance', () => {
  const q = { type: 'numeric', answer: 7.2, tol: 0.05 };
  assert.ok(checkAnswer(q, '7,2'));
  assert.ok(checkAnswer(q, '7.20'));
  assert.ok(checkAnswer(q, ' 7.24 '));
  assert.ok(!checkAnswer(q, '72'));
  assert.ok(!checkAnswer(q, 'abc'));
});

// ---------------------------------------------------------------- full simulated competition
test('full competition with 7 simulated teams runs from lobby to awards with no repeats', () => {
  const { e, clock } = makeEngine(bank, { bots: ALL, seed: 11 });
  assert.equal(e.dispatch(T, { type: 'start' }).ok, true);
  runUntil(e, clock, (s) => s.phase === 'aw_board');
  const s = e.s;
  const asked = s.history.filter((h) => h.kind !== 'tb').map((h) => h.qid);
  assert.equal(new Set(s.used).size, s.used.length, 'no question used twice');
  assert.equal(new Set(asked).size, asked.length, 'no repeated question');
  assert.equal(s.history.filter((h) => h.round === 1 && h.kind === 'r1').length, 35);
  assert.equal(s.history.filter((h) => h.round === 2 && h.kind === 'r2').length, 24);
  assert.equal(s.history.filter((h) => h.round === 3 && h.kind === 'r3').length, 16);
  // each team answered exactly 5 in R1 and 6 in R2
  for (const t of ALL) assert.equal(s.history.filter((h) => h.kind === 'r1' && h.teams[0] === t).length, 5);
  for (const t of s.qualified[1]) assert.equal(s.history.filter((h) => h.kind === 'r2' && h.teams[0] === t).length, 6);
  assert.equal(s.qualified[1].length, 4);
  assert.equal(s.qualified[2].length, 2);
  assert.ok(s.qualified[1].every((t) => !s.teams[t].eliminatedIn || s.teams[t].eliminatedIn >= 2));
  assert.ok(s.winner && s.qualified[2].includes(s.winner));
  assert.equal(s.standings.length, 7);
  assert.equal(s.standings[0].team, s.winner);
  // all 24 boxes distinct
  const boxes = s.history.filter((h) => h.kind === 'r2').map((h) => h.box);
  assert.equal(new Set(boxes).size, 24);
  // scores equal the sum of awarded points
  for (const r of [1, 2, 3]) for (const [t, sc] of Object.entries(s.scores[r])) {
    const sum = s.history.filter((h) => h.round === r && !h.cancelled && h.results[t]).reduce((a, h) => a + h.results[t].points, 0);
    assert.equal(sc, sum, `round ${r} team ${t}`);
  }
  // fixed points: every non-zero award is base or double base
  for (const h of s.history) for (const r of Object.values(h.results)) if (r.points) {
    const base = h.kind === 'r1' ? 10 : h.kind === 'r2' ? 20 : { A: 10, B: 20, C: 30 }[h.stage];
    assert.ok(r.points === base || (r.points === base * 2 && h.kind !== 'r3'), 'fixed points');
  }
  const rep = e.report();
  assert.equal(rep.standings[0].team, s.winner);
});

test('qualification respects scores: every qualifier scored at least as much as every eliminated team', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { e, clock } = makeEngine(bank, { seed });
    e.dispatch(T, { type: 'start' });
    runUntil(e, clock, (s) => s.phase === 'aw_board');
    const s = e.s;
    for (const r of [1, 2]) {
      const q = s.qualified[r], sc = s.scores[r];
      const out = Object.keys(sc).filter((t) => !q.includes(t));
      assert.ok(Math.min(...q.map((t) => sc[t])) >= Math.max(...out.map((t) => sc[t])), 'seed ' + seed + ' round ' + r);
    }
  }
});

// ---------------------------------------------------------------- wheel
test('wheel: controlled randomness never lands on an empty category and lands where the animation points', () => {
  for (const seed of [21, 22, 23]) {
    const { e, clock } = makeEngine(bank, { seed });
    e.dispatch(T, { type: 'start' });
    runUntil(e, clock, (s) => s.round === 2);
    const spins = e.s.history.filter((h) => h.kind === 'r1');
    const perCat = {};
    spins.forEach((h) => (perCat[h.cat] = (perCat[h.cat] || 0) + 1));
    assert.deepEqual(perCat, { bio: 6, chem: 6, phys: 6, earth: 6, env: 6, gen: 5 }, 'R1 uses every R1 question exactly once');
    // variety: no team gets the same category more than 3 times in its 5 turns
    for (const t of ALL) {
      const cats = spins.filter((h) => h.teams[0] === t).map((h) => h.cat);
      const max = Math.max(...Object.values(cats.reduce((a, c) => ((a[c] = (a[c] || 0) + 1), a), {})));
      assert.ok(max <= 3, 'variety for ' + t);
    }
  }
});

test('wheel: final angle puts the chosen segment under the top pointer', () => {
  const { e, clock } = makeEngine(bank, { bots: [], seed: 5 });
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready');
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'spin_wait');
  for (let i = 0; i < 6; i++) {
    runUntil(e, clock, (s) => s.phase === 'spin_wait');
    assert.equal(e.dispatch(T, { type: 'spin' }).ok, true);
    const sp = e.s.cur.spin;
    const idx = CATS.findIndex((c) => c.id === sp.cat);
    const pointerAt = (((360 - (sp.to % 360)) % 360) + 360) % 360; // wheel-frame angle under the pointer
    const diff = Math.min(Math.abs(pointerAt - idx * 60), 360 - Math.abs(pointerAt - idx * 60));
    assert.ok(diff < 30, `segment ${sp.cat} under pointer (diff ${diff})`);
    assert.ok(sp.to - sp.from >= 5 * 360, 'at least five full turns');
    runUntil(e, clock, (s) => s.phase === 'turn' || s.phase === 'round_results');
  }
});

test('teacher can only spin while a team is waiting', () => {
  const { e } = makeEngine(bank, { bots: [] });
  assert.equal(e.dispatch(T, { type: 'spin' }).ok, false);
});

// ---------------------------------------------------------------- answering rules
function toQuestion(e, clock, kind = 'r1') {
  runUntil(e, clock, (s) => s.phase === 'spin_wait' || (s.phase === 'question' && s.cur.kind === kind));
  if (e.s.phase === 'spin_wait') { e.dispatch(T, { type: 'spin' }); runUntil(e, clock, (s) => s.phase === 'question'); }
}

function startHumanGame(opts = {}) {
  const { e, clock } = makeEngine(bank, { bots: [], ...opts });
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready');
  for (const t of ALL) e.dispatch(team(t), { type: 'ready' });
  return { e, clock };
}

test('readiness: all teams ready starts the opening countdown automatically', () => {
  const { e, clock } = makeEngine(bank, { bots: [] });
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready');
  for (const t of ALL.slice(0, 6)) e.dispatch(team(t), { type: 'ready' });
  assert.equal(e.s.phase, 'op_ready');
  e.dispatch(team(ALL[6]), { type: 'ready' });
  assert.equal(e.s.phase, 'op_countdown');
});

test('duplicate submissions return the original receipt and answers cannot change', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  const t = e.s.cur.team, q = byId[e.s.cur.qid];
  const r1 = e.dispatch(team(t), { type: 'submit', qid: q.id, answer: answerFor(q, true) });
  assert.equal(r1.ok, true);
  const r2 = e.dispatch(team(t), { type: 'submit', qid: q.id, answer: answerFor(q, false) });
  assert.equal(r2.duplicate, true);
  assert.equal(r2.receipt, r1.receipt);
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.cur.results[t].correct, true, 'first locked answer is the one marked');
});

test('only the active team may answer; wrong question ids and late answers are rejected', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  const active = e.s.cur.team, other = ALL.find((x) => x !== active), q = byId[e.s.cur.qid];
  assert.equal(e.dispatch(team(other), { type: 'submit', qid: q.id, answer: q.answer }).ok, false);
  assert.equal(e.dispatch(team(active), { type: 'submit', qid: 'BIO-01x', answer: q.answer }).ok, false);
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.dispatch(team(active), { type: 'submit', qid: q.id, answer: q.answer }).ok, false);
});

test('answers arriving during the 1.5 s grace window still count (network latency protection)', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  const t = e.s.cur.team, q = byId[e.s.cur.qid];
  runUntil(e, clock, (s) => s.phase === 'grace', 600000, 50);
  assert.equal(e.dispatch(team(t), { type: 'submit', qid: q.id, answer: q.answer }).ok, true);
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.cur.results[t].correct, true);
});

test('when every active team has locked in, the question closes early (no speed bonus)', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  const t = e.s.cur.team, q = byId[e.s.cur.qid];
  clock.advance(3000);
  e.dispatch(team(t), { type: 'submit', qid: q.id, answer: q.answer });
  assert.ok(e.s.phaseEnd - clock.now() <= 1500 + 1);
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.cur.results[t].points, 10);
});

// ---------------------------------------------------------------- double points
test('double points: before the question only, once per round, doubles a correct answer', () => {
  const { e, clock } = startHumanGame();
  runUntil(e, clock, (s) => s.phase === 'turn');
  const t = e.s.cur.team;
  assert.equal(e.dispatch(team(t), { type: 'dp' }).ok, true);
  assert.equal(e.view('team', t).teams.find((x) => x.id === t).dp, false);
  toQuestion(e, clock);
  const q = byId[e.s.cur.qid];
  e.dispatch(team(t), { type: 'submit', qid: q.id, answer: q.answer });
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.cur.results[t].points, 20);
  // next turn of the same team in round 1: DP no longer available
  for (let i = 0; i < 4000 && !(e.s.phase === 'turn' && e.s.cur.team === t && e.s.r1.idx > 0); i++) {
    if (e.s.phase === 'spin_wait') e.dispatch(T, { type: 'spin' });
    clock.advance(250);
  }
  assert.equal(e.s.cur.team, t);
  assert.equal(e.dispatch(team(t), { type: 'dp' }).ok, false);
});

test('double points cannot be activated once the question is visible', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  assert.equal(e.dispatch(team(e.s.cur.team), { type: 'dp' }).ok, false);
});

test('double points can be switched off by the teacher before the start', () => {
  const { e, clock } = makeEngine(bank, { bots: [] });
  assert.equal(e.dispatch(T, { type: 'settings', doublePoints: false }).ok, true);
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready');
  ALL.forEach((t) => e.dispatch(team(t), { type: 'ready' }));
  runUntil(e, clock, (s) => s.phase === 'turn');
  assert.equal(e.dispatch(team(e.s.cur.team), { type: 'dp' }).ok, false);
  assert.equal(e.dispatch(T, { type: 'settings', doublePoints: true }).ok, false, 'locked after start');
});

// ---------------------------------------------------------------- pause
test('pause freezes the countdown and all progression; resume continues from the same point', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  clock.advance(5000);
  const before = e.remaining();
  const seq = e.s.seq;
  assert.equal(e.dispatch(T, { type: 'pause' }).ok, true);
  clock.advance(10 * 60 * 1000);
  assert.equal(e.s.phase, 'question');
  assert.equal(e.s.seq, seq);
  assert.equal(e.remaining(), before);
  const q = byId[e.s.cur.qid];
  assert.equal(e.dispatch(team(e.s.cur.team), { type: 'submit', qid: q.id, answer: q.answer }).ok, false, 'no answers while paused');
  assert.equal(e.dispatch(T, { type: 'resume' }).ok, true);
  assert.ok(Math.abs(e.remaining() - before) < 5);
  clock.advance(before - 1000);
  assert.equal(e.s.phase, 'question');
  clock.advance(3000);
  assert.notEqual(e.s.phase, 'question');
});

test('riddle clues are revealed progressively and identically for every team; pause freezes clues', () => {
  const { e, clock } = makeEngine(bank, { bots: [], seed: 3 });
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready');
  ALL.forEach((t) => e.dispatch(team(t), { type: 'ready' }));
  // find a riddle in R1 by spinning until one appears
  for (let i = 0; i < 35; i++) {
    toQuestion(e, clock);
    if (byId[e.s.cur.qid].clues) break;
    runUntil(e, clock, (s) => s.phase === 'turn');
  }
  const q = byId[e.s.cur.qid];
  assert.ok(q.clues, 'found a riddle');
  const per = (e.s.cur.answerSec * 1000) / q.clues.length;
  assert.equal(e.view('team', e.s.cur.team).cur.q.clues.length, 1);
  assert.equal(e.view('team', '9A').cur.q.clues.length, 1, 'spectators see the same clues');
  clock.advance(per + 50);
  assert.equal(e.view('board').cur.q.clues.length, 2);
  e.dispatch(T, { type: 'pause' });
  clock.advance(per * 3);
  assert.equal(e.view('board').cur.q.clues.length, 2, 'paused: no new clue');
  e.dispatch(T, { type: 'resume' });
  clock.advance(per);
  assert.equal(e.view('board').cur.q.clues.length, 3);
});

// ---------------------------------------------------------------- emergency
test('emergency replacement removes awarded points, restores double points and keeps the category', () => {
  const { e, clock } = startHumanGame();
  runUntil(e, clock, (s) => s.phase === 'turn');
  const t = e.s.cur.team;
  e.dispatch(team(t), { type: 'dp' });
  toQuestion(e, clock);
  const q = byId[e.s.cur.qid];
  e.dispatch(team(t), { type: 'submit', qid: q.id, answer: q.answer });
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.scores[1][t], 20);
  const res = e.dispatch(T, { type: 'emergency', reason: 'error' });
  assert.equal(res.ok, true);
  assert.equal(e.s.scores[1][t], 0, 'points removed');
  assert.equal(e.s.teams[t].dp[1], true, 'double points restored');
  assert.equal(e.s.phase, 'get_ready');
  const rep = byId[e.s.cur.qid];
  assert.equal(rep.pool, 'RES');
  assert.equal(rep.cat, q.cat, 'same category replacement');
  assert.equal(e.s.cancelled.length, 1);
  assert.equal(e.dispatch(team(t), { type: 'dp' }).ok, true, 'team may use DP again before the replacement appears');
  runUntil(e, clock, (s) => s.phase === 'question');
  e.dispatch(team(t), { type: 'submit', qid: rep.id, answer: rep.answer });
  runUntil(e, clock, (s) => s.phase === 'reveal');
  assert.equal(e.s.scores[1][t], 20);
  assert.ok(e.s.history.find((h) => h.qid === q.id).cancelled);
});

test('emergency is refused when no question is active', () => {
  const { e } = makeEngine(bank, { bots: [] });
  assert.equal(e.dispatch(T, { type: 'emergency' }).ok, false);
});

// ---------------------------------------------------------------- tiebreakers
function engineAtCut(scores, round = 1, opts = {}) {
  const { e, clock } = makeEngine(bank, { bots: [], ...opts });
  const s = e.s;
  s.round = round;
  s.alive = Object.keys(scores);
  s.scores[round] = { ...scores };
  if (round === 2) s.qualified[1] = Object.keys(scores);
  e.roundEnd(round);
  return { e, clock };
}
function playTb(e, clock, correctTeams) {
  runUntil(e, clock, (s) => s.phase === 'question' && s.cur.kind === 'tb');
  const q = byId[e.s.cur.qid];
  assert.equal(q.pool, 'RES', 'tiebreakers use reserve questions');
  for (const t of e.s.cur.teams) e.dispatch(team(t), { type: 'submit', qid: q.id, answer: answerFor(q, correctTeams.includes(t)) });
  runUntil(e, clock, (s) => s.phase === 'tb_result');
  return e.s.cur.tbOutcome;
}

test('no tie at the cut: no sudden death', () => {
  const { e } = engineAtCut({ '9A': 50, '9B': 40, '9C': 30, '10A': 20, '10B': 10, 11: 0, 12: 0 });
  assert.equal(e.s.cut.resolved, true);
  assert.deepEqual(e.s.cut.sure, ['9A', '9B', '9C', '10A']);
});

test('three-way tie for two places: one correct → advances, others continue for the last place', () => {
  const { e, clock } = engineAtCut({ '9A': 50, '9B': 40, '9C': 30, '10A': 30, '10B': 30, 11: 10, 12: 0 });
  assert.deepEqual(e.s.cut.group.sort(), ['10A', '10B', '9C'].sort());
  assert.equal(e.s.cut.slots, 2);
  let out = playTb(e, clock, ['9C']);
  assert.deepEqual(out.advanced, ['9C']);
  assert.deepEqual(out.continuing.sort(), ['10A', '10B'].sort());
  out = playTb(e, clock, []);
  assert.deepEqual(out.continuing.sort(), ['10A', '10B'].sort(), 'nobody correct: same teams continue');
  out = playTb(e, clock, ['10A', '10B']);
  assert.deepEqual(out.continuing.sort(), ['10A', '10B'].sort(), 'both correct for one place: continue');
  out = playTb(e, clock, ['10B']);
  assert.deepEqual(out.advanced, ['10B']);
  runUntil(e, clock, (s) => s.phase === 'qualify');
  assert.deepEqual(e.s.qualified[1], ['9A', '9B', '9C', '10B']);
  assert.equal(e.s.teams['10A'].eliminatedIn, 1);
});

test('four-way tie for one place: more correct than places eliminates the wrong teams', () => {
  const { e, clock } = engineAtCut({ '9A': 60, '9B': 50, '9C': 40, '10A': 30, '10B': 30, 11: 30, 12: 30 });
  assert.equal(e.s.cut.slots, 1);
  let out = playTb(e, clock, ['10A', '11']);
  assert.deepEqual(out.out.sort(), ['10B', '12'].sort());
  out = playTb(e, clock, ['11']);
  assert.deepEqual(out.advanced, ['11']);
  runUntil(e, clock, (s) => s.phase === 'qualify');
  assert.deepEqual(e.s.qualified[1], ['9A', '9B', '9C', '11']);
});

test('tied final goes to sudden death and decides a single champion', () => {
  const { e, clock } = makeEngine(bank, { bots: [] });
  const s = e.s;
  s.round = 3; s.alive = ['10A', '11']; s.qualified[2] = ['10A', '11']; s.scores[3] = { '10A': 120, 11: 120 };
  e.roundEnd(3);
  assert.equal(s.phase, 'final_results');
  playTb(e, clock, ['11']);
  runUntil(e, clock, (st) => st.phase === 'aw_drumroll');
  assert.equal(s.winner, '11');
  assert.equal(s.standings[0].team, '11');
  assert.equal(s.standings[1].team, '10A');
});

test('reserve exhaustion is handled safely with a teacher decision', () => {
  const { e, clock } = engineAtCut({ '9A': 50, '9B': 40, '9C': 30, '10A': 30, '10B': 30, 11: 10, 12: 0 });
  e.s.used.push(...bank.filter((q) => q.pool === 'RES').map((q) => q.id));
  runUntil(e, clock, (s) => s.phase === 'tb_manual');
  assert.equal(e.dispatch(T, { type: 'decide', teams: ['9C'] }).ok, false, 'must choose exactly the open places');
  assert.equal(e.dispatch(T, { type: 'decide', teams: ['9C', '10B'] }).ok, true);
  assert.deepEqual(e.s.qualified[1], ['9A', '9B', '9C', '10B']);
});

// ---------------------------------------------------------------- persistence & security
test('crash recovery: restored game resumes paused with the same remaining time and state', () => {
  const { e, clock } = startHumanGame();
  toQuestion(e, clock);
  clock.advance(7000);
  const left = e.remaining();
  const saved = e.serialize();
  const qid = e.s.cur.qid;
  const clock2 = fakeClock(clock.now() + 120000); // host was down for 2 minutes
  const e2 = Engine.restore(saved, { bank, clock: clock2 });
  e2.start();
  assert.equal(e2.s.phase, 'question');
  assert.equal(e2.s.cur.qid, qid);
  assert.equal(e2.s.paused, true);
  assert.ok(Math.abs(e2.remaining() - left) <= 1, 'no time lost while the host was down');
  e2.dispatch(T, { type: 'resume' });
  const q = byId[qid];
  assert.equal(e2.dispatch(team(e2.s.cur.team), { type: 'submit', qid, answer: q.answer }).ok, true);
  runUntil(e2, clock2, (s) => s.phase === 'reveal');
  assert.equal(e2.s.cur.results[e2.s.cur.team].correct, true);
});

test('views never leak the correct answer, explanation or hidden box contents before the reveal', () => {
  const { e, clock } = makeEngine(bank, { bots: ALL, seed: 9 });
  e.dispatch(T, { type: 'start' });
  let checked = 0;
  for (let i = 0; i < 4000 && e.s.phase !== 'aw_board'; i++) {
    clock.advance(500);
    const s = e.s;
    if (s.cur && s.cur.qid && !['reveal', 'leaderboard', 'tb_result'].includes(s.phase)) {
      const q = byId[s.cur.qid];
      for (const [role, t] of [['team', s.cur.teams[0]], ['board'], ['teacher']]) {
        const v = e.view(role, t);
        const json = JSON.stringify(v);
        assert.ok(!json.includes(q.explain), 'explanation leaked in ' + s.phase);
        assert.equal(v.cur.reveal, null);
        if (!['question', 'grace'].includes(s.phase)) assert.equal(v.cur.q, null, 'question hidden before it starts');
      }
      checked++;
    }
    if (s.r2) {
      const v = e.view('team', '9A');
      v.r2.boxes.forEach((b) => { if (!b.opened) assert.equal(b.cat, null); });
      assert.ok(!JSON.stringify(v).includes('"qid"'), 'no question ids in team views');
    }
  }
  assert.ok(checked > 100);
});

test('teacher-only data (team codes) is never sent to teams or the board', () => {
  const { e } = makeEngine(bank, {});
  const codes = Object.values(e.s.auth.codes);
  for (const v of [e.view('team', '9A'), e.view('board')]) {
    const json = JSON.stringify(v);
    assert.equal(v.admin, undefined);
    codes.forEach((c) => assert.ok(!json.includes(`"${c}"`)));
  }
  assert.ok(e.view('teacher').admin.codes['9A']);
});

test('teams cannot use teacher actions', () => {
  const { e } = makeEngine(bank, {});
  for (const type of ['start', 'pause', 'spin', 'emergency', 'end']) assert.equal(e.dispatch(team('9A'), { type }).ok, false, type);
});

test('end competition requires confirmation', () => {
  const { e } = makeEngine(bank, {});
  e.dispatch(T, { type: 'start' });
  assert.equal(e.dispatch(T, { type: 'end' }).ok, false);
  assert.equal(e.dispatch(T, { type: 'end', confirm: true }).ok, true);
  assert.equal(e.s.phase, 'ended');
  assert.equal(e.view('teacher').report.standings.length, 7);
  assert.equal(e.view('board').report, undefined, 'board view stays small');
  assert.equal(e.view('board').standings.length, 7);
});

// ---------------------------------------------------------------- timing budget (full timers)
test('full-length timing budget: worst case (every answer timer runs to zero) fits 190 minutes', () => {
  const { e, clock } = makeEngine(bank, { bots: [], timing: 'full', seed: 4 });
  const marks = {};
  const mark = (name) => (marks[name] = clock.now());
  mark('start');
  e.dispatch(T, { type: 'start' });
  runUntil(e, clock, (s) => s.phase === 'op_ready', 1e9, 500);
  ALL.forEach((t) => e.dispatch(team(t), { type: 'ready' }));
  runUntil(e, clock, (s) => s.round === 1, 1e9, 500); mark('r1');
  // teacher spins after 3 s every turn; nobody answers, so every timer runs out
  while (e.s.round === 1 && e.s.phase !== 'qualify') {
    clock.advance(500);
    if (e.s.phase === 'spin_wait' && clock.now() - e.s.phaseStart >= 3000) e.dispatch(T, { type: 'spin' });
    if (['round_results', 'tb_intro'].includes(e.s.phase) && !e.s.cut.resolved) break;
  }
  // With no answers everyone ties at 0: skip sudden death for the budget and qualify the first four
  if (!e.s.cut.resolved) { e.s.cut.decided = e.s.cut.group.slice(0, e.s.cut.slots); e.s.cut.resolved = true; e.finishCut(); }
  runUntil(e, clock, (s) => s.round === 2, 1e9, 500); mark('r2');
  runUntil(e, clock, (s) => ['round_results'].includes(s.phase), 1e9, 500);
  e.s.cut.decided = e.s.cut.group.slice(0, e.s.cut.slots); e.s.cut.resolved = true; e.finishCut();
  runUntil(e, clock, (s) => s.phase === 'break', 1e9, 500); mark('break');
  runUntil(e, clock, (s) => s.round === 3, 1e9, 500); mark('r3');
  runUntil(e, clock, (s) => s.phase === 'final_results', 1e9, 500);
  clock.advance(10000); mark('r3end');
  const min = (a, b) => (marks[b] - marks[a]) / 60000;
  const r1 = min('r1', 'r2'), r2 = min('r2', 'break'), r3 = min('r3', 'r3end');
  console.log(`  timing (minutes): opening auto ${min('start', 'r1').toFixed(1)}, R1 ${r1.toFixed(1)}, R2 ${r2.toFixed(1)}, break 10.0, R3 ${r3.toFixed(1)}`);
  assert.ok(r1 <= 61.5, 'Round 1 about 60 min, got ' + r1);
  assert.ok(r2 <= 61.5, 'Round 2 about 60 min (worst case box timeouts), got ' + r2);
  assert.ok(r3 <= 40, 'Round 3 within 40 min, got ' + r3);
  // answer times were never shortened
  assert.equal(TIMINGS.full.answer.r1, 60); assert.equal(TIMINGS.full.answer.r2, 90);
  assert.equal(TIMINGS.full.answer.A, 30); assert.equal(TIMINGS.full.answer.B, 120); assert.equal(TIMINGS.full.answer.C, 180);
});
