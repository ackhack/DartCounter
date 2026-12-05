// ===========================
// DART COUNTER - Input Handling
// ===========================
'use strict';

function selectNumber(num) {
  input.number = num;
  input.special = null;

  // Save the current multiplier value, update UI, then score before resetting
  const currentMult = input.multiplier;

  // Update UI
  $$('.num-btn').forEach(btn => {
    btn.classList.toggle('selected', parseInt(btn.dataset.num) === num);
  });
  $$('.mult-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.mult) === 1);
  });
  $$('.special-btn').forEach(btn => btn.classList.remove('selected'));

  // Reset multiplier for next throw
  input.multiplier = 1;

  // Instant scoring — use saved multiplier before reset
  submitScore(currentMult);

  // Afterwards, not before: the dart just scored decides whether there is
  // anything to undo.
  updateUndoButton();
}

function selectMultiplier(mult) {
  input.multiplier = mult;
  input.special = null;
  updateMultiplierPreview();

  $$('.mult-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.mult) === mult);
  });
}

function selectSpecial(type) {
  input.number = null;
  input.multiplier = 1;
  input.special = type;

  $$('.mult-btn').forEach(btn => btn.classList.remove('active'));
  $$('.special-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.special === type);
  });

  // Instant scoring
  submitScore();

  // Afterwards, not before: the dart just scored decides whether there is
  // anything to undo.
  updateUndoButton();
}

function clearInput() {
  input.number = null;
  input.multiplier = 1;
  input.special = null;
  input.hit = null;

  $$('.num-btn').forEach(btn => btn.classList.remove('selected'));
  $$('.mult-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === 0);
  });
  $$('.special-btn').forEach(btn => btn.classList.remove('selected'));

  updateUndoButton();
  updateMultiplierPreview();
}

function updateMultiplierPreview() {
  // Which numbers show what a pending multiplier would be worth. A pending
  // multiplier (>1) only exists right after Double/Triple is pressed, before
  // a number, so that is the state the preview describes.
  const mult = input.multiplier;
  $$('.num-btn').forEach(btn => {
    const num = parseInt(btn.dataset.num);
    const show = mult > 1 && mode().multPreview(num, mult);
    if (show) {
      btn.dataset.multPreview = String(num * mult);
    } else {
      delete btn.dataset.multPreview;
    }
  });
}

function updateUndoButton() {
  const undoBtn = $('#undo-btn');
  // Enable undo if there's an incomplete turn or completed history to undo
  undoBtn.disabled = !state._currentPlayerTurn && state.history.length === 0 || state.gameOver;
  $('#next-btn').disabled = !state.gameStarted || state.gameOver;
}

// Default ideal for a dart with no recorded aim: the standard primary target.
const DEFAULT_PLAYER_AIM = 'T20';

// The field a player was aiming at when their next dart lands — the mode's
// own suggestion (its checkout plan, suggested number, current target, ring
// position). applyThrowToken (js/input.js) stamps this on bridge darts at
// throw time; CPU darts carry their own planned field as the aim instead.
function playerAimDart(player, dartsLeft) {
  const aim = mode().aimDart(player, dartsLeft);
  return aim || DEFAULT_PLAYER_AIM;
}

// Turn a single token ("T20", "D20", "20", "Bull", "BE", "0") into the
// input state submitScore() expects for one dart. The optional hit
// ({ r, angle, field, ideal? }) is where the dart actually landed (CPU aim
// or DartIt camera) — submitScore() records it on the turn. A hit without
// a recorded aim (bridge darts) gets the throw-time ideal stamped on
// (playerAimDart, live score) so the end boards can show what it aimed at.
// Manual input passes no hit — no recorded landing, no ideal.
function applyThrowToken(token, hit) {
  input.number = null;
  input.multiplier = 1;
  input.special = null;

  if (hit) {
    const player = state.players[state.currentPlayerIndex];
    // Pass the player object — playerAimDart reads player.score for the
    // X01 checkout row and hands the object to cpuCricketIdeal (marks).
    input.hit = hit.ideal ? hit : { ...hit, ideal: playerAimDart(player, SCORES_PER_TURN - state.throwCount) };
  } else {
    input.hit = null;
  }

  const t = token.trim().toUpperCase();
  if (t === 'BULL') {
    input.special = 'bull';
  } else if (t === 'BE' || t === 'BULLSEYE') {
    input.special = 'bulleye';
  } else if (t === '0' || t === 'MISS') {
    input.special = '0';
  } else {
    let mult = 1;
    let numStr = t;
    if (t.startsWith('T')) {
      mult = 3;
      numStr = t.slice(1);
    } else if (t.startsWith('D')) {
      mult = 2;
      numStr = t.slice(1);
    }
    const num = parseInt(numStr, 10);
    if (!Number.isNaN(num)) {
      input.number = num;
      input.multiplier = mult;
    }
  }
}

// Submit a quick-turn preset (e.g. "T20 20 20") dart by dart, reusing the
// normal scoring path. It fills the current player's remaining darts and stops
// the instant the turn ends (bust, checkout, or game over), so it can never
// score a dart onto the next player. Each dart stays individually undoable.
function submitPresetTurn(tokens) {
  if (state.gameOver) return;

  const startIdx = state.currentPlayerIndex;
  for (const token of tokens) {
    if (state.gameOver) break;
    applyThrowToken(token);
    submitScore();
    // A dart that ended the turn — bust, checkout, or game over — scores on
    // the next player's clock: the turn-end path resets throwCount and moves
    // the index on before the handover renders. Without this check the next
    // token would be thrown as that player's dart.
    if (state.currentPlayerIndex !== startIdx || !state._currentPlayerTurn) break;
  }
}

// Score MISS for the current player's remaining darts, handing the turn to
// the next player. Reuses the normal scoring path so each miss lands in turn
// history and stays individually undoable. The turn-end path resets throwCount
// and advances the player, so the index check is what stops the loop.
function skipToNextPlayer() {
  if (state.gameOver) return;
  const startIdx = state.currentPlayerIndex;
  while (state.throwCount < SCORES_PER_TURN && state.currentPlayerIndex === startIdx && !state.gameOver) {
    applyThrowToken('0');
    submitScore();
  }
}
