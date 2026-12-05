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
// Random order over the board (plans/cricketAdvanced.txt), Fisher-Yates.
function shuffleNumbers(numbers) {
  const shuffled = [...numbers];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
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

// Generated placeholder names ("Player 1", "Player 2", ...) are anonymous:
// they must not land in the persistent stats nor prefill the setup screen.
function isDefaultPlayerName(name) {
  return /^Player \d+$/.test(name);
}
