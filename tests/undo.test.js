// ===========================
// DART COUNTER - Undo Tests
// ===========================
// Run: node --test tests/
//
// The rule under test: undoing a dart must not leave a player out of the game
// unless the darts they are still throwing would put them back out anyway.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const stubEl = () => ({
  classList: { add() {}, remove() {}, toggle() {} },
  style: { setProperty() {} },
  appendChild() {},
  scrollIntoView() {}
});

const document = {
  querySelector: stubEl,
  querySelectorAll: () => [],
  createElement: stubEl
};
const localStorage = {
  getItem: () => null,
  setItem() {},
  removeItem() {}
};

const SRC = ['constants.js', 'modes/mode-registry.js', 'modes/mode-x01.js', 'modes/mode-cricket.js', 'modes/mode-shanghai.js', 'modes/mode-hunter.js', 'state.js', 'polar.js', 'render.js', 'cpu.js',
  'scoring.js', 'undo.js', 'input.js', 'game-flow.js', 'storage.js']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'))
  .join('\n');

const EXPORT = `;Object.assign(globalThis, { state, input, applyThrowToken,`
  + ` submitScore, undoLast, CRICKET_TARGET_MARKS });`;

// eslint-disable-next-line no-new-func
new Function('document', 'localStorage', SRC + EXPORT)(document, localStorage);

const state = globalThis.state;
const input = globalThis.input;
const { applyThrowToken, submitScore, undoLast, CRICKET_TARGET_MARKS } = globalThis;


console.log = () => {};

function newGame(mode, playerCount = 2) {
  state.mode = mode;
  state.gameStarted = true;
  state.gameOver = false;
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state._currentPlayerTurn = null;
  state.shanghaiOrder = 'up';
  state.shanghaiIndex = 0;
  state.shanghaiTurnsAtNumber = 0;
  state.shanghaiTargets = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    16, 17, 18, 19, 20, 25];
  state.x01Start = 501;
  state.players = Array.from({ length: playerCount }, (_, i) => ({
    id: i,
    name: 'P' + i,
    color: '#fff',
    score: 501,
    turns: 0,
    runs: 0,
    marks: {},
    finished: false,
    hunterIndex: i,
    currentGamePosition: 0,
    isCpu: false
  }));
}

function dart(token) {
  applyThrowToken(token);
  submitScore();
  state.throwCount = 0;
}

function turn(tokens) {
  for (const t of tokens) dart(t);
}

// Throw at a specific player. The turn counter only resets once the end-of-turn
// pause expires, so a synchronous test has to hand the turn over itself.
function throwAt(index, tokens) {
  state.currentPlayerIndex = index;
  state.throwCount = 0;
  for (const t of tokens) dart(t);
}

// Hand the turn on to `index` the way submitScore does — the turn just thrown
// is history and the rotation moves past anybody who went out.
function handTurnOver(index) {
  const t = state._currentPlayerTurn;
  state._currentPlayerTurn = null;
  state.history.push(t);
  state.throwCount = 0;
  state.currentPlayerIndex = index;
}

test('x01: undoing the finishing dart puts the player back in', () => {
  newGame('x01');
  turn(['T20', 'T20', 'T20']);
  throwAt(1, ['T20', 'T20', '25']);
  throwAt(0, ['T20', 'T20', '25']);
  // 176 left: a 180 clears it, so one dart short of the checkout.
  assert.equal(state.players[0].score, 176);
  assert.equal(state.players[0].finished, false);

  // A trey 20 and a bull take it to 91 — the standard checkout.
  throwAt(0, ['T20', '25']);
  assert.equal(state.players[0].score, 91, 'just short of the checkout');

  // The checkout dart falls short, so it cannot go out on this turn.
  throwAt(0, ['T20', '15', '1']);
  assert.equal(state.players[0].score, 15, 'the checkout dart landed short');

  throwAt(0, ['5', '5', '5']);
  assert.equal(state.players[0].finished, true, 'the dart finished the player');

  // p1 throws on after p0 went out, then the turn passes back round.
  throwAt(1, ['T20', 'T20', 'T20']);
  handTurnOver(0);

  // Undo reaches back over p1's whole turn to the turn that went out, so p0
  // is in the game again — they have not played since they finished.
  for (let i = 0; i < 3; i++) undoLast();
  undoLast();
  assert.equal(state.players[0].finished, false, 'undo puts them back in the game');
  assert.equal(state.players[0].score, 5, 'the finishing dart is taken back');
  assert.equal(state.currentPlayerIndex, 0, 'the turn is handed to the player who went out');

  // Their remaining darts come back one at a time, and undo keeps walking back
  // through the turns before it — 26 left at the checkout, then the turn that
  // opened it, then the 176.
  for (let i = 0; i < 7; i++) undoLast();
  assert.equal(state.players[0].score, 176, 'undo walks back to the turn before');
});

test('cricket: undoing a finish brings the player back in', () => {
  newGame('cricket');
  const numbers = [15, 16, 17, 18, 19, 20, 25];
  // p0 closes the board while running up points, so every number's surplus
  // marks convert to score and they finish as the top scorer.
  throwAt(0, ['T25', 'T25', 'T25']);
  numbers.filter(n => n !== 25).forEach(n => { throwAt(0, [`T${n}`, `T${n}`, '25']); });
  assert.equal(state.players[0].finished, true, 'closing the board on top finishes p0');
  assert.ok(state.players[0].runs > 0, 'p0 is ahead on points');

  // p1 closes the board behind them on points, level with p0 — the closing
  // dart of 25 is the one that takes them out.
  throwAt(1, numbers.slice(0, -1).flatMap(n => [`T${n}`, `T${n}`, `T${n}`]));
  assert.equal(state.players[1].finished, false, 'p1 is still one number short');
  assert.equal(state.players[1].runs, 0, 'without any points');

  throwAt(1, ['0', '0', 'D25']);
  assert.equal(state.players[1].finished, true, 'closing the board finishes p1');

  undoLast();
  assert.equal(state.players[1].finished, false, 'undo puts the finished player back in');
  assert.equal(state.players[1].marks[25], 1, 'and takes the closing mark back');
  assert.equal(state.players[0].finished, true, 'p0 was already out and stays out');
});

test('x01: undoing a busted turn restores the turn’s darts one by one', () => {
  newGame('x01');
  state.players[0].score = 121;
  // 61 left, two scoring darts land, the third drops below zero: the bust
  // unwinds the whole turn at once, so undo has to take the entire turn back.
  throwAt(0, ['T20', 'T20', 'T20']);
  assert.equal(state.players[0].score, 121, 'the bust reverted the score');
  // A completed turn — bust or not — lands in history the moment it fills,
  // the synchronous harness aside.
  assert.ok(state.history.at(-1).throws.some(t => t.includes('BUST')));
  state.throwCount = 0; // hand the turn on the way the pause does

  // The first two undos take back the bust's auto-miss fillers and leave the
  // turn still flagged; the bust itself is undone in one step — every dart of
  // the turn counts again at once, which is the path that used to crash.
  undoLast();
  undoLast();
  assert.ok(state._currentPlayerTurn.throws.some(t => t.includes('BUST')), 'still busted');
  assert.equal(state.players[0].score, 121, 'the bust still stands');

  undoLast();
  assert.equal(state.players[0].score, 1, 'the bust unwound the whole turn in one step');
  assert.ok(!state._currentPlayerTurn.throws.some(t => t.includes('BUST')));
});

test('shanghai: an instant win can be undone however the board looks', () => {
  newGame('shanghai');
  // Single, double and triple of target 1 in one turn is an instant win, even
  // though all three marks would still be there after a normal dart.
  turn(['1', 'D1', 'T1']);
  assert.equal(state.players[0].finished, true);

  undoLast();
  assert.equal(state.players[0].finished, false, 'the instant win is taken back');
});