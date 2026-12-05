// ===========================
// DART COUNTER - Shanghai Mode
// ===========================
'use strict';

// Shanghai 21: every number 1-20 in order, then the bull as the 21st target.
const SHANGHAI_TARGETS = [];
for (let i = 1; i <= 20; i++) SHANGHAI_TARGETS.push(i);
SHANGHAI_TARGETS.push(BULL_NUMBER);

// The targets this game plays in — 1-20 + bull, the same ring coming back
// down, or a shuffle. A random game keeps its drawn order for the whole game
// (state.shanghaiTargets, drawn in initGame) so replaying it plays the same
// round; the fixed orders need no state.
function shanghaiTargets() {
  if (state.shanghaiOrder === 'random') return state.shanghaiTargets;
  if (state.shanghaiOrder === 'down') return [...SHANGHAI_TARGETS].reverse();
  return SHANGHAI_TARGETS;
}

function currentShanghaiTarget() {
  return shanghaiTargets()[state.shanghaiIndex];
}

// --- Scoring ---

function processShanghaiScore(player, value, multiplier) {
  let scored = 0;
  const current = currentShanghaiTarget();

  // Only the current target scores (bull round: bull 25, bulls-eye 50) —
  // darts on any other number are worth nothing this turn.
  if (value === current) {
    scored = value * multiplier;
    player.runs += scored;
  }

  // Instant win: single + double + triple of the current target in this
  // turn, in any order. The bull has no triple ring, so the last round is
  // never winnable.
  if (current !== BULL_NUMBER && shanghaiWinCombo(value, multiplier, current)) {
    player.finished = true;
    // Higher currentGamePosition = better (endGame sorts descending).
    player.currentGamePosition = state.players.length;
    // Rank the other players by points for the results list (ties share a
    // position, like shanghaiFinalRanking).
    state.players.filter(p => p !== player).forEach(p => {
      p.currentGamePosition = state.players.filter(o => o !== player && o.runs < p.runs).length + 1;
    });
    return { scored, finished: true, instantWin: true };
  }
  return { scored, finished: false };
}

// True if this turn's darts on the current target (those already thrown plus
// the dart being scored) include a single, a double and a triple.
function shanghaiWinCombo(value, multiplier, current) {
  const mults = new Set();
  const turn = state._currentPlayerTurn;
  if (turn) {
    for (const v of turn.values) {
      if (v[0] === current) mults.add(v[1]);
    }
  }
  if (value === current) mults.add(multiplier);
  return mults.has(1) && mults.has(2) && mults.has(3);
}

// Game end after the bull round: rank by points, most points wins. Ties share
// a position (like cricket's simultaneous finish) — endGame()'s descending
// sort then crowns the first of them.
function shanghaiFinalRanking() {
  state.players.forEach(p => {
    p.currentGamePosition = state.players.filter(o => o.runs < p.runs).length + 1;
  });
}

// --- Init ---

// A random order is drawn once per game, so the game is replayable as played.
function initShanghai() {
  if (state.shanghaiOrder === 'random') {
    state.shanghaiTargets = shuffleNumbers(SHANGHAI_TARGETS);
  }
}

// --- Turn flow ---

// Once every player has thrown at the current target, advance to the next
// one. After the bull the game is over — rank by points.
function shanghaiAfterTurn() {
  state.shanghaiTurnsAtNumber++;
  if (state.shanghaiTurnsAtNumber >= state.players.length) {
    state.shanghaiIndex++;
    state.shanghaiTurnsAtNumber = 0;
    if (state.shanghaiIndex >= shanghaiTargets().length) {
      shanghaiFinalRanking();
      deferAfterTurn(() => endGame());
      return true;
    }
  }
  return false;
}

// An instant win ends the game (the winner is the only finished player, so
// the generic all-but-one-finished check would miss 3+ player games).
function shanghaiAfterPlayerSwitch() {
  if (!state.players.some(p => p.finished)) return false;
  deferAfterTurn(() => endGame());
  return true;
}

// --- Rendering ---

function shanghaiHeader() {
  // The "round" is the current target, not a turn counter.
  const reached = Math.min(state.shanghaiIndex + 1, shanghaiTargets().length);
  $('#round-label').textContent = `Number ${reached} / ${shanghaiTargets().length}`;
  $('#finish-count').textContent = '';
}

// Highlight the one number that scores this round and dim the rest.
function renderShanghaiNumberHighlight() {
  // Only bull/bulls-eye can be a Shanghai target: a bare .special-btn also
  // matches MISS (data-special="0"), which is never one.
  const bullBtns = $$('.special-btn[data-special="bull"], .special-btn[data-special="bulleye"]');
  if (state.shanghaiIndex >= shanghaiTargets().length) {
    bullBtns.forEach(btn => btn.classList.remove('current', 'dimmed'));
    return;
  }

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

// --- CPU aim ---

// The multiplier the next dart aims for while an instant win (single +
// double + triple of the current target in one turn) is still in play:
//   two distinct multipliers hit -> the missing one completes the combo
//   (1&2 -> 3, 2&3 -> 1, 1&3 -> 2)
//   one multiplier hit -> the highest one not hit yet (3, or 2 when the
//   triple already is — the combo still needs the other two)
//   else -> null (no win in play: aim triple for the most points)
// Pure over the hit multipliers, so it tests without state.
function shanghaiWinAimMult(hits) {
  if (hits.size === 2) {
    const [a, b] = [...hits];
    return 6 - a - b;
  }
  if (hits.size === 1) {
    const m = hits.values().next().value;
    return m === 3 ? 2 : 3;
  }
  return null;
}

// Throw token for a multiplier of a Shanghai target (bull: 1 -> Bull,
// 2 -> BE; the win aim never picks a bull multiplier — the bull round
// is not winnable).
function shanghaiMultToken(target, mult) {
  if (target === BULL_NUMBER) return mult === 2 ? 'BE' : 'Bull';
  if (mult === 3) return 'T' + target;
  if (mult === 2) return 'D' + target;
  return String(target);
}

// The field the CPU aims at in Shanghai: the instant-win multiplier while
// S+D+T of the current target is still reachable this turn (see
// shanghaiWinAimMult), else the max-points throw — triple of the target,
// bulls-eye in the bull round (no triple ring, 50 is the top value).
function cpuShanghaiIdeal() {
  const target = currentShanghaiTarget();
  let mult = null;
  if (target !== BULL_NUMBER) {
    // Only darts on the current target count toward the win combo — same
    // rule as shanghaiWinCombo.
    const hits = new Set();
    const turn = state._currentPlayerTurn;
    if (turn) {
      for (const v of turn.values) {
        if (v[0] === target) hits.add(v[1]);
      }
    }
    mult = shanghaiWinAimMult(hits);
  }
  if (mult !== null) return shanghaiMultToken(target, mult);
  return target === BULL_NUMBER ? 'BE' : 'T' + target;
}

// --- Undo ---

// The target may have advanced after this turn completed — restore the one
// it was played on.
function restoreShanghaiTarget(popped) {
  state.shanghaiIndex = popped.shanghaiIndex;
  state.shanghaiTurnsAtNumber = state.history.filter(h => h.shanghaiIndex === state.shanghaiIndex).length;
}

function revertShanghaiDart(player, ctx) {
  // Only subtract runs if this dart was scoring
  if (ctx.scored > 0) {
    player.runs -= ctx.scored;
  }

  // Undoing the winning dart of an instant win un-finishes the player.
  if (player.finished) {
    player.finished = false;
    player.currentGamePosition = 0;
  }
}

// An instant win outranks the finish rules above — the turn it came from is
// over, so the player is in again however the board looks now.
function afterShanghaiRevert(player, turn) {
  const winner = state.players.find(p => p.id === turn.playerId);
  if (winner) {
    winner.finished = false;
    winner.currentGamePosition = 0;
  }
}

MODES.shanghai = {
  label: 'Shanghai',
  optionsEl: '#shanghai-options',
  init: initShanghai,
  showPresets: false,
  scoreDart: processShanghaiScore,
  turnTotal: modeScoringTurnTotal,
  afterTurn: shanghaiAfterTurn,
  afterPlayerSwitch: shanghaiAfterPlayerSwitch,
  header: shanghaiHeader,
  activeScore: (player) => player.runs,
  modeDisplay: () => modeTargetHtml(currentShanghaiTarget()),
  highlightNumbers: renderShanghaiNumberHighlight,
  multPreview: (num) => num === currentShanghaiTarget(),
  aimDart: () => {
    // The bridge can still post a dart in the 3s window after the bull round
    // finished — no current target anymore, so no aim either.
    return state.shanghaiIndex < shanghaiTargets().length ? cpuShanghaiIdeal() : DEFAULT_PLAYER_AIM;
  },
  cpuIdeal: cpuShanghaiIdeal,
  cpuAfterDart: () => {},
  restoreTarget: restoreShanghaiTarget,
  revertDart: revertShanghaiDart,
  afterRevert: afterShanghaiRevert,
  resultScore: (p) => p.runs,
  resultLine: (p) => `<span>${p.finished ? '🏆 Instant win' : 'Finished'}</span>
                 <span>${p.runs} points | ${p.turns} darts</span>`,
  // In Shanghai the "rounds" stat is how far the targets got (a full game
  // reaches 21; an instant win stops earlier).
  roundsValue: () => Math.min(state.shanghaiIndex + 1, shanghaiTargets().length),
  roundsLabel: 'Numbers'
};