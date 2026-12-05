// ===========================
// DART COUNTER - Computer Opponent
// ===========================
'use strict';

// --- Turn driver ---
// The CPU throws through applyThrowToken + submitScore (the same path as the
// DartIt bridge), so history, bust handling and undo all stay consistent. A
// single pending timer is cleared before re-arming, so undo or any other
// input can never double a throw.

let cpuTimer = null;

function clearCpuTurn() {
  if (cpuTimer) {
    clearTimeout(cpuTimer);
    cpuTimer = null;
  }
}

// Re-arm the CPU when it is a CPU player's turn and the turn is not already
// complete. Safe to call after any game-state change; it only acts for CPU
// players and stays idle during the 3s turn-advance delay (throwCount is
// still SCORES_PER_TURN then).
function maybeScheduleCpuDart() {
  clearCpuTurn();
  if (!state.gameStarted || state.gameOver) return;
  const player = state.players[state.currentPlayerIndex];
  if (!player || !player.isCpu || player.finished) return;
  if (state.throwCount >= SCORES_PER_TURN) return;
  cpuTimer = setTimeout(() => {
    cpuTimer = null;
    cpuThrowDart();
  }, CPU_THINK_DELAY);
}

function cpuThrowDart() {
  // Re-validate: the state may have changed while the timer was pending
  // (undo, end game, back to setup).
  if (!state.gameStarted || state.gameOver) return;
  const player = state.players[state.currentPlayerIndex];
  if (!player || !player.isCpu || player.finished) return;
  if (state.throwCount >= SCORES_PER_TURN) return;

  const ideal = mode().cpuIdeal(player);
  const hit = cpuAimHit(ideal, state.cpuDifficulty);
  const token = hit.field;

  const preScore = player.score;
  // The hit (incl. ideal) rides on the throw — submitScore records it on
  // the turn, so the end-of-game boards can plot where it landed.
  applyThrowToken(token, hit);
  submitScore();

  // Whatever the mode makes of the landed dart (X01 advances its checkout
  // plan, the other modes re-decide every dart from the live state).
  mode().cpuAfterDart(player, {
    ideal: ideal,
    token: token,
    preScore: preScore,
    postScore: player.score
  });

  // Next dart of this turn — the guards above stop it after a bust or
  // finish, when throwCount is already SCORES_PER_TURN.
  maybeScheduleCpuDart();
}