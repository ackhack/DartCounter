// ===========================
// DART COUNTER - Cricket Mode
// ===========================
'use strict';

// The cricket board is whatever state.cricketNumbers holds — the selector on
// the start screen picks it, so it is a per-game setting and not a constant.
// Default: the standard 15-20 plus the bull.
const DEFAULT_CRICKET_NUMBERS = [15, 16, 17, 18, 19, 20, BULL_NUMBER];
// Closing/scoring order for a board (plans/cricketStrat.txt): bull first,
// then descending — the bull is the first target to close, the 20 the best
// bank. Any non-bull target can be picked from the selector in that order.
const CRICKET_ORDER = [BULL_NUMBER, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10,
  9, 8, 7, 6, 5, 4, 3, 2, 1];
const CRICKET_TARGET_MARKS = 3;
// Any number is a legal cricket target, so the picker offers all of them.
const MIN_CRICKET_NUMBERS = 2;
// The numbers the random shortcut draws from.
const CRICKET_RANDOM_POOL = [15, 16, 17, 18, 19, 20];

function cricketNumbers() {
  return state.cricketNumbers;
}

// The board in the strategy order the CPU and the suggestion hint walk.
function cricketPriority() {
  const numbers = cricketNumbers();
  const order = CRICKET_ORDER.filter(n => numbers.includes(n));
  return numbers.includes(BULL_NUMBER) ? order : order.filter(n => n !== BULL_NUMBER);
}

// The largest target on the board — the fallback aim when nothing is worth
// closing (cpuCricketIdeal).
function cricketHighestNumber() {
  return Math.max(...cricketNumbers());
}

function cricketAllPlayersClosed(value) {
  return state.players.every(p => (p.marks[value] || 0) >= CRICKET_TARGET_MARKS);
}

// --- Scoring ---

// A copy of the player's marks, the state before a dart is scored (undo
// restores it instead of guessing from the dart).
function cricketMarksSnapshot(player) {
  const marks = {};
  cricketNumbers().forEach(n => { marks[n] = player.marks[n] || 0; });
  return marks;
}

function processCricketScore(player, value, multiplier) {
  // undo restores the board as it stood before the dart, so the snapshot is
  // taken first.
  const snapshot = { marks: cricketMarksSnapshot(player), runs: player.runs };
  let scored = 0;

  // Only numbers on the board can be hit or scored.
  if (!cricketNumbers().includes(value)) return { scored, finished: false, snapshot };

  //only do scoring if not all players have closed the number
  if (!cricketAllPlayersClosed(value)) {

    // Score when hitting an already-closed target (4th hit onward) AND not all players have closed it
    const marksBefore = player.marks[value] || 0;
    if (marksBefore >= CRICKET_TARGET_MARKS) {
      scored = value * multiplier;
      player.runs += scored;
    } else {
      //calculate new marks and update player data
      const newMarks = marksBefore + multiplier;
      player.marks[value] = Math.min(newMarks, CRICKET_TARGET_MARKS);

      //if we scored more than 3 marks, the extra marks count as points if not all players have closed it
      if (newMarks > CRICKET_TARGET_MARKS && !cricketAllPlayersClosed(value)) {
        const extraMarks = newMarks - CRICKET_TARGET_MARKS;
        scored = value * extraMarks;
        player.runs += scored;
      }
    }
  }

  if (cricketPlayerFinished(player)) {
    player.finished = true;
    player.currentGamePosition = state.players.filter(p => !p.finished).length;
    cricketMultiplePlayerFinish();
    return { scored, finished: true, snapshot };
  }
  return { scored, finished: false, snapshot };
}

function cricketPlayerFinished(player) {
  //player can only finish if all numbers are closed and they have the most points or are tied for most points
  const allMarked = cricketNumbers().every(n => player.marks[n] >= CRICKET_TARGET_MARKS);
  const hasMostPoints = state.players.every(p => p === player || p.finished || p.runs <= player.runs);
  return allMarked && hasMostPoints;
}

function cricketMultiplePlayerFinish() {
  let anyFinished;
  do {
    anyFinished = false;
    //get every player that is not finished but can finish and finish them
    state.players.forEach(p => {
      if (!p.finished && cricketPlayerFinished(p)) {
        p.finished = true;
        anyFinished = true;
        p.currentGamePosition = state.players.filter(p => !p.finished).length;
      }
    });
  } while (anyFinished);
}

// --- Init ---

function initCricket() {
  state.players.forEach(p => {
    p.marks = {};
    cricketNumbers().forEach(n => p.marks[n] = 0);
  });
}

// Only the numbers on the cricket board are targetable — hide the rest and
// give the grid as many columns as the board has numbers, up to the 5 of
// the full pad, so it never strands a lone button on a row of its own.
function cricketBoardLayout() {
  const numbers = cricketNumbers();
  $$('.num-btn').forEach(btn => {
    btn.style.display = !numbers.includes(parseInt(btn.dataset.num)) ? 'none' : '';
  });
  $('.number-grid').classList.add('cricket-grid');
  $('.number-grid').style.setProperty('--cricket-cols', String(Math.min(numbers.length, 5)));
}

// --- Rendering ---

// Cricket — the number the active player should throw (plans/cricketStrat.txt):
// behind on points and holding a closed number an opponent has not closed yet
// (so it still scores): the highest-value such number in the priority order
// (bull, 20, 19, …, 15) — bank points to close the gap.
// otherwise: the first number in that same order the player has not closed
// yet — keep closing bull-first, then descending.
// Points are compared among the players still in the game (finished players
// are out of the race). null = nothing to show (the player is fully closed
// while not behind, or the board is fully closed).
function cricketSuggestedNumber(player) {
  const remaining = state.players.filter(p => !p.finished);
  const maxRuns = remaining.length > 0 ? Math.max(...remaining.map(p => p.runs)) : 0;
  if (player.runs < maxRuns) {
    for (const n of cricketPriority()) {
      if ((player.marks[n] || 0) >= CRICKET_TARGET_MARKS && !cricketAllPlayersClosed(n)) return n;
    }
  }
  for (const n of cricketPriority()) {
    if ((player.marks[n] || 0) < CRICKET_TARGET_MARKS) return n;
  }
  return null;
}

function cricketModeDisplay(player) {
  const target = cricketSuggestedNumber(player);
  if (target !== null) return modeTargetHtml(target);
  return null;
}

// Cricket — tint the selectable numbers with how far the board has gotten on
// them, same states as the scoreboard header.
function renderCricketNumberHighlight() {
  const btnFor = (n) => n === BULL_NUMBER
    ? $('.special-btn[data-special="bull"]')
    : $(`.num-btn[data-num="${n}"]`);

  // Every button carries the classes: the X01 checkout hint reuses .throw-slot
  // buttons inside the mode display, so they'd keep a state tint forever
  // otherwise.
  $$('.num-btn, .special-btn, .preset-btn').forEach(btn => {
    btn.classList.remove('state-hit', 'state-closed', 'state-closed-all');
  });

  cricketNumbers().forEach(n => {
    const cls = cricketNumberStateClass(n);
    if (cls === 'state-untouched') return;
    btnFor(n).classList.add(cls);
  });
}

// How far the board has gotten on one cricket number, as a state class:
// nobody has hit it, at least one player has marks on it but nobody closed
// it, somebody closed it, or everybody has.
function cricketNumberStateClass(n) {
  const marks = state.players.map(p => p.marks[n] || 0);
  if (marks.every(m => m === 0)) return 'state-untouched';
  if (marks.every(m => m >= CRICKET_TARGET_MARKS)) return 'state-closed-all';
  if (marks.some(m => m >= CRICKET_TARGET_MARKS)) return 'state-closed';
  return 'state-hit';
}

// The scoreboard replaces both the active player card (which only repeated the
// grid's Pts column) and the player list, so both hide and the grid takes the
// whole panel.
function setCricketLayout() {
  $('#active-player-card').style.display = 'none';
  $('#players-list').style.display = 'none';
  $('#cricket-marks-grid').style.display = '';
}

// Cricket scoreboard — in cricket it replaces the player list: the header
// row holds the numbers to hit, each player is a row with the 3 dots for
// each number (same dot states as the old per-player preview) and their
// points at the right.
function renderCricketMarksGrid() {
  const grid = $('#cricket-marks-grid');
  if (!grid) return;

  // Every player tied for most points gets the highlighted points color.
  const maxRuns = Math.max(0, ...state.players.filter(p => !p.finished).map(p => p.runs));

  let html = '<span class="marks-grid-corner"></span>';
  cricketNumbers().forEach(n => {
    html += `<span class="marks-grid-num ${cricketNumberStateClass(n)}">${n === BULL_NUMBER ? 'B' : n}</span>`;
  });
  html += '<span class="marks-grid-points-label">Pts</span>';

  const activeIdx = state.currentPlayerIndex;

  state.players.forEach((p, i) => {
    if (p.finished) return;

    // The active card is hidden in cricket, so this row carries the
    // "whose turn is it" highlight instead (same border cue as
    // .player-card.active, in the throwing player's own color).
    const active = i === activeIdx;
    const color = p.color || '';
    const activeStyle = active
      ? `border:2px solid ${color || 'var(--accent)'};border-radius:6px;`
      : 'border:2px solid transparent;';

    html += `<span class="marks-grid-name" style="color:${color};${activeStyle}">${p.name}${p.isCpu ? ' 🤖' : ''}</span>`;
    cricketNumbers().forEach(n => {
      const m = p.marks[n] || 0;
      let dots = '';
      for (let d = 0; d < CRICKET_TARGET_MARKS; d++) {
        const dotCls = cricketAllPlayersClosed(n) ? 'closed-all' : (m >= CRICKET_TARGET_MARKS ? 'closed' : (d < m ? 'filled' : ''));
        dots += `<span class="marks-grid-dot ${dotCls}"></span>`;
      }
      html += `<span class="marks-grid-cell" style="${activeStyle}">${dots}</span>`;
    });
    html += `<span class="marks-grid-points${p.runs === maxRuns ? ' leading' : ''}" style="${activeStyle}">${p.runs}</span>`;
  });

  grid.innerHTML = html;
}

// --- CPU aim ---

// The field the CPU aims at in cricket: the triple of the suggested number
// (cricketSuggestedNumber — the same hint the active player card shows:
// behind -> highest-value scoring number, else the first not-closed number in
// bull-first priority order). When that is null (player fully closed while not
// behind, or the board fully closed) it banks points on the highest-value
// number not closed by every player — its own marks there are already full,
// so every hit scores. The bull has no triple ring: the bulls-eye is its
// highest-value field (2 marks / 50 pts) and dominates for both closing and
// banking.
function cpuCricketIdeal(player) {
  let n = cricketSuggestedNumber(player);
  if (n === null) {
    n = cricketHighestNumber();
    for (const k of cricketPriority()) {
      if (!cricketAllPlayersClosed(k)) {
        n = k;
        break;
      }
    }
  }
  return n === BULL_NUMBER ? 'BE' : 'T' + n;
}

// --- Undo ---

function revertCricketDart(player, ctx) {
  // The dart went back to how it was before it was thrown — guessing the
  // marks from the dart fails when the number was already closed (or
  // closed by everybody), where a T20 scores points instead of a mark.
  if (ctx.marksBefore) {
    Object.assign(player.marks, ctx.marksBefore);
    player.runs = ctx.runsBefore;
  }

  // A player was out — take them back in unless the board still puts them out
  // (they may have been closed by somebody else's dart rather than this one).
  if (player.finished && !cricketPlayerFinished(player)) {
    player.finished = false;
    player.currentGamePosition = 0;
  }
  // Somebody else went out on this same dart (cricket closes several players
  // at once) — they were still in the game before it, so bring them back.
  state.players.forEach(p => {
    if (p !== player && p.finished && !cricketPlayerFinished(p)) {
      p.finished = false;
      p.currentGamePosition = 0;
    }
  });
}

MODES.cricket = {
  label: 'Cricket',
  optionsEl: '#cricket-options',
  init: initCricket,
  header: modeDefaultHeader,
  boardLayout: cricketBoardLayout,
  scoreDart: processCricketScore,
  // Cricket/Shanghai/Hunter: only darts that hit a scoring number count.
  turnTotal: modeScoringTurnTotal,
  //In Cricket if all players have closed, the game is practically over.
  afterPlayerSwitch: () => {
    if (!cricketNumbers().every(n => cricketAllPlayersClosed(n))) return false;
    deferAfterTurn(() => {
      cricketMultiplePlayerFinish();
      endGame();
    });
    return true;
  },
  activeScore: (player) => player.runs,
  modeDisplay: cricketModeDisplay,
  highlightNumbers: renderCricketNumberHighlight,
  setBoardLayout: setCricketLayout,
  renderScoreboard: renderCricketMarksGrid,
  // Cricket shows no last-turn history — the scoreboard is the whole picture.
  showTurnHistory: false,
  multPreview: () => false,
  aimDart: (player) => (player ? cpuCricketIdeal(player) : DEFAULT_PLAYER_AIM),
  cpuIdeal: cpuCricketIdeal,
  cpuAfterDart: () => {},
  revertDart: revertCricketDart,
  resultScore: (p) => p.runs,
  resultLine: (p) => `<span>${p.finished ? '✓ Closed' : 'In progress'}</span>
                 <span>${p.runs} points | ${p.turns} turns</span>`
};