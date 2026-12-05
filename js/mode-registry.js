// ===========================
// DART COUNTER - Mode Registry
// ===========================
'use strict';

// Every mode's rules live in its own file (js/mode-x01.js, mode-cricket.js,
// mode-shanghai.js, mode-hunter.js) and are registered here. Shared code
// never branches on the mode — it calls mode().<hook> instead. A mode only
// declares the hooks it needs; the ones it leaves out fall back to the
// generic behaviour in the shared files.
//
// Hook table (see the "Mode dispatch" section of QWEN.md):
//   label                 'X01' / 'Cricket' / ... — the setup screen's name
//   optionsEl             selector for the mode's block on the setup screen
//   showPresets           whether the quick-turn preset row applies
//   init()                per-game setup (draws, ring offsets, marks)
//   boardLayout()         hide the number buttons the board does not use
//   scoreDart(p,v,m)      score one dart, see the shape noted in each mode
//   turnTotal(turn)       the completed turn's total
//   afterTurn()           before the turn passes on; true = game is over
//   afterPlayerSwitch()   after the turn passes on; true = game is over
//   header()              the round label and players-left count
//   bustStatus(turn)      the bust indicator, if the mode has one
//   activeScore(player)   the big number on the active player card
//   modeDisplay(player)   HTML for the mode's hint line, or null
//   highlightNumbers()    light up / dim / disable the number buttons
//   setBoardLayout()      which panels the mode's scoreboard owns
//   renderScoreboard()    the panel beside the active player card
//   playerScoreText(p)    what a player card shows instead of "N points"
//   showTurnHistory       false to hide the per-player turn tape
//   multPreview(num,mult) whether a number wears a pending-multiplier badge
//   aimDart(player,left)  the field a bridge dart aimed at (polar.js dots)
//   cpuIdeal(player)      the CPU's next planned dart
//   cpuAfterDart(p,info)  post-dart bookkeeping the CPU turn needs
//   restoreTarget(popped) roll the mode's progression back to a popped turn
//   undoDartEvent(p,turn) walk back what a dart did, before the stats
//   revertDart(p,ctx)     undo one dart's scoring
//   afterRevert(p,turn)   applied last, over every mode branch
//   resultScore(p)        the score the results list shows
//   resultLine(p)         the detail line under each name
//   roundsValue()         the "Rounds" stat on the results screen
//   roundsLabel           what that stat is called
const MODES = {};

// The mode this game is playing. Every shared call site goes through here.
function mode() {
  return MODES[state.mode];
}

// The 3 s delay a completed turn gets before the game moves on. An
// intervening undo bumps throwCount, which is what cancels the pending call.
function deferAfterTurn(fn) {
  const thisCount = state.throwCount;
  setTimeout(() => {
    if (thisCount == state.throwCount) fn();
  }, 3000);
}

// The single number to throw, shown large (the bull as "Bull") — used by the
// Shanghai target and the other modes' scoring hints.
// The modes with no number tint of their own still have to clear the classes
// the cricket/shanghai/hunter tints leave behind.
function clearNumberStates() {
  $$('.num-btn, .special-btn, .preset-btn').forEach(btn => {
    btn.classList.remove('state-hit', 'state-closed', 'state-closed-all');
  });
}

function modeTargetHtml(n) {
  return `<span class="mode-target">${n === BULL_NUMBER ? 'Bull' : n}</span>`;
}

// The turn total for the three modes that score per dart (cricket, shanghai,
// hunter): only darts that hit a scoring number count.
function modeScoringTurnTotal(turn) {
  return turn.values.reduce((sum, val, i) => {
    if (turn._scoring && turn._scoring[i] > 0) return sum + turn._scoring[i];
    return sum;
  }, 0);
}

// The header every mode except Shanghai shows: the round count and, while
// more than one player is still in, how many are left.
function modeDefaultHeader() {
  $('#round-label').textContent = `Round ${state.round}`;
  const finishedCount = state.players.filter(p => p.finished).length;
  const remaining = state.players.length - finishedCount;
  $('#finish-count').textContent = remaining > 1 ? `${remaining} Players left` : '';
}