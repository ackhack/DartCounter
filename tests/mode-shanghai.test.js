// ===========================
// DART COUNTER - Shanghai Mode Tests
// ===========================
// Run: node --test tests/
//
// Shanghai 21 through the real scoring path: only the current target scores,
// the target advancing once every player has thrown at it, the S+D+T instant
// win and its undo, and the ranking the bull round finishes on.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadModeSources } = require('./mode-harness.js');

loadModeSources({
  mode: 'shanghai',
  exports: ['processShanghaiScore', 'shanghaiWinCombo', 'shanghaiWinAimMult',
    'shanghaiMultToken', 'cpuShanghaiIdeal', 'shanghaiFinalRanking',
    'currentShanghaiTarget', 'shanghaiTargets',
    'applyThrowToken', 'submitScore', 'undoLast', 'BULL_NUMBER']
});

const state = globalThis.state;
const { processShanghaiScore, shanghaiWinCombo, shanghaiWinAimMult, shanghaiMultToken,
  cpuShanghaiIdeal, shanghaiFinalRanking, currentShanghaiTarget, shanghaiTargets,
  applyThrowToken, submitScore, undoLast, BULL_NUMBER } = globalThis;

function player(id = 0, runs = 0) {
  return { id, name: 'P' + id, color: '#fff', score: 0, runs, turns: 0,
    marks: {}, finished: false, currentGamePosition: 0, isCpu: false };
}

// A fresh game on the given target order. `order` picks the fixed orders the
// mode knows; a target list installs it as a drawn random order.
function newGame({ order, targets, players = [player(0), player(1)], index = 0 } = {}) {
  state.gameStarted = true;
  state.gameOver = false;
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state._currentPlayerTurn = null;
  // Targets are a drawn order — the mode only reads state.shanghaiTargets in
  // the 'random' order.
  state.shanghaiOrder = order !== undefined ? order : (targets ? 'random' : 'up');
  state.shanghaiTargets = targets || null;
  state.shanghaiIndex = index;
  state.shanghaiTurnsAtNumber = 0;
  state.players = players;
}

// A whole turn for the player whose index it is, exactly as the board throws
// it: one dart per submitScore.
function turn(tokens) {
  for (const t of tokens) {
    applyThrowToken(t);
    submitScore();
  }
}

// --- Targets ---

test('the fixed orders are 1-20 then the bull, and its reverse', () => {
  newGame();
  assert.deepEqual(shanghaiTargets(), [...Array.from({ length: 20 }, (_, i) => i + 1), BULL_NUMBER]);
  assert.equal(currentShanghaiTarget(), 1);
  newGame({ order: 'down' });
  assert.equal(currentShanghaiTarget(), BULL_NUMBER, 'the bull comes first going down');
});

test('a random order is the drawn one, and stays for the whole game', () => {
  newGame({ order: 'random', targets: [3, 1, 2, BULL_NUMBER] });
  assert.deepEqual(shanghaiTargets(), [3, 1, 2, BULL_NUMBER], 'the draw is not reshuffled');
});

// --- Scoring ---

test('only the current target scores', () => {
  newGame({ index: 4 }); // target 5
  const p = state.players[0];
  assert.equal(processShanghaiScore(p, 5, 3).scored, 15);
  assert.equal(p.runs, 15);
  assert.equal(processShanghaiScore(p, 6, 3).scored, 0, 'the next number is nothing yet');
  assert.equal(p.runs, 15);
});

test('the bull round scores the bull and the bulls-eye', () => {
  newGame({ targets: [BULL_NUMBER], index: 0 });
  const p = state.players[0];
  assert.equal(processShanghaiScore(p, BULL_NUMBER, 1).scored, 25);
  assert.equal(processShanghaiScore(p, BULL_NUMBER, 2).scored, 50);
  assert.equal(p.runs, 75);
});

// --- The instant win ---

test('single, double and triple of the target in one turn wins', () => {
  newGame({ index: 6 }); // target 7
  const p = state.players[0];
  applyThrowToken('7');
  submitScore();
  applyThrowToken('D7');
  submitScore();
  assert.equal(p.finished, false, 'two of the three');

  applyThrowToken('T7');
  submitScore();
  assert.equal(p.finished, true);
  assert.equal(p.currentGamePosition, 2, 'the winner takes the top spot');
  assert.equal(state.players[1].currentGamePosition, 1, 'the other is ranked by points');
});

test('the combo is judged over the turn the darts are in', () => {
  newGame({ index: 2 }); // target 3
  const p = state.players[0];
  applyThrowToken('T3');
  submitScore();
  applyThrowToken('D3');
  submitScore();
  // A turn holds three darts, and a miss on another number costs the player
  // their shot at the single — triple and double are not a win.
  applyThrowToken('5');
  submitScore();
  assert.equal(p.finished, false, 'triple and double do not make a single');
  assert.equal(shanghaiWinCombo(5, 1, 3), false, 'a dart on another number is not a multiplier');
  assert.equal(state._currentPlayerTurn, null, 'and the turn is over');

  // The same combo in another turn: two darts of the target and a single.
  applyThrowToken('T3');
  submitScore();
  applyThrowToken('D3');
  submitScore();
  assert.equal(shanghaiWinCombo(3, 3, 3), false, 'without the single there is no win');
  const res = processShanghaiScore(p, 3, 1);
  assert.equal(res.finished, true, 'the single completes single, double and triple');
  assert.equal(res.instantWin, true);
  assert.equal(p.finished, true);
});

test('the bull round can never be won instantly', () => {
  newGame({ targets: [BULL_NUMBER], index: 0 });
  const p = state.players[0];
  applyThrowToken('Bull');
  submitScore();
  applyThrowToken('BE');
  submitScore();
  assert.equal(p.finished, false, 'the bull has no triple ring');
});

test('the win aim completes whichever multiplier the turn is missing', () => {
  assert.equal(shanghaiWinAimMult(new Set([1, 2])), 3);
  assert.equal(shanghaiWinAimMult(new Set([2, 3])), 1);
  assert.equal(shanghaiWinAimMult(new Set([1, 3])), 2);
  assert.equal(shanghaiWinAimMult(new Set([3])), 2, 'the triple is in, so the double is next');
  assert.equal(shanghaiWinAimMult(new Set([1])), 3);
  assert.equal(shanghaiWinAimMult(new Set()), null, 'no win in play');
  assert.equal(shanghaiWinAimMult(new Set([1, 2, 3])), null, 'already won');
});

test('the CPU banks points, or completes the combo when one is in play', () => {
  newGame({ index: 8 }); // target 9
  assert.equal(cpuShanghaiIdeal(), 'T9', 'nothing thrown yet — the biggest throw');

  applyThrowToken('9');
  submitScore();
  // One multiplier in, the aim is the highest one not hit yet — the triple,
  // which is also the biggest throw.
  assert.equal(cpuShanghaiIdeal(), 'T9');

  applyThrowToken('D9');
  submitScore();
  assert.equal(cpuShanghaiIdeal(), 'T9', 'and the triple completes it');

  // The bull round is never winnable, so the bulls-eye is the top value.
  newGame({ targets: [BULL_NUMBER], index: 0 });
  assert.equal(cpuShanghaiIdeal(), 'BE');
});

test('a multiplier token names the right field, bull included', () => {
  assert.equal(shanghaiMultToken(9, 3), 'T9');
  assert.equal(shanghaiMultToken(9, 2), 'D9');
  assert.equal(shanghaiMultToken(9, 1), '9');
  assert.equal(shanghaiMultToken(BULL_NUMBER, 2), 'BE');
  assert.equal(shanghaiMultToken(BULL_NUMBER, 1), 'Bull');
});

// --- Turn flow ---

// The counter is of completed *turns*, not darts — a turn counts once, and the
// target moves on once every player has thrown one.
test('the target advances once every player has thrown a full turn at it', () => {
  newGame();
  const [me, them] = state.players;
  turn(['1', '1', '1']);
  assert.equal(state.shanghaiIndex, 0, 'one turn of the target is not two');
  assert.equal(state.shanghaiTurnsAtNumber, 1, 'and it is counted');
  assert.equal(me.runs, 3);
  assert.equal(state.currentPlayerIndex, 1, 'the turn passed on');

  turn(['1', '1', '1']);
  assert.equal(state.shanghaiIndex, 1, 'everybody has thrown a turn at 1');
  assert.equal(them.runs, 3, 'their turn counted on the first one');

  turn(['1', '1', '1']);
  turn(['1', '1', '1']);
  assert.equal(state.shanghaiIndex, 2, 'and the fourth turns it on');
  assert.equal(state.shanghaiTurnsAtNumber, 0, 'the counter starts over');
});test('the ranking at the end is by points, ties sharing a position', () => {
  newGame({ players: [player(0, 300), player(1, 100), player(2, 300)] });
  shanghaiFinalRanking();
  // A tie shares the higher-numbered position, so two players on top are
  // both 2 and the player below them is 1.
  assert.equal(state.players[0].currentGamePosition, 2);
  assert.equal(state.players[2].currentGamePosition, 2, 'tied for most');
  assert.equal(state.players[1].currentGamePosition, 1, 'behind both of them');
});

// --- Undo ---

test('undo takes the points off the dart and puts the target back', () => {
  newGame();
  const p = state.players[0];
  applyThrowToken('1');
  submitScore();
  assert.equal(p.runs, 1);

  undoLast();
  assert.equal(p.runs, 0);
  assert.equal(state.shanghaiIndex, 0, 'the target the dart was played on');
  assert.equal(state.shanghaiTurnsAtNumber, 0);
});

test('undoing the dart that moved the target takes the board back to it', () => {
  newGame();
  const [me, them] = state.players;
  turn(['1', '1', '1']);
  state.currentPlayerIndex = 1;
  turn(['1', '1', '1']);
  assert.equal(state.shanghaiIndex, 1, 'the board has moved on to 2');

  // The last dart of a turn is in history, so the first undo pops the turn
  // back out and the second takes the dart itself off.
  undoLast();
  undoLast();
  assert.equal(state.shanghaiIndex, 0, 'back on the target the dart was played on');
  assert.equal(state.shanghaiTurnsAtNumber, 1, 'and the turns already played at it');
  assert.equal(state.history.length, 1, 'the popped turn is back in play');
});

test('undo un-finishes the player who won instantly', () => {
  newGame({ index: 6 }); // target 7
  const p = state.players[0];
  applyThrowToken('7');
  submitScore();
  applyThrowToken('D7');
  submitScore();
  applyThrowToken('T7');
  submitScore();
  assert.equal(p.finished, true);
  assert.equal(state.gameOver, false, 'the end is deferred, not run yet');

  undoLast();
  assert.equal(p.finished, false, 'the winning dart is off');
  assert.equal(p.currentGamePosition, 0);
});