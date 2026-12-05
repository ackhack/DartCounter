// ===========================
// DART COUNTER - Constants
// ===========================
'use strict';

const STORAGE_KEY_NAMES = 'dartcounter_player_names';
const STORAGE_KEY_STATS = 'dartcounter_stats';
const STORAGE_KEY_GAME = 'dartcounter_game';
const STORAGE_KEY_COLORS = 'dartcounter_player_colors';

// 16 visually distinct hues, all light enough to read as text on the dark
// navy background. Assignment is stable per player name (see startFirstGame).
// Ordered so the top colors are maximally distinct from each other — the
// usual 2–4 player games get the most different hues, similar hues only
// appear together in 8+ player games.
const PLAYER_COLORS = [
  '#60a5fa', // blue
  '#4ade80', // green
  '#facc15', // yellow
  '#f87171', // red
  '#e879f9', // fuchsia
  '#a78bfa', // violet
  '#a3e635', // lime
  '#f472b6', // pink
  '#fb923c', // orange
  '#2dd4bf', // teal
  '#38bdf8', // sky
  '#fbbf24', // amber
  '#22d3ee', // cyan
  '#34d399', // emerald
  '#818cf8', // indigo
  '#c084fc'  // purple
];
const BULL_NUMBER = 25;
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
// closing (cpuCricketIdeal, js/cpu.js).
function cricketHighestNumber() {
  return Math.max(...cricketNumbers());
}

// Random order over the board (plans/cricketAdvanced.txt), Fisher-Yates.
function shuffleNumbers(numbers) {
  const shuffled = [...numbers];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
// Shanghai 21: every number 1-20 in order, then the bull as the 21st target.
const SHANGHAI_TARGETS = [];
for (let i = 1; i <= 20; i++) SHANGHAI_TARGETS.push(i);
SHANGHAI_TARGETS.push(BULL_NUMBER);

// The targets this game plays in — 1-20 + bull, the same ring coming back
// down, or a shuffle. A random game keeps its drawn order for the whole game
// (state.shanghaiTargets, drawn in initGame) so replaying it plays the same
// round; the fixed orders need no state.
function shanghaiTargets() {
  if (state.shanghaiOrder === 'random') return state.shanghaiTargets;
  if (state.shanghaiOrder === 'down') return [...SHANGHAI_TARGETS].reverse();
  return SHANGHAI_TARGETS;
}
// Hunter (plans/hunterGamemode.txt): every player walks the same ring of
// numbers, offset around the board. Player 0 starts on the ring's first
// number, the next hunterGap() further along it, and so on.
const HUNTER_START = 1;
const HUNTER_OPPOSITE = 19;

// The ring hunter walks, in the order the numbers sit on the board, starting
// at 1 and climbing the 20/5 half clockwise (1, 6, 11, 16, 7, …) — the bull
// sits between 20 and 1, so it closes the ring. Index 0 is the first target,
// so a player who has not walked yet stands on 1.
const HUNTER_ORDER = [1, 6, 11, 16, 7, 12, 17, 8, 13, 18, 9, 14, 19, 10, 15,
  20, 5, 2, 3, 4, BULL_NUMBER];
// 1, 2, 3, ... 20, bull — the order the numbers are printed in, kept as the
// alternative the start screen offers.
const HUNTER_SEQUENTIAL_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
  15, 16, 17, 18, 19, 20, BULL_NUMBER];

// The ring this game walks.
function hunterRing() {
  return state.hunterOrder === 'sequential' ? HUNTER_SEQUENTIAL_ORDER : HUNTER_ORDER;
}
function hunterCycle() {
  return hunterRing().length;
}
// How far apart consecutive players start — the numbers opposite each other on
// the board, however this ring happens to order them.
function hunterGap() {
  const ring = hunterRing();
  const start = ring.indexOf(HUNTER_START);
  const opposite = ring.indexOf(HUNTER_OPPOSITE);
  return ((opposite - start) % ring.length + ring.length) % ring.length || 1;
}

// The target the player is on — their offset around the ring.
function hunterTarget(player) {
  const ring = hunterRing();
  const cycle = ring.length;
  return ring[(((player.hunterIndex % cycle) + cycle) % cycle)];
}

// The unfinished player furthest round the ring — the one to catch.
function hunterPlayerAhead(player) {
  return state.players
    .filter(p => p !== player && !p.finished)
    .sort((a, b) => hunterProgress(b) - hunterProgress(a))[0] || null;
}

// How far the player has walked around the ring — the hunter ranking.
function hunterProgress(player) {
  return Math.max(0, player.hunterIndex | 0);
}

const MIN_PLAYERS = 2;
const SCORES_PER_TURN = 3;
const MAX_X01_TURN = 180;
// Seconds to show the game-over results before the next game auto-starts.
const AUTO_RESTART_DELAY = 10;

// Pause before the CPU throws each dart, so its turn is watchable.
const CPU_THINK_DELAY = 1000;

function isX01() {
  return state.mode === 'x01';
}

function isCricket() {
  return state.mode === 'cricket';
}

function isShanghai() {
  return state.mode === 'shanghai';
}

function isHunter() {
  return state.mode === 'hunter';
}

function currentShanghaiTarget() {
  return shanghaiTargets()[state.shanghaiIndex];
}

// Generated placeholder names ("Player 1", "Player 2", ...) are anonymous:
// they must not land in the persistent stats nor prefill the setup screen.
function isDefaultPlayerName(name) {
  return /^Player \d+$/.test(name);
}

function cricketAllPlayersClosed(value) {
  return state.players.every(p => (p.marks[value] || 0) >= CRICKET_TARGET_MARKS);
}