// ===========================
// DART COUNTER - Scoring
// ===========================
'use strict';

function submitScore(forcedMult) {
  let mult = forcedMult !== undefined ? forcedMult : input.multiplier;
  if (state.gameOver) return;
  const player = state.players[state.currentPlayerIndex];
  if (player.finished) return;//idk why we would hit this

  //#region Scoring
  let throwValue = 0;
  let throwLabel = '';

  if (input.special === '0') {
    throwValue = 0;
    throwLabel = 'Miss';
  } else if (input.special === 'bull') {
    throwValue = 25;
    mult = 1;
    throwLabel = 'Bull';
  } else if (input.special === 'bulleye') {
    throwValue = 25;
    mult = 2;
    throwLabel = 'BE';
  } else if (input.number !== null) {
    throwValue = input.number;
    if (mult === 1) {
      throwLabel = `${input.number}`;
    } else if (mult === 2) {
      throwLabel = `D${input.number}`;
    } else {
      throwLabel = `T${input.number}`;
    }
  } else {
    // No valid input — bail
    input.hit = null;
    return;
  }

  // Where this dart actually landed (CPU aim / DartIt camera), if the
  // caller attached it — recorded on the turn below once scored.
  const dartHit = input.hit;

  // Clear input for next throw
  clearInput();

  console.log(throwValue);
  console.log(mult);
  console.log(throwLabel);

  //update counts
  player.turns++;
  state.throwCount++;

  // If first throw of turn, initialize the turn object
  if (!state._currentPlayerTurn) {
    console.log("new _currentPlayerTurn")
    state._currentPlayerTurn = {
      round: state.round,
      playerId: player.id,
      name: player.name,
      color: player.color,
      throws: [],
      values: [],
      _scoring: [],
      startingScore: player.score,
      startingRuns: player.runs,
      // Shanghai: which target this turn was played on (undo restores it)
      shanghaiIndex: state.shanghaiIndex,
      // Cricket: the board before each dart — a T20 that only scored 1 mark
      // and a later T20 that only scored points cannot be told apart from
      // the dart itself, so undo restores what the dart actually changed.
      _marks: [], _runs: [], _hunter: []
    };
  }

  // Score the dart — the mode decides what a dart is worth and what it does
  // (js/mode-*.js). The normalised result carries everything the turn object
  // needs to remember about it.
  const res = mode().scoreDart(player, throwValue, mult) || {};
  const bust = !!res.bust;

  // Update the current turn object with the throw result
  state._currentPlayerTurn.throws.push(bust ? `${throwLabel} (BUST)` : throwLabel);
  state._currentPlayerTurn.values.push([throwValue, mult, throwValue * mult]);
  if (res.event) state._currentPlayerTurn._hunter.push(res.event);
  if (res.snapshot) {
    state._currentPlayerTurn._marks.push(res.snapshot.marks);
    state._currentPlayerTurn._runs.push(res.snapshot.runs);
  }

  // Append-only throw tape. Only real inputted darts land here (the auto-miss
  // fillers pushed below on a bust bypass this), and undo never removes them.
  state.throwLog.push({ label: throwLabel, color: player.color });

  // Record where this dart actually landed, if the caller attached hit
  // coordinates. Only really scored darts get one — bailed submits return
  // earlier, and the bust auto-miss fillers below never carry a hit.
  if (dartHit) {
    recordDartHit(state._currentPlayerTurn, dartHit);
  }

  // A bust ends the turn — remaining darts count as misses. Auto-misses count
  // as darts (player.turns) so undoing them stays balanced.
  // Instant win outranks the finish rules: it is the turn, not the board, that
  // put this player out, so undo takes the whole turn off rather than judging
  // the player against the board (which would leave them out).
  if (res.instantWin) {
    state._currentPlayerTurn._instantWin = true;
  }
  if (bust) {
    while (state.throwCount < SCORES_PER_TURN) {
      state._currentPlayerTurn.throws.push('MISS');
      state._currentPlayerTurn.values.push([0, 1, 0]);
      state.throwCount++;
    }
  } else {
    //Track if this dart scored points (closed a number in cricket, hit the
    //current target in shanghai, walked the ring in hunter)
    state._currentPlayerTurn._scoring[state.throwCount - 1] = res.scored || 0;
    console.log("" + state.throwCount + " " + res.scored)

    // If player finished mid-turn, end the turn immediately
    if (res.finished || player.finished) {
      state.throwCount = SCORES_PER_TURN;
    }
  }
  //#endregion

  //render new game state
  renderGame();

  // Check if turn is not complete (3 scores)
  if (state.throwCount < SCORES_PER_TURN) {
    // Go to next throw and render
    return;
  }

  //#region History Entry

  // Calculate turn total based on mode
  const turnTotal = mode().turnTotal(state._currentPlayerTurn);

  // Update history, reset current turn
  state._currentPlayerTurn.total = turnTotal;
  state.history.push(state._currentPlayerTurn);
  //#endregion

  state._currentPlayerTurn = null;

  // The mode may end the turn here, before it passes on (shanghai advancing
  // past the bull round).
  if (mode().afterTurn && mode().afterTurn()) return;

  // Move to next player
  let nextIdx = (state.currentPlayerIndex + 1) % state.players.length;
  let safety = 0;
  while (state.players[nextIdx].finished && safety < state.players.length) {
    nextIdx = (nextIdx + 1) % state.players.length;
    safety++;
  }
  state.currentPlayerIndex = nextIdx;

  // Same, judged on the board after the turn has passed on — shanghai's
  // instant win, cricket's everybody-closed.
  if (mode().afterPlayerSwitch && mode().afterPlayerSwitch()) return;

  // Check game over: all but one finished
  let playersFinished = 0;
  state.players.forEach(p => {
    if (p.finished) playersFinished++;
  });
  if (playersFinished + 1 >= state.players.length) {
    const thisCount = state.throwCount;
    setTimeout(() => {
      if (thisCount == state.throwCount) {
        endGame();
      }
    }, 3000);
    return;
  }

  // Reset for next player's turn
  state.throwCount = 0;
  state.round++;
  //show last dart for 3 secs, then render next player
  setTimeout(() => {
    //only render new state if nothing change, if something changed, renderGame will be called there
    if (state.throwCount == 0) {
      renderGame();
      // If the next player is the computer, start its turn.
      maybeScheduleCpuDart();
    }
  }, 3000);
}
