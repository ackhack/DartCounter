// ===========================
// DART COUNTER - Mode Test Harness
// ===========================
'use strict';

// Loads the whole js/ tree the way index.html does — script-scoped
// `let`/`const` evaluated into one function scope so the files see each other
// — with the DOM and localStorage stubbed out, and hands the internals back.
// Every mode file has to be in SRC; a new one goes here and in the other
// hardcoded test file lists.

// Every selector resolves to a throwaway element — the app pokes .disabled,
// .classList and .style on the buttons its render pass touches.
const stubEl = () => ({
  classList: { add() {}, remove() {}, toggle() {} },
  style: { setProperty() {}, display: '' },
  dataset: {},
  setAttribute() {},
  getAttribute: () => null,
  appendChild() {},
  scrollIntoView() {}
});

// What a stubbed element reports for getAttribute, read off the selector the
// caller asked for — the render passes read data-num and data-special off the
// buttons they tint.
function attrFor(sel, attr) {
  const m = String(sel).match(/\[data-([a-z]+)="?([^"\]]*)"\]/);
  return m && m[1] === attr ? m[2] : null;
}

function loadModeSources({ mode = 'x01', exports: names = [] } = {}) {
  const fs = require('fs');
  const path = require('path');
  const files = ['constants.js', 'modes/mode-registry.js', 'modes/mode-x01.js',
    'modes/mode-cricket.js', 'modes/mode-shanghai.js', 'modes/mode-hunter.js',
    'state.js', 'polar.js', 'render.js', 'cpu.js', 'scoring.js', 'undo.js',
    'input.js', 'game-flow.js', 'storage.js', 'end-game.js'];
  const src = files.map(f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8')).join('\n');

  const document = {
    querySelector: (sel) => {
      const el = stubEl();
      el.getAttribute = (a) => attrFor(sel, a);
      return el;
    },
    querySelectorAll: () => [],
    createElement: stubEl
  };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

  // The evaluated scope keeps its own `state`/`input` — globalThis.state is a
  // different, empty object — so both are handed back explicitly.
  const exportLine = ';Object.assign(globalThis, { state, input, mode, MODES, SCORES_PER_TURN,'
    + names.join(', ') + ' });';

  // eslint-disable-next-line no-new-func
  new Function('document', 'localStorage', src + exportLine)
    (document, localStorage);

  globalThis.state.mode = mode;
  return globalThis;
}

module.exports = { loadModeSources, stubEl };