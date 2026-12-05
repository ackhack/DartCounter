// ===========================
// DART COUNTER - Game Flow
// ===========================
'use strict';

// Generated CPU name that doesn't collide with names already taken.
function autoCpuName(seen) {
  let n = 1;
  let name = 'CPU';
  while (seen.has(name.toLowerCase())) name = 'CPU ' + (++n);
  return name;
}

function startFirstGame() {
  const rows = $$('.name-input-wrapper');

  // Collect names + CPU flags. Empty CPU rows get generated "CPU" / "CPU 2"
  // / ... names that can't collide with what was typed.
  const players = [];
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isCpu = !!row.querySelector('.cpu-toggle-btn.active');
    const typed = row.querySelector('.name-input').value.trim();
    const name = typed || (isCpu ? autoCpuName(seen) : `Player ${i + 1}`);

    // Reject duplicate names (case-insensitive) — name-keyed aggregates
    // (stats entries, the modal's per-name best-turn map) would collide.
    const key = name.toLowerCase();
    if (seen.has(key)) {
      alert(`Duplicate player name: "${name}" — every player needs a unique name.`);
      return;
    }
    seen.add(key);
    players.push({ name, isCpu });

    // Save new names to localStorage for future suggestions (skip generated
    // defaults like "Player 1" and auto-generated "CPU" names).
    if (typed && !isDefaultPlayerName(name) && !playerNames.includes(name) && playerNames.length < 20) {
      playerNames.push(name);
      savePlayerNames();
      renderPlayerSuggestions();
    }
  }

  const roster = players.map(({ name, isCpu }, i) => ({
    id: i,
    name,
    color: colorForPlayer(name, i),
    score: state.x01Start,
    turns: 0,
    runs: 0,
    marks: {},
    finished: false,
    hunterIndex: i,
    currentGamePosition: 0,
    isCpu
  }));
  savePlayerColors(playerColors);

  //start game with default order
  initGame(roster);
}

// The players in the order of the last game — loser first, winner last.
// Color and the CPU flag follow the player, not the position, across the
// reshuffle.
function playersInLastGameOrder() {
  return [...state.players]
    .sort((a, b) => b.lastGamePosition - a.lastGamePosition)
    .map((p, i) => ({
      id: i,
      name: p.name,
      color: p.color,
      score: state.x01Start,
      turns: 0,
      runs: 0,
      marks: {},
      finished: false,
      hunterIndex: p.hunterIndex,
      currentGamePosition: 0,
      isCpu: p.isCpu
    }));
}

function replayGame() {
  initGame(playersInLastGameOrder());
}

function initGame(players) {
  //cleanup last game
  $('#end-modal').classList.add('hidden');
  clearInput();
  clearAutoRestart();
  clearCpuTurn();

  // Initialize players
  state.players = players;

  // Shanghai's target progression starts from scratch.
  state.shanghaiIndex = 0;
  state.shanghaiTurnsAtNumber = 0;

  // The mode sets up what it needs for this game (draws, ring offsets,
  // marks), shapes the input panel around it, and resets anything a previous
  // game's layout hid.
  const m = mode();
  if (m.init) m.init();
  if (m.boardLayout) m.boardLayout();
  if (m.setBoardLayout) m.setBoardLayout();
  $$('.num-btn').forEach(btn => { btn.style.display = ''; });
  $('.number-grid').classList.remove('cricket-grid');

  // Quick-turn presets are X01 checkout combos — hide them where they do not
  // apply.
  $('#preset-section').style.display = m.showPresets ? '' : 'none';

  state.currentPlayerIndex = 0;
  state.throwCount = 0;
  state.round = 1;
  state.history = [];
  state.throwLog = [];
  state.gameStarted = true;
  state.gameOver = false;
  state._currentPlayerTurn = null;

  showScreen('game');
  updateUndoButton();
  renderGame();

  // If the first player is the computer, start its turn.
  maybeScheduleCpuDart();
}

// The color a player keeps for themselves: their stored one if no other
// saved player already has it, otherwise the first palette color free across
// all of localStorage (colors stay unique across saved players, not just this
// game; past the palette they wrap). The map is written back as we go, so a
// color freed earlier in the roster can be reused later in it.
function colorForPlayer(name, index) {
  const key = name.toLowerCase();
  const stored = playerColors[key];
  const takenByAnother = Object.entries(playerColors).some(([k, c]) => k !== key && c === stored);
  let color = stored;
  if (!stored || takenByAnother) {
    color = PLAYER_COLORS.find(c => !Object.values(playerColors).includes(c))
      || PLAYER_COLORS[index % PLAYER_COLORS.length];
    playerColors[key] = color;
  }
  return color;
}

// The rows on the start screen wear their stored colors. Called on load and
// again after every game — back to the setup screen the colors may have been
// reassigned, so the rows can no longer be trusted to still show them.
function refreshSetupColors() {
  $$('.name-input-wrapper').forEach(applyRowColor);
}

function backToSetup() {
  $('#end-modal').classList.add('hidden');
  clearAutoRestart();
  clearCpuTurn();
  state.gameStarted = false;
  state.gameOver = false;
  showScreen('setup');
  renderSetupRoster();
  refreshSetupColors();
}

// The start screen's rows mirror the game that just ended: the same players,
// loser first and winner last, ready to throw the next one. The rows are
// rebuilt from the played roster rather than from the old rows, so a player
// who added or removed one keeps that change.
function renderSetupRoster() {
  if (!state.players.length) return;
  const roster = [...state.players].sort((a, b) => b.lastGamePosition - a.lastGamePosition);
  const container = $('#name-inputs');
  container.innerHTML = '';
  roster.forEach((p, i) => {
    const row = createPlayerRow(i);
    const input = row.querySelector('.name-input');
    // Generated names stand in for nobody — leave them for the user to fill in.
    if (!isDefaultPlayerName(p.name)) input.value = p.name;
    if (p.isCpu) row.querySelector('.cpu-toggle-btn').classList.add('active');
    container.appendChild(row);
  });
  syncCountButtons(roster.length);
  updateRemoveButtons();
  updateCpuUi();
}

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}