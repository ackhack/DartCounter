// ===========================
// DART COUNTER - Hunter Mode
// ===========================
'use strict';

// Hunter (plans/hunterGamemode.txt): every player walks the same ring of
// numbers, offset around the board. Player 0 starts on the ring's first
// number, the next hunterGap() further along it, and so on.
const HUNTER_START = 1;
const HUNTER_OPPOSITE = 19;

// The ring hunter walks, in the order the numbers sit on the board: it hops
// between the two halves, always landing on the opposite half from where it
// came. The bull is no target in this mode, so the ring is the 20 numbers.
// Index 0 is the first target, so a player who has not walked yet stands on 1.
const HUNTER_ORDER = [1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14,
  9, 12, 5, 20];
// 1, 2, 3, ... 20 — the order the numbers are printed in, kept as the
// alternative the start screen offers.
const HUNTER_SEQUENTIAL_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
  15, 16, 17, 18, 19, 20];

// The ring this game walks.
function hunterRing() {
  return state.hunterOrder === 'sequential' ? HUNTER_SEQUENTIAL_ORDER : HUNTER_ORDER;
}
function hunterCycle() {
  return hunterRing().length;
}
// How far apart consecutive players start — the numbers opposite each other on
// the board, however this ring happens to order them.
function hunterGap() {
  const ring = hunterRing();
  const start = ring.indexOf(HUNTER_START);
  const opposite = ring.indexOf(HUNTER_OPPOSITE);
  return ((opposite - start) % ring.length + ring.length) % ring.length || 1;
}

// The target the player is on — their offset around the ring.
function hunterTarget(player) {
  const ring = hunterRing();
  const cycle = ring.length;
  return ring[(((player.hunterIndex % cycle) + cycle) % cycle)];
}

// The unfinished player furthest round the ring — the one to catch.
function hunterPlayerAhead(player) {
  return state.players
    .filter(p => p !== player && !p.finished)
    .sort((a, b) => hunterProgress(b) - hunterProgress(a))[0] || null;
}

// How far the player has walked around the ring — the hunter ranking.
function hunterProgress(player) {
  return Math.max(0, player.hunterIndex | 0);
}

// Every number a hunter player is on — the active player's is the only one
// they may throw at, the others are the ones ahead (see
// renderHunterNumberHighlight).
function playerAimTargets() {
  return new Set(state.players.filter(p => !p.finished).map(hunterTarget));
}

// --- Scoring ---

// A dart on your own target walks you one number around the ring; a dart on
// the target of the player directly ahead of you overtakes them and takes
// their place (they are out of the game). Overtaking everybody leaves you the
// last one standing, which ends the game.
function processHunterScore(player, value, multiplier) {
  const target = hunterTarget(player);
  const scored = value === target ? value * multiplier : 0;
  if (scored) player.runs += scored;

  const event = { scored, walkedOn: false, overtaken: null };

  if (value === target) {
    player.hunterIndex++;
    event.walkedOn = true;
  } else {
    const ahead = hunterPlayerAhead(player);
    if (ahead && value === hunterTarget(ahead)) {
      // Ranked below the passer, who is still in the hunt.
      ahead.finished = true;
      ahead.currentGamePosition = state.players.filter(p => !p.finished).length;
      // Take their place on the ring and walk on to the next number.
      player.hunterIndex = ahead.hunterIndex + 1;
      event.overtaken = ahead.id;
    }
  }

  // Nobody left to hunt — the passer is the winner.
  if (state.players.every(p => p === player || p.finished)) {
    player.finished = true;
    player.currentGamePosition = 1;
  }
  return { scored, event };
}

// --- Init ---

// Every player starts on their own number, offset around the ring (player 0
// on the ring's first number, the next on the one opposite it, and so on).
function initHunter() {
  state.players.forEach((p, i) => {
    p.hunterIndex = (i * hunterGap()) % hunterCycle();
  });
}

// --- Rendering ---

// Light up every number a player is on — the active player's own is the only
// one they may throw at (everything else, including the numbers the players
// ahead are on, is switched off so a stray tap can't score on the wrong
// target). The players ahead stay lit so they can still be seen. The bull is
// no target here, so the bull buttons are off the board.
function renderHunterNumberHighlight() {
  // The CPU throw pass owns the panel while it throws.
  const cpuTurn = !!state.players[state.currentPlayerIndex]?.isCpu && !state.gameOver;
  $$('.num-btn, .special-btn').forEach(btn => {
    btn.classList.remove('current', 'dimmed', 'off-board');
    btn.disabled = false;
  });
  if (cpuTurn) return;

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
  $$('.special-btn[data-special="bull"], .special-btn[data-special="bulleye"]')
    .forEach(btn => {
      btn.classList.add('off-board');
      btn.disabled = true;
    });
}

// --- CPU aim ---

// The field the CPU aims at in hunter: the triple of the number it stands on —
// the only dart that walks it on (or takes it past somebody standing there).
function cpuHunterIdeal(player) {
  const target = hunterTarget(player);
  return target === BULL_NUMBER ? 'BE' : 'T' + target;
}

// --- Undo ---

// The dart being taken back may have overtaken somebody — undo the overtake
// before the stats so the player it belongs to is still on the board.
function undoHunterDart(player, turn) {
  const event = turn._hunter && turn._hunter.pop();
  if (!event) return;

  if (event.walkedOn) {
    // The dart walked the thrower on one number — step back off it.
    if (player.hunterIndex > 0) player.hunterIndex--;
  } else if (event.overtaken !== null) {
    // The dart took the player ahead out. They are back on the board, and
    // the thrower is back where the overtake left them from: one number
    // short of the ring position they now stand on.
    const victim = state.players.find(p => p.id === event.overtaken);
    if (victim) {
      victim.finished = false;
      victim.currentGamePosition = 0;
    }
    if (player.hunterIndex > 0) player.hunterIndex--;
  }
}

function revertHunterDart(player, ctx) {
  if (ctx.scored > 0) {
    player.runs -= ctx.scored;
  }
  // Undoing a winning dart puts the winner back in the hunt.
  if (player.finished) {
    player.finished = false;
    player.currentGamePosition = 0;
  }
}

MODES.hunter = {
  label: 'Hunter',
  optionsEl: '#hunter-options',
  init: initHunter,
  showPresets: false,
  scoreDart: processHunterScore,
  turnTotal: modeScoringTurnTotal,
  modeDisplay: (player) => modeTargetHtml(hunterTarget(player)),
  highlightNumbers: renderHunterNumberHighlight,
  header: modeDefaultHeader,
  activeScore: (player) => player.runs,
  playerScoreText: (p) => `on ${hunterTarget(p)}`,
  multPreview: (num) => playerAimTargets().has(num),
  aimDart: (player) => player ? cpuHunterIdeal(player) : DEFAULT_PLAYER_AIM,
  cpuIdeal: cpuHunterIdeal,
  cpuAfterDart: () => {},
  undoDartEvent: undoHunterDart,
  revertDart: revertHunterDart,
  resultScore: (p) => p.runs,
  resultLine: (p) => `<span>${p.finished ? '🏆 Won the hunt' : 'Out'}</span>
                 <span>${p.runs} points | ${p.turns} darts</span>`
};