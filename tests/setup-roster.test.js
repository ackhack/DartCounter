// ===========================
// DART COUNTER - Start Screen Roster Tests
// ===========================
// Run: node --test tests/
//
// The rule under test: going back to the start screen shows the players who
// just played, loser first and winner last — not the order they came in at.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// A minimal DOM: a name-inputs container plus the rows built for it, and just
// enough element API for the roster to be rebuilt onto.
function makeEl() {
  const children = [];
  const el = {
    children,
    value: '',
    dataset: {},
    textContent: '',
    disabled: false,
    style: { setProperty() {} },
    classList: {
      add() {},
      remove() {},
      toggle() {}
    },
    appendChild(child) { children.push(child); return child; },
    removeChild(child) { children.splice(children.indexOf(child), 1); },
    addEventListener() {},
    querySelector(sel) { return el._bySel[sel] || null; },
    _bySel: {}
  };
  // Clearing a container's markup empties it, as it does in the browser.
  Object.defineProperty(el, 'innerHTML', {
    get: () => '',
    set(value) { if (value === '') children.length = 0; }
  });
  return el;
}

const nameInputs = makeEl();
const document = {
  querySelector(sel) { return sel === '#name-inputs' ? nameInputs : makeEl(); },
  querySelectorAll() { return []; },
  createElement() {
    const el = makeEl();
    ['.name-input', '.cpu-toggle-btn', '.player-number', '.remove-player-btn']
      .forEach((sel) => { el._bySel[sel] = makeEl(); });
    return el;
  }
};
const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const SRC = ['constants.js', 'modes/mode-registry.js', 'modes/mode-x01.js', 'modes/mode-cricket.js', 'modes/mode-shanghai.js', 'modes/mode-hunter.js', 'state.js', 'polar.js', 'render.js', 'cpu.js',
  'scoring.js', 'undo.js', 'input.js', 'storage.js', 'setup.js', 'end-game.js',
  'game-flow.js']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'))
  .join('\n');

const EXPORT = `;globalThis.__t = { state, backToSetup, createPlayerRow };`;

// eslint-disable-next-line no-new-func
new Function('document', 'localStorage', SRC + EXPORT)(document, localStorage);

const { state, backToSetup, createPlayerRow } = globalThis.__t;

// A game that has just finished: the players are listed in the order the
// board holds them, and lastGamePosition is the placing they came in at —
// 0 is the winner, a higher number is worse. Here Bob lost and Cara won,
// which is the other way round from the order they stand in.
function playedGame() {
  state.mode = 'x01';
  state.gameStarted = true;
  state.gameOver = true;
  state.players = [
    { name: 'Bob', lastGamePosition: 2 },
    { name: 'Cara', lastGamePosition: 1 },
    { name: 'Alice', lastGamePosition: 0 }
  ].map((p, i) => ({
    id: i, name: p.name, color: '#fff', score: 301, turns: 0, runs: 0, marks: {},
    finished: false, hunterIndex: i, currentGamePosition: 0, isCpu: false,
    lastGamePosition: p.lastGamePosition
  }));
}

function rowNames() {
  return nameInputs.children.map(row => row.querySelector('.name-input').value);
}

test('back to the start screen re-orders the rows loser first', () => {
  playedGame();

  backToSetup();

  assert.deepEqual(rowNames(), ['Bob', 'Cara', 'Alice']);
  assert.equal(state.gameOver, false, 'the game is over');
});

test('the start screen is untouched when no game has been played', () => {
  nameInputs.children.length = 0;
  state.players = [];
  state.gameStarted = false;
  state.gameOver = false;

  backToSetup();

  assert.deepEqual(rowNames(), []);
});