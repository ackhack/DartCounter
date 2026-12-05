// ===========================
// DART COUNTER - X01 Mode Tests
// ===========================
// Run: node --test tests/
//
// The X01 rules through the real scoring path: counting down, the bust
// reversion, the exact-on-zero finish, the checkout hint and CPU aim, and
// undoing both a finish and a busted turn.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadModeSources } = require('./mode-harness.js');

loadModeSources({
  mode: 'x01',
  exports: ['CPU_CHECKOUT_CHART', 'cpuDartValue', 'processX01Score', 'x01ModeDisplay',
    'x01AimDart', 'revertX01Dart', 'applyThrowToken', 'submitScore', 'undoLast',
    'DEFAULT_PLAYER_AIM']
});

const state = globalThis.state;
const input = globalThis.input;
const { CPU_CHECKOUT_CHART, cpuDartValue, processX01Score, x01ModeDisplay,
  x01AimDart, revertX01Dart, applyThrowToken, submitScore, undoLast,
  DEFAULT_PLAYER_AIM } = globalThis;

function player(score = 501) {
  return { id: 0, name: 'P0', color: '#fff', score, runs: 0, turns: 0, finished: false, currentGamePosition: 0 };
}

// A fresh game the scoring/undo path can drive.
function newGame(scores = [501, 501], turnStart) {
  state.gameStarted = true;
  state.gameOver = false;
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state._currentPlayerTurn = null;
  state.players = scores.map((s, i) => ({
    id: i, name: 'P' + i, color: '#fff', score: s, runs: 0, turns: 0,
    marks: {}, finished: false, currentGamePosition: 0, isCpu: false
  }));
  // A bust reverts to the score and runs the turn started on, so a test that
  // busts has to hand the turn its starting point. The turn is opened the way
  // submitScore opens it — throwCount counts the darts already in it, so the
  // bust's fill loop starts from the same place the board's does.
  if (turnStart !== undefined) {
    state._openTurn = { startingScore: turnStart, startingRuns: 0 };
    state._currentPlayerTurn = {
      round: 1, playerId: 0, name: 'P0', color: '#fff',
      throws: [], values: [], _scoring: [],
      startingScore: turnStart, startingRuns: 0, _marks: [], _runs: [], _hunter: []
    };
    state.throwCount = 1;
  }
}

// A whole turn for player 0, exactly as the board throws it: one dart per
// submitScore, and the turn is left however submitScore left it. A checkout
// or a bust ends the turn on the dart that landed.
function turn(tokens) {
  for (const t of tokens) {
    applyThrowToken(t);
    submitScore();
  }
}

// --- The chart itself ---

test('the checkout chart covers every finishable score', () => {
  for (let s = 1; s <= 180; s++) {
    const row = CPU_CHECKOUT_CHART[s];
    // Unfinishable in three darts: the CPU banks a T20 from those.
    if (s === 163 || s === 166 || [169, 172, 173, 175, 176, 178, 179].includes(s) || s >= 181) {
      assert.equal(row, undefined, s + ' is not finishable');
      continue;
    }
    assert.ok(row && row.length, s + ' has a checkout');
    assert.ok(row.length <= 3, s + ' finishes in three darts');
  }
  assert.equal(CPU_CHECKOUT_CHART[181], undefined, 'nothing above 180');
});

test('every chart row actually adds up to its score', () => {
  for (const [score, darts] of Object.entries(CPU_CHECKOUT_CHART)) {
    const total = darts.reduce((sum, d) => sum + cpuDartValue(d), 0);
    assert.equal(total, Number(score), score + ' via ' + darts.join(' '));
  }
});

test('a dart token is worth what it says', () => {
  assert.equal(cpuDartValue('T20'), 60);
  assert.equal(cpuDartValue('D20'), 40);
  assert.equal(cpuDartValue('20'), 20);
  assert.equal(cpuDartValue('Bull'), 25);
  assert.equal(cpuDartValue('BE'), 50);
});

// --- Scoring ---

test('a dart counts down the score and up the runs', () => {
  const p = player(100);
  const res = processX01Score(p, 60);
  assert.equal(p.score, 40);
  assert.equal(p.runs, 60);
  assert.equal(res.bust, false);
  assert.equal(res.scored, 60);
});

test('landing exactly on zero finishes, and does not need a double', () => {
  const p = player(20);
  const res = processX01Score(p, 20);
  assert.equal(p.score, 0);
  assert.equal(p.finished, true);
  assert.equal(res.finished, true);

  // The position is counted before the finisher is marked, so the first one
  // out of a full board takes the top spot (endGame sorts descending) and the
  // player left throwing is never ranked.
  newGame([20, 20, 20]);
  processX01Score(state.players[0], 20);
  assert.equal(state.players[0].currentGamePosition, 3, 'the first out of three');
  processX01Score(state.players[1], 20);
  assert.equal(state.players[1].currentGamePosition, 2, 'the next one out');
  assert.equal(state.players[2].currentGamePosition, 0, 'the last one left stays unranked');
});

test('going below zero busts and restores the turn', () => {
  newGame([5, 501], 5); // the turn is open on 5, so there is something to revert to
  const p = state.players[0];
  p.runs = 10;
  const res = processX01Score(p, 20);
  assert.equal(res.bust, true);
  assert.equal(res.scored, 0);
  assert.equal(p.score, 5, 'back to the score the turn started on');
  assert.equal(p.runs, 0, 'the turn’s points come off');
});

// --- Turn flow ---

test('a bust fills the rest of the turn with misses and totals nothing', () => {
  newGame([1, 501], 1);
  // From 1 only a single survives, so the second dart is the bust and the one
  // slot left in the turn is filled with an auto-miss.
  turn(['20', 'T20']);
  assert.equal(state.history.length, 1);
  const entry = state.history[0];
  assert.equal(entry.throws[0], '20 (BUST)');
  // The turn was opened on a dart that is already thrown, so only the third
  // slot is left to fill — the fill loop runs to SCORES_PER_TURN, not three.
  assert.deepEqual(entry.throws.slice(1), ['MISS'], 'the last slot is filled with an auto-miss');
  assert.equal(entry.total, 0, 'a busted turn scores nothing');
  assert.equal(state.players[0].score, 1, 'the score is restored');
  assert.equal(state.players[0].runs, 0);
});

test('a clean turn totals its darts and passes the turn on', () => {
  newGame([501, 501]);
  turn(['T20', 'T20', 'D20']);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].total, 160);
  assert.equal(state.players[0].score, 341);
  assert.equal(state.currentPlayerIndex, 1, 'the turn went to the next player');
});

test('finishing mid-turn ends the turn there and then', () => {
  newGame([57, 501]);
  turn(['T19', '20']);
  assert.equal(state.players[0].finished, true);
  // The third slot is left empty — the turn stops on the dart that went out,
  // so only the two darts that landed are on it.
  assert.deepEqual(state.history[1].throws, ['20'], 'the checkout is its own turn');
  assert.equal(state.throwCount, 4, 'the closing dart overfills the turn');
  assert.equal(state.history[1].total, 20);
  assert.equal(state.players[0].score, 0);
});

// --- Hints and CPU aim ---

test('the checkout hint only shows for a finish that fits', () => {
  state.throwCount = 0;
  const p = player(170);
  assert.match(x01ModeDisplay(p), /T20/);
  assert.match(x01ModeDisplay(p), /BE/);

  state.throwCount = 1;
  assert.equal(x01ModeDisplay(p), null, 'two darts left, three needed');

  // The gate counts the whole row against the darts already thrown, so a
  // three-dart finish needs a turn with nothing in it yet.
  const three = player(174);
  state.throwCount = 0;
  assert.match(x01ModeDisplay(three), /T20/, 'a full turn fits the three-dart row');
  state.throwCount = 1;
  assert.equal(x01ModeDisplay(three), null, 'two darts left cannot throw three');

  state.throwCount = 0;
  assert.equal(x01ModeDisplay(player(163)), null, 'no row, no hint');
});

test('the CPU banks a T20 when there is no checkout', () => {
  assert.equal(x01AimDart(player(170), 3), 'T20');
  assert.equal(x01AimDart(player(170), 2), DEFAULT_PLAYER_AIM,
    'the chart’s row for 170 does not fit in two darts');
  assert.equal(x01AimDart(player(163), 3), DEFAULT_PLAYER_AIM, 'unfinishable');
  assert.equal(x01AimDart(player(20), 3), '20');
  assert.equal(x01AimDart(player(100), 2), 'T20');
  assert.equal(x01AimDart(null, 3), DEFAULT_PLAYER_AIM);
});

test('the CPU keeps its plan across a turn and re-plans after a miss', () => {
  // 170 = T20 T20 BE. A dart that landed as planned advances the plan; any
  // other dart throws it away and the next one re-plans from the chart.
  assert.equal(globalThis.mode().cpuIdeal(player(170)), 'T20');
  globalThis.mode().cpuAfterDart(player(170), { token: 'T20', ideal: 'T20', preScore: 170, postScore: 110 });
  assert.equal(globalThis.mode().cpuIdeal(player(110)), 'T20');
  globalThis.mode().cpuAfterDart(player(110), { token: 'T20', ideal: 'T20', preScore: 110, postScore: 50 });
  assert.equal(globalThis.mode().cpuIdeal(player(50)), 'BE', 'still on the same plan');

  assert.equal(globalThis.mode().cpuIdeal(player(61)), 'T20');
  globalThis.mode().cpuAfterDart(player(61), { token: 'T19', ideal: 'T20', preScore: 61, postScore: 4 });
  assert.equal(globalThis.mode().cpuIdeal(player(4)), '4', 're-plans from the chart');
});

// --- Undo ---

test('undoing the finishing dart puts the player back in', () => {
  newGame([57, 501]);
  turn(['T19', '18', '20']);
  assert.equal(state.players[0].finished, true);

  // The checkout closed the turn, so the turn is history at this point: the
  // first undo pops it back into play, and the second takes the finishing dart
  // off — that is what puts the player back in.
  undoLast();
  undoLast();
  assert.equal(state.players[0].finished, true, 'the pop alone leaves them out');
  assert.equal(state.history.length, 1, 'the checkout turn is back in play');
  undoLast();
  assert.equal(state.players[0].finished, false);
  assert.equal(state.players[0].score, 57);
  assert.equal(state.players[0].currentGamePosition, 0);
  assert.equal(state.players[0].runs, 0, 'the finishing dart comes back off');
  assert.equal(state.history.length, 0, 'and the checkout turn is gone');
});

test('undoing a turn hands it back to whoever threw it', () => {
  newGame([301, 301]);
  turn(['T20', 'T20', 'T20']);
  assert.equal(state.currentPlayerIndex, 1, 'the turn passed to player 1');

  undoLast();
  assert.equal(state.currentPlayerIndex, 0, 'player 0 throws it again');
  assert.equal(state.players[0].score, 301 - 60 - 60);
  assert.equal(state.history.length, 0);
});

// The bust closes the turn, so undo pops it back out of history one dart per
// undo. A busted turn gives none of its points back on the way out — the dart
// that busted is worth nothing and the auto-miss after it is worth nothing —
// so the turn is simply un-thrown, and the player is back on the score it
// started from.
test('undoing a busted turn unwinds it dart by dart', () => {
  newGame([1, 501], 1);
  turn(['20', 'T20']); // the second dart busts
  assert.equal(state.players[0].runs, 0, 'the turn counts nothing while it is busted');
  assert.equal(state.history.length, 1, 'the bust closed the turn');

  undoLast();
  assert.equal(state.players[0].score, 1, 'the auto-miss takes nothing back');
  assert.equal(state.players[0].runs, 0);
  assert.equal(state.history.length, 1, 'the popped turn is still history');
  assert.equal(state.throwCount, 0);
  undoLast();
  assert.equal(state.history.length, 0, 'the turn is back in play');
  assert.equal(state.players[0].score, 1, 'and the bust costs the turn its points');
  assert.equal(state.players[0].runs, 0);
  assert.equal(state.throwCount, 0);
});

test('the whole bust unwinds once every dart of it is taken back', () => {
  newGame([1, 501], 1);
  turn(['20', 'T20']);
  for (let i = 0; i < 4; i++) undoLast();
  assert.equal(state.currentPlayerIndex, 0, 'player 0 throws it again');
  assert.equal(state.history.length, 0, 'the turn is back in play');
  assert.equal(state.players[0].score, 1, 'back on the score the turn started from');
  assert.equal(state.players[0].runs, 0);
  assert.equal(state._currentPlayerTurn, null, 'and nothing of it is left open');
});