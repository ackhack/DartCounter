// ===========================
// DART COUNTER - Cricket Mode Tests
// ===========================
// Run: node --test tests/
//
// Cricket through the real scoring path: marks and the points an overshoot is
// worth, a number everybody has closed, going out on a closed board, and undo
// putting the marks back the way they were before the dart.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { loadModeSources } = require('./mode-harness.js');

loadModeSources({
  mode: 'cricket',
  exports: ['processCricketScore', 'cricketSuggestedNumber', 'cricketNumberStateClass',
    'cpuCricketIdeal', 'cricketAllPlayersClosed', 'cricketPlayerFinished',
    'applyThrowToken', 'submitScore', 'undoLast', 'DEFAULT_CRICKET_NUMBERS',
    'CRICKET_TARGET_MARKS', 'BULL_NUMBER']
});

const state = globalThis.state;
const { processCricketScore, cricketSuggestedNumber, cricketNumberStateClass,
  cpuCricketIdeal, cricketAllPlayersClosed, cricketPlayerFinished,
  applyThrowToken, submitScore, undoLast,
  DEFAULT_CRICKET_NUMBERS, CRICKET_TARGET_MARKS, BULL_NUMBER } = globalThis;

const BOARD = DEFAULT_CRICKET_NUMBERS; // 15..20 plus the bull

function marks(spec = {}) {
  const m = {};
  BOARD.forEach(n => { m[n] = 0; });
  Object.assign(m, spec);
  return m;
}

function player(score = 0, spec = {}) {
  return { id: 0, name: 'P0', color: '#fff', score, runs: 0, turns: 0,
    marks: marks(spec), finished: false, currentGamePosition: 0, isCpu: false };
}

// A fresh two-player game on the given board.
function newGame(board = BOARD, players = [player(), player(0)]) {
  state.gameStarted = true;
  state.gameOver = false;
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state._currentPlayerTurn = null;
  state.cricketNumbers = [...board];
  players.forEach((p, i) => { p.id = i; });
  state.players = players;
}

// --- Scoring ---

test('a dart marks the number, and a triple marks it three at once', () => {
  newGame();
  const p = state.players[0];
  assert.deepEqual(processCricketScore(p, 20, 1).scored, 0);
  assert.equal(p.marks[20], 1);
  assert.equal(p.runs, 0, 'a mark is not points');

  // Closing is a mark, not points — but a triple lands three marks at once,
  // and the two past the third are points on the way in.
  processCricketScore(p, 20, 3);
  assert.equal(p.marks[20], 3, 'the number is closed');
  assert.equal(p.runs, 20, 'one mark past the third is 20 x 1');
});

test('a number nobody has closed yet turns the marks past three into points', () => {
  newGame();
  const p = state.players[0];
  p.marks[20] = 2;
  const res = processCricketScore(p, 20, 3);
  assert.equal(p.marks[20], 3);
  assert.equal(res.scored, 40, 'the two marks past three are 20 x 2');
  assert.equal(p.runs, 40);
  
});

test('a closed number only scores once everybody has closed it', () => {
  newGame();
  const [me, them] = state.players;
  me.marks[20] = 3;
  // I am closed, they are not — my marks on 20 are banked points from now on,
  // and only once everybody has closed it does a hit with no marks score.
  assert.equal(processCricketScore(me, 20, 1).scored, 20);
  assert.equal(me.runs, 20);

  them.marks[20] = 3;
  assert.equal(cricketAllPlayersClosed(20), true);
  assert.equal(processCricketScore(me, 20, 1).scored, 0,
    'with everybody closed the number stops scoring altogether');
});

test('a number that is not on the board is worth nothing', () => {
  // 19 is off this board (15, 16, 17, 18, 20 and the bull).
  newGame([15, 16, 17, 18, 20, BULL_NUMBER]);
  const p = state.players[0];
  const res = processCricketScore(p, 19, 3);
  assert.equal(res.scored, 0);
  assert.equal(res.finished, false);
  // The snapshot is the board as it stood — not the pad's full set of numbers.
  assert.deepEqual(res.snapshot.marks,
    Object.fromEntries(state.cricketNumbers.map(n => [n, 0])),
    'the snapshot covers the board, and nothing else');
  assert.equal(p.runs, 0);
  assert.equal(p.marks[19], 0, 'and no mark is taken');
});

test('the bull is just another number on the board', () => {
  newGame();
  const p = state.players[0];
  assert.ok(BOARD.includes(BULL_NUMBER));
  assert.equal(processCricketScore(p, BULL_NUMBER, 2).scored, 0);
  assert.equal(p.marks[BULL_NUMBER], 2);
});

// --- Going out ---

test('closing the board and leading on points is a finish', () => {
  newGame();
  const p = state.players[0];
  BOARD.forEach(n => { p.marks[n] = 3; });
  p.runs = 100;
  assert.equal(cricketPlayerFinished(p), true);
  assert.equal(processCricketScore(p, 20, 1).finished, true);
  assert.equal(p.finished, true);
  // The position is counted before the finisher is marked, so the first one
  // out of two takes the second spot and the player left throwing is never
  // ranked — as in X01.
  assert.equal(p.currentGamePosition, 1, 'the one left throwing stays unranked');
});

test('closing the board while behind on points is not a finish', () => {
  newGame();
  const p = state.players[0];
  BOARD.forEach(n => { p.marks[n] = 3; });
  p.runs = 10;
  state.players[1].runs = 50;
  assert.equal(cricketPlayerFinished(p), false);
  assert.equal(processCricketScore(p, 20, 1).finished, false);
  assert.equal(p.finished, false);
});

test('one dart can put out everybody who can go out', () => {
  newGame();
  const [me, them] = state.players;
  BOARD.forEach(n => { me.marks[n] = 3; them.marks[n] = 3; });
  them.runs = 10;
  me.runs = 20;
  processCricketScore(me, 20, 1);
  assert.equal(me.finished, true, 'the one who threw it');
  assert.equal(them.finished, true, 'and the other, who was already able to');
});

// --- Hints ---

test('the suggestion closes bull first, then descends', () => {
  newGame();
  const p = state.players[0];
  assert.equal(cricketSuggestedNumber(p), BULL_NUMBER);
  p.marks[BULL_NUMBER] = 3;
  assert.equal(cricketSuggestedNumber(p), 20);
  p.marks[20] = 3;
  assert.equal(cricketSuggestedNumber(p), 19);
});

test('behind on points, a closed number still scoring comes first', () => {
  newGame();
  const [me, them] = state.players;
  them.runs = 200;
  me.marks[18] = 3; // closed and not closed by them — bank points there
  assert.equal(cricketSuggestedNumber(me), 18, 'the highest-value scoring number');
  assert.equal(cricketSuggestedNumber(them), BULL_NUMBER, 'the leader keeps closing');
});

test('a fully closed board has nothing to suggest', () => {
  newGame();
  const p = state.players[0];
  BOARD.forEach(n => { p.marks[n] = 3; });
  state.players[1].marks[15] = 3; // 15 is theirs to close, so the board is not closed
  assert.equal(cricketSuggestedNumber(p), null);
});

test('the number tint follows how far the board has gotten on it', () => {
  newGame();
  const [me, them] = state.players;
  assert.equal(cricketNumberStateClass(17), 'state-untouched');
  me.marks[17] = 1;
  assert.equal(cricketNumberStateClass(17), 'state-hit');
  me.marks[17] = 3;
  assert.equal(cricketNumberStateClass(17), 'state-closed');
  them.marks[17] = 3;
  assert.equal(cricketNumberStateClass(17), 'state-closed-all');
});

// --- CPU aim ---

test('the CPU aims at the triple of its suggestion, and the bulls-eye for the bull', () => {
  newGame();
  const p = state.players[0];
  assert.equal(cpuCricketIdeal(p), 'BE', 'the bull has no triple ring');
  p.marks[BULL_NUMBER] = 3;
  assert.equal(cpuCricketIdeal(p), 'T20');
});

test('with nothing left to close it banks on the highest open number', () => {
  newGame();
  const p = state.players[0];
  BOARD.forEach(n => { p.marks[n] = 3; });
  // Nothing is left for this player to close, so the bull — the highest
  // priority number the other player has not closed — is where the points are.
  assert.equal(cpuCricketIdeal(p), 'BE');
});

// --- Undo ---

test('undo puts the marks back the way the dart found them', () => {
  newGame();
  const p = state.players[0];
  p.marks[20] = 2;
  applyThrowToken('T20');
  submitScore();
  assert.equal(p.runs, 40, 'the overshoot scored');
  assert.equal(p.marks[20], 3);

  undoLast();
  assert.equal(p.marks[20], 2, 'the snapshot comes back, not a guess from the dart');
  assert.equal(p.runs, 0);
});

// Going out ends the game — cricket's everybody-closed check defers endGame,
// and undoLast refuses to run once the game is over — so a finish cannot be
// taken back through the board's own path. What undo has to get right is the
// marks: revertCricketDart restores the snapshot rather than guessing the
// marks back off the dart, which is wrong whenever the number was already
// closed and the dart scored points instead of a mark.
test('undo restores the marks snapshot a closed number scored points from', () => {
  newGame();
  const p = state.players[0];
  p.marks[20] = 3; // closed, and not by the other player — hits here are points
  applyThrowToken('T20');
  submitScore();
  assert.equal(p.runs, 60, 'three marks past three is 20 x 3');

  // The dart took the turn to its end, so undo pops it out and the snapshot
  // puts the board back rather than inferring marks from the dart.
  undoLast();
  assert.equal(p.marks[20], 3, 'the closed number stays closed');
  assert.equal(p.runs, 0, 'and the points are taken back off');
});

test('an ordinary dart leaves the turn open and undoable', () => {
  newGame();
  const p = state.players[0];
  p.marks[16] = 1;
  applyThrowToken('16');
  submitScore();
  assert.equal(p.marks[16], 2);
  assert.equal(state.history.length, 0, 'the turn is still being thrown');

  undoLast();
  assert.equal(p.marks[16], 1, 'the snapshot puts the mark back');
  assert.equal(state.history.length, 0);
  assert.equal(state.throwCount, 0, 'and the turn stays open');
});