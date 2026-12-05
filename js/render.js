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

  // Header info — the round label and the players-left count.
  mode().header();

  // The mode's status slot (X01's bust marker) lives in the header instead of
  // the throw slots: the slots are sized for the dart labels alone and a
  // "(BUST)" suffix blows them up.
  if (mode().bustStatus) mode().bustStatus();

  // Active player name — the card's border/glow color comes from the same
  // player color; fall back to the neutral border when there is none.
  const activeNameEl = $('#active-player-name');
  activeNameEl.textContent = player.name + (player.isCpu ? ' 🤖' : '');
  activeNameEl.style.color = player.color || '';
  $('#active-player-card').style.setProperty('--player-color', player.color || 'var(--border)');

  // The big number on the card: the mode's own read of where the player is,
  // or the winner's flowers.
  $('#active-player-score').textContent = player.finished ? '🎉' : mode().activeScore(player);

  // Mode-specific display — the mode's hint line, top of the card's right
  // column.
  const modeDisplayEl = $('#active-player-mode-display');
  const disp = mode().modeDisplay(player);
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

  // Which panels the scoreboard owns, which numbers are live, and what the
  // panel beside the active card shows.
  if (mode().setBoardLayout) mode().setBoardLayout();
  mode().highlightNumbers();
  if (mode().renderScoreboard) {
    mode().renderScoreboard();
  } else {
    renderPlayers();
  }
}

// The throw label without the " (BUST)" marker the scoring pass appends.
function stripBust(label) {
  return label.replace(' (BUST)', '');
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

    const scoreText = mode().playerScoreText ? mode().playerScoreText(p)
      : `${p.runs} points`;

    // Last 5 completed turns of this player, newest first.
    // The in-progress turn is already visible in the big active player card.
    const turns = state.history.filter(h => h.playerId === p.id).slice(-5).reverse();
    const historyHtml = mode().showTurnHistory === false ? '' : '<div class="player-history">' + turns.map(entry => `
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
