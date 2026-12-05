// ===========================
// DART COUNTER - Event Listeners & Setup Screen
// ===========================
'use strict';

function setupEventListeners() {
  // Mode selection
  $$('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.mode = btn.dataset.mode;
      updateSetupVisibility();
    });
  });

  // Cricket board: the number picker (any number is targetable, 2 or more)
  // and its random/reset shortcuts.
  renderCricketNumberPicker();
  $('#cricket-random-btn').addEventListener('click', () => {
    state.cricketNumbers = shuffleNumbers(CRICKET_RANDOM_POOL);
    renderCricketNumbers();
  });
  $('#cricket-reset-btn').addEventListener('click', () => {
    state.cricketNumbers = [...DEFAULT_CRICKET_NUMBERS];
    renderCricketNumbers();
  });
  // Coming back from a game: the board can have been edited since the start
  // screen was built, so the selection is re-read on every arrival.
  $('#back-btn').addEventListener('click', renderCricketNumbers);

  // CPU difficulty slider (shown while at least one CPU is on)
  const cpuSlider = $('#cpu-difficulty');
  cpuSlider.addEventListener('input', () => {
    state.cpuDifficulty = parseInt(cpuSlider.value);
    $('#cpu-difficulty-value').textContent = cpuSlider.value;
  });

  // Shanghai target order
  $$('.order-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.order-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.shanghaiOrder = btn.dataset.order;
    });
  });

  // Hunter ring order
  $$('.hunter-order-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.hunter-order-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.hunterOrder = btn.dataset.order;
    });
  });

  // X01 score selection
  $$('.score-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.score-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.x01Start = parseInt(btn.dataset.score);
    });
  });

  // Player count (quick shortcuts — the real roster is whatever rows exist)
  $$('.count-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      renderNameInputs(parseInt(btn.dataset.count));
      updateNameInputs();
    });
  });

  // Add player (no upper limit)
  $('#add-player-btn').addEventListener('click', addPlayerRow);

  // Start game
  $('#start-game-btn').addEventListener('click', startFirstGame);

  // Stats screen
  $('#view-stats-btn').addEventListener('click', () => {
    renderStatsScreen();
    showScreen('stats');
  });
  $('#stats-back-btn').addEventListener('click', () => showScreen('setup'));

  // End game buttons
  $('#back-btn').addEventListener('click', backToSetup);
  $('#replay-btn').addEventListener('click', replayGame);
  // Leaving a finished game takes the last result with you: the rows come back
  // in the order the players finished, ready to throw the next one.
  $('#back-to-setup-btn').addEventListener('click', () => {
    if (!state.gameOver) return backToSetup();
    initGame(playersInLastGameOrder());
    backToSetup();
  });
  // Stop the auto-restart countdown and stay on the results modal.
  $('#cancel-restart-btn').addEventListener('click', clearAutoRestart);

  // Number buttons
  $$('.num-btn').forEach(btn => {
    btn.addEventListener('click', () => selectNumber(parseInt(btn.dataset.num)));
  });

  // Multiplier buttons
  $$('.mult-btn').forEach(btn => {
    btn.addEventListener('click', () => selectMultiplier(parseInt(btn.dataset.mult)));
  });

  // Special buttons
  $$('.special-btn').forEach(btn => {
    btn.addEventListener('click', () => selectSpecial(btn.dataset.special));
  });

  // Submit / Undo / Skip turn
  $('#undo-btn').addEventListener('click', undoLast);
  $('#next-btn').addEventListener('click', skipToNextPlayer);

  // Quick-turn presets (X01) — submit a full 3-dart turn in one tap
  $$('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => submitPresetTurn(btn.dataset.turn.split(/\s+/)));
  });

  // Fullscreen (mobile browsers only expose it from a user gesture)
  $('#setup-fullscreen-btn').addEventListener('click', toggleFullscreen);
  $('#fullscreen-btn').addEventListener('click', toggleFullscreen);
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else if (el.requestFullscreen) {
    el.requestFullscreen();
  }
}

function updateSetupVisibility() {
  const modeNames = { x01: 'X01', cricket: 'Cricket', shanghai: 'Shanghai', hunter: 'Hunter' };
  $('#game-mode-label').textContent = modeNames[state.mode] || state.mode;

  const x01Opts = $('#x01-options');
  if (x01Opts) {
    x01Opts.style.display = isX01() ? 'block' : 'none';
  }
  $('#cricket-options').style.display = isCricket() ? 'block' : 'none';
  $('#shanghai-options').style.display = isShanghai() ? 'block' : 'none';
  $('#hunter-options').style.display = isHunter() ? 'block' : 'none';

  updateCpuUi();
}

// Every number that can be put on the board — the bull first, then the
// numbers descending. The bull is one of them: a board without one cannot be
// closed, so it is on by default but a deliberate untoggle keeps it off.
function cricketPickableNumbers() {
  return CRICKET_ORDER.filter(n => n >= MIN_CRICKET_NUMBERS);
}

function renderCricketNumberPicker() {
  const picker = $('#cricket-number-picker');
  cricketPickableNumbers().forEach(n => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'num-btn';
    btn.textContent = n === BULL_NUMBER ? 'B' : String(n);
    btn.setAttribute('data-cricket-num', String(n));
    btn.addEventListener('click', () => toggleCricketNumber(n));
    picker.appendChild(btn);
  });
  renderCricketNumbers();
}

// The selection as it stands: buttons, the summary line and the minimum.
function renderCricketNumbers() {
  updateCricketPickerButtons();
  const summary = $('#cricket-numbers-summary');
  if (summary) {
    summary.textContent = `${cricketNumbers().length} numbers · ${
      cricketNumbers().includes(BULL_NUMBER) ? 'with bull' : 'no bull'}`;
  }
}

function toggleCricketNumber(n) {
  const selected = cricketNumbers().includes(n);
  if (selected && cricketNumbers().length <= MIN_CRICKET_NUMBERS) return;
  const next = selected
    ? cricketNumbers().filter(x => x !== n)
    : [...cricketNumbers(), n];
  state.cricketNumbers = CRICKET_ORDER.filter(x => next.includes(x));
  renderCricketNumbers();
}

// Selected buttons mirror the current board; at the minimum the ones that
// would drop the board below it are disabled (the bull among them).
function updateCricketPickerButtons() {
  const numbers = cricketNumbers();
  const locked = numbers.length <= MIN_CRICKET_NUMBERS;
  $$('#cricket-number-picker .num-btn').forEach(btn => {
    const n = Number(btn.getAttribute('data-cricket-num'));
    btn.classList.toggle('active', numbers.includes(n));
    btn.disabled = locked && numbers.includes(n);
  });
}

// CPU controls: the row toggles are available in every mode, and the
// difficulty section appears once at least one CPU player is selected.
function updateCpuUi() {
  const anyCpu = $$('.cpu-toggle-btn.active').length > 0;
  $('#cpu-options').style.display = anyCpu ? 'block' : 'none';
}

function renderPlayerSuggestions() {
  const datalist = $('#player-name-suggestions');
  datalist.innerHTML = '';
  playerNames.forEach(name => {
    const option = document.createElement('option');
    option.value = name;
    datalist.appendChild(option);
  });
}

// Show the row's name color — the input text and the number badge that stands
// in for the player — as soon as the user types or restores a known name.
function applyRowColor(wrapper) {
  const input = wrapper.querySelector('.name-input');
  const badge = wrapper.querySelector('.player-number');
  const color = playerColors[input.value.trim().toLowerCase()] || '';
  input.style.color = color;
  if (badge) {
    if (color) badge.style.setProperty('background', color);
  }
}

function createPlayerRow(i) {
  const wrapper = document.createElement('div');
  wrapper.className = 'name-input-wrapper';
  wrapper.innerHTML = `
    <span class="player-number">${i + 1}</span>
    <input type="text" class="name-input" data-index="${i}" placeholder="Player ${i + 1}" maxlength="12" list="player-name-suggestions">
    <button class="cpu-toggle-btn" title="Play this player as the computer">🤖</button>
    <button class="remove-player-btn" title="Remove player">✕</button>
  `;
  wrapper.querySelector('.remove-player-btn').addEventListener('click', () => removePlayerRow(wrapper));
  wrapper.querySelector('.name-input').addEventListener('input', () => applyRowColor(wrapper));
  wrapper.querySelector('.cpu-toggle-btn').addEventListener('click', () => {
    wrapper.querySelector('.cpu-toggle-btn').classList.toggle('active');
    updateCpuUi();
  });
  return wrapper;
}

function renderNameInputs(count) {
  const container = $('#name-inputs');
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    container.appendChild(createPlayerRow(i));
  }
  syncCountButtons(count);
  updateRemoveButtons();
  updateCpuUi();
}

function addPlayerRow() {
  const container = $('#name-inputs');
  container.appendChild(createPlayerRow(container.children.length));
  syncCountButtons(container.children.length);
  updateRemoveButtons();
  updateCpuUi();
  container.children[container.children.length - 1].querySelector('.name-input').focus();
}

function removePlayerRow(wrapper) {
  const container = $('#name-inputs');
  if (container.children.length <= MIN_PLAYERS) return;
  container.removeChild(wrapper);
  $$('.name-input-wrapper').forEach((row, i) => {
    row.querySelector('.player-number').textContent = i + 1;
    const input = row.querySelector('.name-input');
    input.dataset.index = String(i);
    input.placeholder = `Player ${i + 1}`;
  });
  syncCountButtons(container.children.length);
  updateRemoveButtons();
  updateCpuUi();
}

function syncCountButtons(count) {
  $$('.count-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.count) === count);
  });
}

function updateRemoveButtons() {
  const removable = $$('.name-input').length > MIN_PLAYERS;
  $$('.remove-player-btn').forEach(btn => {
    btn.disabled = !removable;
  });
}

function updateNameInputs() {
  const inputs = $$('.name-input');
  inputs.forEach((input, i) => {
    const prev = state.players[i];
    // Don't prefill anonymous "Player N" names from the last game.
    if (prev && !isDefaultPlayerName(prev.name)) {
      input.value = prev.name;
    }
    applyRowColor(input.closest('.name-input-wrapper'));
  });
}