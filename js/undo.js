// ===========================
// DART COUNTER - Undo
// ===========================
'use strict';

function undoLast() {
  if (state.gameOver) return;

  //if current player is not set or has not thrown, we use the last entry in history
  if (state._currentPlayerTurn == null || state._currentPlayerTurn.throws.length === 0) {
    if (state.history.length === 0) return;
    const popped = state.history.pop();
    state._currentPlayerTurn = popped;
    // Only the turn the player left off mid-way can have a dart taken back;
    // a completed turn is history, not something they are throwing.
    state.throwCount = turnIsOver(popped) ? SCORES_PER_TURN : 0;
    // Undoing the turn that handed the turn over reaches back to the player
    // who threw it, whoever that is now — they may have gone out since.
    const owner = state.players.findIndex(p => p.id === popped.playerId);
    if (owner >= 0) {
      state.currentPlayerIndex = owner;
    } else if (state.players.length) {
      state.currentPlayerIndex = state.currentPlayerIndex - 1;
      if (state.currentPlayerIndex < 0) {
        state.currentPlayerIndex = state.players.length - 1;
      }
    }
    // Undoing a turn that came after somebody went out would otherwise hand
    // them the turn again — they are out of the rotation, so skip on to the
    // player behind them who is still throwing.
    const safety = state.players.length;
    let skipped = 0;
    while (state.players[state.currentPlayerIndex]
      && state.players[state.currentPlayerIndex].finished
      && skipped < safety) {
      state.currentPlayerIndex--;
      if (state.currentPlayerIndex < 0) state.currentPlayerIndex = state.players.length - 1;
      skipped++;
    }
    // The target may have advanced after this turn completed (shanghai) —
    // restore the one it was played on.
    if (mode().restoreTarget) mode().restoreTarget(popped);
  }

  if (state._currentPlayerTurn == null) return;

  const turn = state._currentPlayerTurn;
  // A popped turn belongs to whoever threw it, which is not necessarily the
  // player the board points at — they may have finished since, and handing
  // their dart to somebody else would leave them out of the game for good.
  const owner = state.players.findIndex(p => p.id === turn.playerId);
  if (owner >= 0) state.currentPlayerIndex = owner;
  const player = state.players[state.currentPlayerIndex];
  if (!player) return;

  // The dart being taken back may have overtaken somebody — undo the overtake
  // before the stats so the player it belongs to is still on the board.
  if (mode().undoDartEvent) mode().undoDartEvent(player, turn);

  revertPlayerStats(player, turn);

  state.throwCount = Math.max(0, state.throwCount - 1);

  // Clean up empty turn to prevent broken state on repeated undo
  if (turn.throws.length === 0) {
    delete state._currentPlayerTurn;
  }

  clearInput();
  renderGame();
  // The button's own state depends on what is left to undo, and taking a dart
  // back can empty the turn entirely — without this it stays stuck disabled.
  updateUndoButton();

  // Undoing a computer dart (or its whole turn) hands the turn back to the
  // CPU — resume its turn from the restored state.
  maybeScheduleCpuDart();
}

// Whether this turn is over: a bust fills the remaining dart slots, and a dart
// that went out ends the turn the moment it lands (the mode handlers set the
// slots themselves), so the turn is done once all of them are used up.
function turnIsOver(turn) {
  return turn.throws.length >= SCORES_PER_TURN;
}

function revertPlayerStats(player, turn) {
  const dartIndex = turn.throws.length - 1;
  const scored = turn._scoring[dartIndex];
  const throwLabel = turn.throws.pop();
  const value = turn.values.pop();
  const marksBefore = turn._marks && turn._marks.pop();
  const runsBefore = turn._runs && turn._runs.pop();

  // Darts store their hit coordinates aligned with the throws (bust
  // auto-miss fillers come after them and carry none) — keep the list in
  // sync so the end-of-game display never shows a ghost dart.
  if (turn.hits && dartIndex < turn.hits.length) {
    turn.hits.pop();
  }

  player.turns--;
  mode().revertDart(player, {
    dartIndex: dartIndex,
    scored: scored,
    throwLabel: throwLabel,
    value: value,
    // X01's bust branch unwinds every dart of the turn at once, so it needs
    // the whole list — `value` is only the one being popped here.
    values: turn.values,
    marksBefore: marksBefore,
    runsBefore: runsBefore
  });

  // An instant win (shanghai's single/double/triple) outranks the finish
  // rules above — the turn it came from is over, so the player is in again
  // however the board looks now.
  if (turn._instantWin && mode().afterRevert) mode().afterRevert(player, turn);
}
