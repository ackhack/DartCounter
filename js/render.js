// ===========================
// DART COUNTER - Rendering
// ===========================
'use strict';

function renderGame() {
  console.log('renderGame')

  const player = state.players[state.currentPlayerIndex];

  // While the CPU throws, the manual input (numbers, multipliers, specials,
  // presets) is inert so a habit tap can't score onto the CPU's turn. Undo
  // and Next stay live (they are managed by updateUndoButton).
  const cpuTurn = !!player.isCpu && !state.gameOver;
  $$('.num-btn, .mult-btn, .special-btn, .preset-btn').forEach(b => b.disabled = cpuTurn);

  // Header info
  if (isShanghai()) {
    // The "round" is the current target, not a turn counter.
    const reached = Math.min(state.shanghaiIndex + 1, shanghaiTargets().length);
    $('#round-label').textContent = `Number ${reached} / ${shanghaiTargets().length}`;
    $('#finish-count').textContent = '';
  } else {
    $('#round-label').textContent = `Round ${state.round}`;
    const finishedCount = state.players.filter(p => p.finished).length;
    const remaining = state.players.length - finishedCount;
    $('#finish-count').textContent = remaining > 1 ? `${remaining} Players left` : '';
  }

  // Bust lives in the header instead of the throw slots: the slots are sized
  // for the dart labels alone and a "(BUST)" suffix blows them up.
  renderTurnStatus();

  // Active player name — the card's border/glow color comes from the same
  // player color; fall back to the neutral border when there is none.
  const activeNameEl = $('#active-player-name');
  activeNameEl.textContent = player.name + (player.isCpu ? ' 🤖' : '');
  activeNameEl.style.color = player.color || '';
  $('#active-player-card').style.setProperty('--player-color', player.color || 'var(--border)');

  if (player.finished) {
    $('#active-player-score').textContent = '🎉';
  } else if (isX01()) {
    $('#active-player-score').textContent = player.score;
  } else {
    $('#active-player-score').textContent = player.runs;
  }

  // Mode-specific display — top of the card's right column.
  // X01: the exact darts to throw when the remaining score is on the standard
  // checkout chart (CPU_CHECKOUT_CHART in cpu.js); the score updates per dart,
  // so the hint follows the live score.
  // Shanghai: the current target — the only number that scores this round.
  // Cricket: the number to throw (see cricketSuggestedNumber).
  const modeDisplayEl = $('#active-player-mode-display');
  const disp = getModeSpecificDisplay(player);
  if (disp) {
    modeDisplayEl.style.display = '';
    modeDisplayEl.innerHTML = disp;
  } else {
    modeDisplayEl.style.display = 'none';
  }

  // Throws display — use in-progress turn throws if available
  let throwsToShow = [];
  if (state._currentPlayerTurn) {
    throwsToShow = state._currentPlayerTurn.throws;
  }
  for (let i = 0; i < SCORES_PER_TURN; i++) {
    const slot = $(`#throw-${i}`);
    if (i < throwsToShow.length) {
      slot.textContent = stripBust(throwsToShow[i]);
      slot.classList.add('filled');
    } else {
      slot.innerHTML = '<span class="throw-empty">-</span>';
      slot.classList.remove('filled');
    }
  }

  renderThrowLog();
  setCricketLayout();

  renderShanghaiNumberHighlight();
  renderCricketNumberHighlight();
  renderHunterNumberHighlight();

  if (isCricket()) {
    // Player list is hidden in cricket — the scoreboard carries names,
    // marks and points instead.
    renderCricketMarksGrid();
  } else {
    // Player cards
    renderPlayers();
  }
}

function getModeSpecificDisplay(player) {
  if (isX01()) {
    const checkout = CPU_CHECKOUT_CHART[player.score];
    if (checkout && state.throwCount + checkout.length <= SCORES_PER_TURN) {
      return checkout
        .map(d => `<span class="checkout-dart throw-slot">${d}</span>`)
        .join('<span class="checkout-sep">⇒</span>');
    }
  } else if (isShanghai()) {
    return modeTargetHtml(currentShanghaiTarget());
  } else if (isHunter()) {
    return modeTargetHtml(hunterTarget(player));
  } else if (isCricket()) {
    const target = cricketSuggestedNumber(player);
    if (target !== null) {
      return modeTargetHtml(target);
    }
  }
  return null;
}

// The single number to throw, shown large (the bull as "Bull") — used by
// the Shanghai target and the cricket suggestion.
function modeTargetHtml(n) {
  return `<span class="mode-target">${n === BULL_NUMBER ? 'Bull' : n}</span>`;
}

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

// Shanghai: highlight the one number that scores this round and dim the rest.
// Non-Shanghai modes get a clean grid (classes removed).
function renderShanghaiNumberHighlight() {
  // Only bull/bulls-eye can be a Shanghai target: a bare .special-btn also
  // matches MISS (data-special="0"), which is never one.
  const bullBtns = $$('.special-btn[data-special="bull"], .special-btn[data-special="bulleye"]');
  $$('.num-btn').forEach(btn => btn.classList.remove('current', 'dimmed'));
  bullBtns.forEach(btn => btn.classList.remove('current', 'dimmed'));
  if (!isShanghai() || state.shanghaiIndex >= shanghaiTargets().length) return;

  const target = currentShanghaiTarget();
  if (target === BULL_NUMBER) {
    // Bull round — bull/bulls-eye are the scoring buttons.
    $$('.num-btn').forEach(btn => btn.classList.add('dimmed'));
    $$('.special-btn[data-special="bull"], .special-btn[data-special="bulleye"]')
      .forEach(btn => btn.classList.add('current'));
    // MISS stays normal — it is always throwable.
  } else {
    $$('.num-btn').forEach(btn => {
      const isCurrent = Number(btn.getAttribute('data-num')) === target;
      btn.classList.toggle('current', isCurrent);
      btn.classList.toggle('dimmed', !isCurrent);
    });
    bullBtns.forEach(btn => btn.classList.add('dimmed'));
  }
}

// Hunter: light up every number a player is on — the active player's own is
// the only one they may throw at (everything else, including the numbers the
// players ahead are on, is switched off so a stray tap can't score on the
// wrong target). The players ahead stay lit so they can still be seen.
function renderHunterNumberHighlight() {
  // The CPU throw pass owns the panel while it throws.
  const cpuTurn = !!state.players[state.currentPlayerIndex]?.isCpu && !state.gameOver;
  $$('.num-btn, .special-btn').forEach(btn => {
    btn.classList.remove('current', 'dimmed', 'off-board');
    btn.disabled = false;
  });
  if (!isHunter() || cpuTurn) return;

  const mine = hunterTarget(state.players[state.currentPlayerIndex]);
  const ahead = new Set(state.players.filter(p => !p.finished).map(hunterTarget));

  const isMine = (n) => n === mine;
  $$('.num-btn').forEach(btn => {
    const n = Number(btn.getAttribute('data-num'));
    btn.classList.toggle('current', isMine(n));
    btn.classList.toggle('dimmed', !isMine(n) && ahead.has(n));
    btn.classList.toggle('off-board', !isMine(n) && !ahead.has(n));
    btn.disabled = !isMine(n);
  });
  const bullMine = isMine(BULL_NUMBER);
  $$('.special-btn[data-special="bull"], .special-btn[data-special="bulleye"]')
    .forEach(btn => {
      btn.classList.toggle('current', bullMine);
      btn.classList.toggle('dimmed', !bullMine && ahead.has(BULL_NUMBER));
      btn.classList.toggle('off-board', !bullMine && !ahead.has(BULL_NUMBER));
      btn.disabled = !bullMine;
    });
}

// The throw label without the " (BUST)" marker the scoring pass appends.
function stripBust(label) {
  return label.replace(' (BUST)', '');
}

// Header status slot — the bust indicator. X01 only, so it stays empty
// (and collapsed) in cricket and shanghai.
function renderTurnStatus() {
  const el = $('#turn-status');
  const turn = state._currentPlayerTurn;
  const busted = !state.gameOver && isX01() && !!turn
    && turn.throws.some(t => t.includes('BUST'));
  el.textContent = busted ? '💥 BUST' : '';
  el.style.display = busted ? '' : 'none';
}

// Throw History tape — every inputted dart as a small chip, oldest on the
// left and newest on the right. Rebuilt from state.throwLog (append-only, so
// undo never shrinks it), then the scroll is pinned to the newest (rightmost).
function renderThrowLog() {
  const el = $('#throw-log');
  if (!el) return;
  el.innerHTML = state.throwLog.map(t =>
    `<span class="throw-log-chip" style="color:${t.color || 'var(--text-secondary)'}">${t.label}</span>`
  ).join('');
  el.scrollLeft = el.scrollWidth;
}

// Cricket — tint the selectable numbers (15-20 and the bull) with how far
// the board has gotten on them, same states as the scoreboard header.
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
  if (!isCricket()) return;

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

// Which panels the cricket scoreboard owns. In cricket it replaces both the
// active player card (which only repeated the grid's Pts column) and the
// player list, so both hide and the grid takes the whole panel.
function setCricketLayout() {
  $('#active-player-card').style.display = isCricket() ? 'none' : '';
  $('#players-list').style.display = isCricket() ? 'none' : '';
  $('#cricket-marks-grid').style.display = isCricket() ? '' : 'none';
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

function renderPlayers() {
  const container = $('#players-list');
  container.innerHTML = '';

  // Every player as a card, in fixed play order (the order they were added).
  const activeIdx = state.currentPlayerIndex;

  state.players.forEach((p, i) => {
    if (p.finished) return;

    const isActive = i === activeIdx;

    const card = document.createElement('div');
    card.className = 'player-card' + (isActive ? ' active' : '');
    if (isActive && p.color) {
      card.style.borderColor = p.color;
    }

    const scoreText = isX01() ? p.score
      : isHunter() ? `on ${hunterTarget(p)}`
      : `${p.runs} points`;

    // Last 5 completed turns of this player, newest first.
    // The in-progress turn is already visible in the big active player card.
    const turns = state.history.filter(h => h.playerId === p.id).slice(-5).reverse();
    const historyHtml = isCricket() ? '' : '<div class="player-history">' + turns.map(entry => `
      <div class="player-history-entry">
        <span class="player-history-round">R${entry.round}</span>
        <div class="player-history-throws">${entry.throws.map(t => `<span class="player-history-throw">${t}</span>`).join('')}</div>
        <span class="player-history-total">${entry.total > 0 ? entry.total : ''}</span>
      </div>
    `).join('') + '</div>';

    card.innerHTML = `
      <div class="player-card-header">
        <span class="player-card-name"${p.color ? ` style="color:${p.color}"` : ''}>${p.name}${p.isCpu ? ' 🤖' : ''}</span>
        <span class="player-card-score ${p.finished ? 'finished' : ''}">${scoreText}</span>
      </div>
      ${historyHtml}
    `;

    container.appendChild(card);
    if (isActive)
      card.scrollIntoView({ block: "start", container: "nearest" });
  });
}
