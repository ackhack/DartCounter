// ===========================
// DART COUNTER - Undo
// ===========================
'use strict';

function undoLast() {
  if (state.gameOver) return;

  //if current player is not set or has not thrown, we use the last entry in history
  if (state._currentPlayerTurn == null || state._currentPlayerTurn.throws.length == 0) {
    if (state.history.length === 0) return;
    state._currentPlayerTurn = state.history.pop();
    state.throwCount = SCORES_PER_TURN;
    state.currentPlayerIndex--;
    if (state.currentPlayerIndex < 0) {
      state.currentPlayerIndex = state.players.length - 1;
    }
    // Shanghai: the target may have advanced after this turn completed —
    // restore the one it was played on.
    if (isShanghai()) {
      state.shanghaiIndex = state._currentPlayerTurn.shanghaiIndex;
      state.shanghaiTurnsAtNumber = state.history.filter(h => h.shanghaiIndex === state.shanghaiIndex).length;
    }
  }

  const turn = state._currentPlayerTurn;
  const player = state.players[state.currentPlayerIndex];

  // The dart being taken back may have overtaken somebody — undo the overtake
  // before the stats so the player it belongs to is still on the board.
  const hunterEvent = isHunter() ? (turn._hunter && turn._hunter.pop()) : null;
  if (hunterEvent) {
    if (hunterEvent.walkedOn) {
      // The dart walked the thrower on one number — step back off it.
      if (player.hunterIndex > 0) player.hunterIndex--;
    } else if (hunterEvent.overtaken !== null) {
      // The dart took the player ahead out. They are back on the board, and
      // the thrower is back where the overtake left them from: one number
      // short of the ring position they now stand on.
      const victim = state.players.find(p => p.id === hunterEvent.overtaken);
      if (victim) {
        victim.finished = false;
        victim.currentGamePosition = 0;
      }
      if (player.hunterIndex > 0) player.hunterIndex--;
    }
  }

  revertPlayerStats(player, turn);
  state.throwCount = Math.max(0, state.throwCount - 1);

  // Clean up empty turn to prevent broken state on repeated undo
  if (turn.throws.length === 0) {
    delete state._currentPlayerTurn;
  }

  clearInput();
  renderGame();

  // Undoing a computer dart (or its whole turn) hands the turn back to the
  // CPU — resume its turn from the restored state.
  maybeScheduleCpuDart();
}

function revertPlayerStats(player, turn) {
  const dartIndex = turn.throws.length -1;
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
  if (throwLabel && throwLabel.includes('BUST')) {
    console.log('undoing bust')
    //subtract all scores from previous hits this turn, as they count now again.
    turn.values.forEach(v => {
      player.score -= v[2];
      player.runs += v[2];
    });
  } else if (isX01()) {
    player.score += value[2];
    player.runs -= value[2];
    if (player.score > 0) {
      player.finished = false;
      player.currentGamePosition = 0;
    }
  } else if (isCricket()) {
    // The dart went back to how it was before it was thrown — guessing the
    // marks from the dart fails when the number was already closed (or
    // closed by everybody), where a T20 scores points instead of a mark.
    if (marksBefore) {
      Object.assign(player.marks, marksBefore);
      player.runs = runsBefore;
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
  } else if (isHunter()) {
    if (scored > 0) {
      player.runs -= scored;
    }
    // Undoing a winning dart puts the winner back in the hunt.
    if (player.finished) {
      player.finished = false;
      player.currentGamePosition = 0;
    }
  } else if (isShanghai()) {
    // Only subtract runs if this dart was scoring
    if (scored > 0) {
      player.runs -= scored;
    }

    // Undoing the winning dart of an instant win un-finishes the player.
    if (player.finished) {
      player.finished = false;
      player.currentGamePosition = 0;
    }
  }

  // An instant win (shanghai's single/double/triple) outranks the finish
  // rules above — the turn it came from is over, so the player is in again
  // however the board looks now.
  if (turn._instantWin) {
    const winner = state.players.find(p => p.id === turn.playerId);
    if (winner) {
      winner.finished = false;
      winner.currentGamePosition = 0;
    }
  }
}
