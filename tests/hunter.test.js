// ===========================
// DART COUNTER - Hunter Mode Tests
// ===========================
// Run: node --test tests/
//
// Drives the whole hunter flow through the real scoring + undo path
// (applyThrowToken -> submitScore -> undoLast) on a stubbed state: walking
// the ring, scoring, the overtake, elimination, the last-player-standing
// win, and undoing an overtake back out.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// Every selector resolves to a throwaway element — the app pokes .disabled
// and .classList on the buttons its render pass touches.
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

// state.js reads localStorage at load (stats, colors, names) — stub it before
// the sources are evaluated. The stubs are function-scoped, so the eval below
// resolves them without touching the real globals.
const SRC = ['constants.js', 'modes/mode-registry.js', 'modes/mode-x01.js', 'modes/mode-cricket.js', 'modes/mode-shanghai.js', 'modes/mode-hunter.js', 'state.js', 'polar.js', 'render.js', 'cpu.js',
  'scoring.js', 'undo.js', 'input.js', 'game-flow.js', 'storage.js']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'))
  // The files are script-scoped `let`/`const` — concatenated into one
  // function scope they see each other, and the last line hands the
  // internals back out.
  .join('\n');

const EXPORT = `;Object.assign(globalThis, { state, input, HUNTER_START,`
  + ` HUNTER_START, hunterGap, hunterCycle, HUNTER_ORDER, HUNTER_SEQUENTIAL_ORDER, hunterTarget, hunterProgress, BULL_NUMBER,`
  + ` isHunter, applyThrowToken, submitScore, undoLast, cpuHunterIdeal });`;

// eslint-disable-next-line no-new-func
new Function('document', 'localStorage', SRC + EXPORT)(document, localStorage);

const state = globalThis.state;
const input = globalThis.input;
const { hunterGap, hunterCycle, hunterTarget, HUNTER_ORDER, BULL_NUMBER } = globalThis;
const { applyThrowToken, submitScore, undoLast, cpuHunterIdeal } = globalThis;

// Mute the scoring pass's debug logging.
const realLog = console.log;
console.log = () => {};

function newGame(playerCount = 2) {
  state.mode = 'hunter';
  state.hunterOrder = 'board';
  state.gameStarted = true;
  state.gameOver = false;
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state._currentPlayerTurn = null;
  state.players = Array.from({ length: playerCount }, (_, i) => ({
    id: i,
    name: 'P' + i,
    color: '#fff',
    score: 0,
    turns: 0,
    runs: 0,
    marks: {},
    finished: false,
    hunterIndex: (i * hunterGap()) % hunterCycle(),
    currentGamePosition: 0,
    isCpu: false
  }));
}

// Throw one dart for the current player.
function dart(token) {
  applyThrowToken(token);
  submitScore();
  // The throw counter only resets once the 3-second turn pause expires; a
  // synchronous test has to do it by hand to start the next turn.
  state.throwCount = 0;
}

// Throw a whole turn (three darts) for the current player.
function turn(tokens) {
  for (const t of tokens) dart(t);
}

test('players start offset around the ring', () => {
  newGame(2);
  assert.equal(hunterTarget(state.players[0]), 1);
  assert.equal(hunterTarget(state.players[1]), 19);

  newGame(4);
  // Ten apart round the twenty-number ring leaves players 2 and 3 standing
  // on the same number as players 0 and 1.
  assert.deepEqual(state.players.map(hunterTarget), [1, 19, 1, 19]);
});

test('the ring hops between the two halves of the board', () => {
  assert.deepEqual(HUNTER_ORDER,
    [1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5, 20]);
  // Every number on the board is a target exactly once, and the bull is not.
  const numbers = new Set(HUNTER_ORDER);
  assert.equal(numbers.size, HUNTER_ORDER.length);
  for (let n = 1; n <= 20; n++) assert.ok(numbers.has(n), n + ' is a target');
  assert.ok(!numbers.has(BULL_NUMBER), 'the bull is no target');

  // The ring wraps — after 20 it is back on 1.
  newGame();
  state.players[0].hunterIndex = HUNTER_ORDER.length - 1;
  assert.equal(hunterTarget(state.players[0]), 20);
  state.players[0].hunterIndex = HUNTER_ORDER.length;
  assert.equal(hunterTarget(state.players[0]), 1, 'the ring wraps');
});

test('the sequential ring is the alternative', () => {
  newGame(2);
  state.hunterOrder = 'sequential';
  state._currentPlayerTurn = null;
  // The same numbers, but spread ten apart rather than by board distance.
  assert.deepEqual(state.players.map(hunterTarget), [1, 11]);
  dart('1');
  assert.equal(hunterTarget(state.players[0]), 2, 'sequential walks 1, 2, 3 ...');
});

test('a dart on your own target walks you on and scores', () => {
  newGame();
  dart('1');
  assert.equal(state.players[0].runs, 1);
  assert.equal(hunterTarget(state.players[0]), 18);

  dart('6');
  dart('11');
  dart('16');
  assert.equal(hunterTarget(state.players[0]), 18, 'a miss does not walk you on');
  assert.equal(state.players[0].runs, 1);
});

test('any multiplier counts as hitting the number', () => {
  newGame();
  dart('D1');
  assert.equal(state.players[0].runs, 2);
  assert.equal(hunterTarget(state.players[0]), 18);

  newGame();
  dart('T1');
  assert.equal(state.players[0].runs, 3);
  assert.equal(hunterTarget(state.players[0]), 18);
});

test('the bull is off the board', () => {
  newGame();
  dart('Bull');
  assert.equal(state.players[0].runs, 0, 'the bull is no target');
  assert.equal(hunterTarget(state.players[0]), 1);

  // The ring wraps 20 back onto 1.
  newGame();
  state.players[0].hunterIndex = hunterCycle() - 1;
  dart('20');
  assert.equal(state.players[0].runs, 20);
  assert.equal(state.players[0].hunterIndex, hunterCycle());
  assert.equal(hunterTarget(state.players[0]), 1, 'the ring wraps');
});

test('hitting the number of the player ahead takes them out', () => {
  newGame();
  // Player 0 on 1, player 1 on 19 (ahead). Miss own target, hit 19.
  dart('6');
  dart('19');
  assert.equal(state.players[1].finished, true);
  // The hunt leaves the passer one number past the one they took out.
  assert.equal(hunterTarget(state.players[0]), 7);
});

test('the overtake takes the passer one number past the hunted one', () => {
  newGame();
  dart('6');       // p0 misses 1
  dart('19');      // p0 hits the number p1 is standing on
  assert.equal(state.players[1].finished, true);
  // p0 stands one number past the number they took p1 out on.
  assert.equal(hunterTarget(state.players[0]), 7);
});

test('the last player standing wins', () => {
  newGame();
  // p0 walks on to 6; p1 never walks on and is still standing on 19.
  turn(['1', '18', '4']);
  state.currentPlayerIndex = 1;
  turn(['13', '6', '10']);
  // p0's next turn opens with a miss and takes p1 out on 19.
  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  turn(['15', '19', '19']);

  assert.equal(state.players[0].finished, true, 'the survivor is the winner');
  assert.equal(hunterTarget(state.players[0]), 13, 'standing where the hunt left them');
  assert.equal(state.gameOver, false, 'the win is deferred behind the turn-end timer');
});

test('undo walks the ring back', () => {
  newGame();
  dart('1');
  assert.equal(hunterTarget(state.players[0]), 18);
  state.throwCount = 3; // end of turn, so the next dart starts a new one
  undoLast();
  assert.equal(hunterTarget(state.players[0]), 1);
  assert.equal(state.players[0].runs, 0);
});

test('undo brings the eliminated player back where they stood', () => {
  newGame();
  // The overtake lands as the third dart of a turn, so undo pops the last
  // dart of the turn it was thrown in.
  turn(['6', '11', '16']);
  turn(['7', '12', '17']);
  dart('19');
  assert.equal(state.players[1].finished, true);
  // p0 is standing one number past the number they took p1 out on.
  assert.equal(hunterTarget(state.players[0]), 7);

  undoLast();
  assert.equal(state.players[1].finished, false, 'the hunted player is back in the game');
  assert.equal(hunterTarget(state.players[1]), 19, 'back on their own number');
  assert.equal(state.players[0].hunterIndex, 10,
    'the passer steps back off the number they took');
  assert.equal(state.players[0].runs, 0, 'the overtake dart scored nothing');
});

test('the CPU aims at its own target', () => {
  newGame();
  assert.equal(cpuHunterIdeal(state.players[0]), 'T1');
  assert.equal(cpuHunterIdeal(state.players[1]), 'T19');
  state.players[0].hunterIndex = hunterCycle() - 1;
  assert.equal(cpuHunterIdeal(state.players[0]), 'T20', '20 closes the ring');
});

console.log = realLog;