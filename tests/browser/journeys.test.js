// ===========================
// DART COUNTER - Browser Tests
// ===========================
// Run: node --test tests/browser/
//
// Drives the real app in a real Chromium: a static server serves the project
// root, Playwright clicks the actual buttons, and every assertion is about
// what the screen shows rather than the state object behind it. This is the
// layer the unit tests under tests/*.test.js cannot reach — event wiring,
// selectors, CSS visibility, and the deliberate 3s pause before a turn hands
// over so the last dart can be read.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launchApp, TURN_HANDOFF_MS } = require('./helpers');

const GAME = '#game-screen';
const SETUP = '#setup-screen';
const STATS = '#stats-screen';

const names = (page) => page.locator('.name-input-wrapper .name-input');
const activeScreen = (page) => page.locator('.screen.active').getAttribute('id');
const activeName = (page) => page.locator('#active-player-name').innerText();
const activeScore = (page) => page.locator('#active-player-score').innerText();
const roundLabel = (page) => page.locator('#round-label').innerText();
const slotText = (page, i) => page.locator(`#throw-${i}`).innerText();
const bustVisible = (page) => page.locator('#turn-status').isVisible();

// `allInnerTexts` does not resolve against this app's DOM — inner text is
// read element by element instead.
const innerTexts = async (page, selector) => {
  const items = page.locator(selector);
  const out = [];
  for (let i = 0, n = await items.count(); i < n; i++) {
    out.push((await items.nth(i).innerText()).trim());
  }
  return out;
};
const logChips = (page) => innerTexts(page, '#throw-log .throw-log-chip');
const playerCardNames = (page) => innerTexts(page, '#players-list .player-card-name');

// The third dart of a turn renders the next player after a deliberate pause.
const handover = (page, playerName) =>
  page.waitForFunction(
    (name) => document.querySelector('#active-player-name').textContent.trim() === name,
    playerName,
    { timeout: TURN_HANDOFF_MS + 5000 }
  );

// Waits out the turn-end pause. Clicking during it is unsafe: the handover
// timer fires on its own schedule and re-renders over whatever was clicked.
const settle = (page) => page.waitForTimeout(TURN_HANDOFF_MS + 1200);

// Starts a 301 X01 game with the given human players. No CPU — a CPU turn
// plays itself while the test is still clicking.
async function startGame(page, playerNames) {
  await page.locator('.count-btn[data-count="2"]').click();
  while ((await names(page).count()) > playerNames.length) {
    await page.locator('.name-input-wrapper').last().locator('.remove-player-btn').click();
  }
  for (let i = 0; i < playerNames.length; i++) {
    await names(page).nth(i).fill(playerNames[i]);
  }
  await page.locator('#start-game-btn').click();
  await page.waitForSelector(`${GAME}.active`);
}

// Throws one dart on the active player's behalf. The multiplier is picked
// first and applies to this dart alone.
async function dart(page, { mult, num }) {
  if (mult) await page.locator(`#game-screen .mult-btn[data-mult="${mult}"]`).click();
  if (num) await page.locator(`#game-screen .num-btn[data-num="${num}"]`).click();
  await page.waitForTimeout(250);
}

// Alice goes out on 301: 100, then 140, then bull + D18 on 61. The other
// player misses out every turn so they never threaten the finish.
async function aliceWins(page, [p1, p2] = ['Alice', 'Bob']) {
  const preset = async (turn) => {
    await page.locator(`.preset-btn[data-turn="${turn}"]`).click();
    await settle(page);
  };
  await preset('T20 20 20');   // 301 -> 201
  await page.locator('.preset-btn[data-turn="0 0 0"]').click();
  await handover(page, p1);    // p2 misses out
  await preset('T20 T20 20');  // 201 -> 61
  await page.locator('.preset-btn[data-turn="0 0 0"]').click();
  await handover(page, p1);
  await page.locator('.special-btn[data-special="bull"]').click(); // 61 -> 36
  await dart(page, { mult: 2, num: 18 });                        // 36 -> 0, win
}

test('setup screen loads, is the only visible screen, and the console stays clean', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  assert.equal(await activeScreen(page), 'setup-screen');
  assert.equal(await page.locator(`${SETUP}.active`).isVisible(), true);
  assert.equal(await page.locator(GAME).isVisible(), false);
  assert.equal(await page.locator(STATS).isVisible(), false);
  assert.equal(await page.locator('#end-modal.hidden').isVisible(), false);

  // The mode picker defaults to X01 and shows exactly its own option block.
  assert.equal(await page.locator('.mode-btn.active').getAttribute('data-mode'), 'x01');
  assert.equal(await page.locator('#x01-options').isVisible(), true);
  assert.equal(await page.locator('#cricket-options').isVisible(), false);
  assert.equal(await page.locator('#shanghai-options').isVisible(), false);
  assert.equal(await page.locator('#hunter-options').isVisible(), false);

  // A fresh browser has three empty player rows and 301 selected.
  assert.equal(await names(page).count(), 3);
  assert.equal(await page.locator('.score-btn.active').getAttribute('data-score'), '301');

  assert.deepEqual(app.errors, []);
});

test('mode buttons swap the setup options and the header label', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  const blocks = {
    x01: '#x01-options',
    cricket: '#cricket-options',
    shanghai: '#shanghai-options',
    hunter: '#hunter-options'
  };
  for (const [mode, selector] of Object.entries(blocks)) {
    await page.locator(`.mode-btn[data-mode="${mode}"]`).click();
    assert.equal(await page.locator('.mode-btn.active').getAttribute('data-mode'), mode);
    assert.equal(await page.locator(selector).isVisible(), true, `${mode} block should show`);
    for (const [other, otherSel] of Object.entries(blocks)) {
      if (other !== mode) {
        assert.equal(await page.locator(otherSel).isVisible(), false, `${otherSel} should hide`);
      }
    }
  }
  assert.deepEqual(app.errors, []);
});

test('player count buttons rebuild the roster and add/remove keeps it in step', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  await page.locator('.count-btn[data-count="5"]').click();
  assert.equal(await names(page).count(), 5);
  assert.equal(await page.locator('.count-btn.active').getAttribute('data-count'), '5');

  // Adding a row onto a preset count moves the highlight with it.
  await page.locator('#add-player-btn').click();
  assert.equal(await names(page).count(), 6);
  assert.equal(await page.locator('.count-btn.active').getAttribute('data-count'), '6');

  await page.locator('#add-player-btn').click();
  assert.equal(await names(page).count(), 7);
  assert.equal(await page.locator('.count-btn.active').getAttribute('data-count'), '7');

  // Removing a row renumbers the badges behind it.
  await page.locator('.name-input-wrapper').nth(2).locator('.remove-player-btn').click();
  assert.equal(await names(page).count(), 6);
  assert.deepEqual(
    await page.locator('.player-number').allInnerTexts(),
    ['1', '2', '3', '4', '5', '6']
  );

  // Two players is the floor: the ✕ is disabled rather than leaving a game
  // with nobody in it.
  await page.locator('.count-btn[data-count="2"]').click();
  assert.equal(await page.locator('.remove-player-btn:disabled').count(), 2);

  assert.deepEqual(app.errors, []);
});

test('turning a player into a CPU reveals the difficulty slider', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  assert.equal(await page.locator('#cpu-options').isVisible(), false);
  await page.locator('.name-input-wrapper').first().locator('.cpu-toggle-btn').click();
  assert.equal(await page.locator('#cpu-options').isVisible(), true);

  await page.locator('#cpu-difficulty').fill('80');
  assert.equal(await page.locator('#cpu-difficulty-value').innerText(), '80');

  // Toggling the only CPU back off hides the slider again.
  await page.locator('.name-input-wrapper').first().locator('.cpu-toggle-btn').click();
  assert.equal(await page.locator('#cpu-options').isVisible(), false);

  assert.deepEqual(app.errors, []);
});

test('starting a game lands on the game screen with the roster rendered', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  await startGame(page, ['Alice', 'Bob']);

  assert.equal(await activeScreen(page), 'game-screen');
  assert.equal(await page.locator('#game-mode-label').innerText(), 'X01');
  assert.equal(await roundLabel(page), 'Round 1');
  assert.equal(await activeName(page), 'Alice');
  assert.equal(await activeScore(page), '301');

  // Every player has a card, the turn is empty, and undo starts disabled.
  assert.deepEqual(await playerCardNames(page), ['Alice', 'Bob']);
  assert.equal(await slotText(page, 0), '-');
  assert.equal(await slotText(page, 1), '-');
  assert.equal(await slotText(page, 2), '-');
  assert.equal(await page.locator('#undo-btn').isDisabled(), true);
  assert.equal(await page.locator('#next-btn').isDisabled(), false);

  assert.deepEqual(app.errors, []);
});

test('typing dart by dart fills the slots and subtracts from the score', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('#game-screen .num-btn[data-num="20"]').click();
  assert.equal(await slotText(page, 0), '20');
  assert.equal(await activeScore(page), '281');

  // The multiplier applies to the next number only and then resets.
  await page.locator('#game-screen .mult-btn[data-mult="3"]').click();
  await page.locator('#game-screen .num-btn[data-num="20"]').click();
  assert.equal(await slotText(page, 1), 'T20');
  assert.equal(await activeScore(page), '221');

  // A missed dart scores nothing but still fills its slot.
  await page.locator('.special-btn[data-special="0"]').click();
  assert.equal(await slotText(page, 2), 'Miss');
  assert.equal(await activeScore(page), '221');

  assert.deepEqual(await logChips(page), ['20', 'T20', 'Miss']);
  assert.equal(await page.locator('#undo-btn').isDisabled(), false);

  assert.deepEqual(app.errors, []);
});

test('bull and bullseye each score 25', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('.special-btn[data-special="bull"]').click();
  assert.equal(await slotText(page, 0), 'Bull');
  assert.equal(await activeScore(page), '276');

  await page.locator('.special-btn[data-special="bulleye"]').click();
  assert.equal(await slotText(page, 1), 'BE');
  assert.equal(await activeScore(page), '226');

  assert.deepEqual(app.errors, []);
});

test('a quick-turn preset submits a whole turn and hands over', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('.preset-btn[data-turn="T20 20 20"]').click();

  // The turn total is on screen straight away, but the next player is held
  // back so the throw can be read.
  assert.deepEqual(await logChips(page), ['T20', '20', '20']);
  assert.equal(await slotText(page, 0), 'T20');
  assert.equal(await slotText(page, 1), '20');
  assert.equal(await slotText(page, 2), '20');
  assert.equal(await activeName(page), 'Alice');
  assert.equal(await activeScore(page), '201');

  // The card shows the turn's points while the handover is still pending; the
  // per-round history entry only appears once the turn has been committed.
  assert.match(await page.locator('#players-list .player-card').first().innerText(), /100 points/);

  await handover(page, 'Bob');
  assert.equal(await activeScore(page), '301');
  assert.equal(await roundLabel(page), 'Round 2');
  assert.equal(await slotText(page, 0), '-');

  // The completed turn is in Alice's card history.
  const aliceCard = await page.locator('#players-list .player-card').first().innerText();
  assert.match(aliceCard, /Alice/);
  assert.match(aliceCard, /R1/);
  assert.match(aliceCard, /100/);

  assert.deepEqual(app.errors, []);
});

test('a bust reverts the score, flags the turn, and undoes dart by dart', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  // Alice scores 180, leaving 121.
  await dart(page, { mult: 3, num: 20 });
  await dart(page, { mult: 3, num: 20 });
  await dart(page, { mult: 3, num: 20 });
  assert.equal(await activeScore(page), '121');
  await settle(page);

  // Bob throws his turn out so Alice gets a fresh one to bust on.
  await page.locator('.preset-btn[data-turn="0 0 0"]').click();
  await handover(page, 'Alice');
  await settle(page);

  // T20 T20 leaves Alice on 1 — a third triple 20 runs the score below zero.
  await dart(page, { mult: 3, num: 20 });
  await dart(page, { mult: 3, num: 20 });
  assert.equal(await activeScore(page), '1');
  await dart(page, { mult: 3, num: 20 });

  // The score snaps back to what it was when the turn started.
  assert.equal(await activeScore(page), '121');
  assert.equal(await bustVisible(page), true);
  assert.match(await page.locator('#turn-status').innerText(), /BUST/);

  // Only real inputted darts reach the throw tape — the bust ends the turn, so
  // there are no auto-miss fillers to keep out.
  assert.deepEqual(await logChips(page), ['T20', 'T20', 'T20', 'Miss', 'Miss', 'Miss', 'T20', 'T20', 'T20']);

  // Undo takes back darts one at a time. The bust is this turn's third dart,
  // so the first undo takes the turn back to two darts and the bust flag off —
  // the score it walks back to is the one before the busting dart.
  await page.locator('#undo-btn').click();
  assert.equal(await bustVisible(page), false);
  assert.equal(await slotText(page, 0), 'T20');
  assert.equal(await activeScore(page), '1');
  await page.locator('#undo-btn').click();
  assert.equal(await activeScore(page), '61');
  await page.locator('#undo-btn').click();
  assert.equal(await activeScore(page), '121');

  assert.deepEqual(app.errors, []);
});

test('undo takes back darts one at a time', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await dart(page, { num: 19 });
  assert.equal(await activeScore(page), '282');
  assert.equal(await page.locator('#undo-btn').isDisabled(), false);

  // Undoing the dart empties its slot and puts the points back.
  await page.locator('#undo-btn').click();
  assert.equal(await slotText(page, 0), '-');
  assert.equal(await activeScore(page), '301');

  // Nothing is left to undo, so the button goes back to disabled.
  assert.equal(await page.locator('#undo-btn').isDisabled(), true);

  // Throwing again re-enables it.
  await dart(page, { num: 19 });
  assert.equal(await page.locator('#undo-btn').isDisabled(), false);

  // Two darts, so two undoes are needed to empty the turn.
  await dart(page, { mult: 2, num: 19 });
  assert.equal(await activeScore(page), '244');
  await page.locator('#undo-btn').click();
  assert.equal(await activeScore(page), '282');
  await page.locator('#undo-btn').click();
  assert.equal(await activeScore(page), '301');
  assert.equal(await page.locator('#undo-btn').isDisabled(), true);

  assert.deepEqual(app.errors, []);
});

test('undoing a completed turn hands it back to whoever threw it', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('.preset-btn[data-turn="T20 20 20"]').click();
  await handover(page, 'Bob');
  await settle(page);
  await page.locator('.preset-btn[data-turn="0 0 0"]').click();
  await handover(page, 'Alice');
  await settle(page);
  assert.equal(await activeScore(page), '201');

  // The first undo is Bob's turn: it pops off the history and comes back to
  // him, with his darts still loaded so one more takes the turn out.
  await page.locator('#undo-btn').click();
  assert.equal(await activeName(page), 'Bob');
  assert.equal(await slotText(page, 0), 'Miss');
  await page.locator('#undo-btn').click();
  await page.locator('#undo-btn').click();
  assert.equal(await activeName(page), 'Bob');
  assert.equal(await slotText(page, 0), '-');

  // Undoing Bob's turn hands the turn back to Alice, who threw the one
  // before it. Her last dart was the closing 20 of the 100-point turn.
  await page.locator('#undo-btn').click();
  assert.equal(await activeName(page), 'Alice');
  assert.equal(await slotText(page, 0), 'T20');
  assert.equal(await activeScore(page), '221');

  assert.deepEqual(app.errors, []);
});

test('next misses out the rest of the turn', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('#game-screen .num-btn[data-num="20"]').click();
  await page.locator('#next-btn').click();

  await handover(page, 'Bob');
  assert.equal(await activeName(page), 'Bob');
  assert.equal(await activeScore(page), '301');

  assert.deepEqual(app.errors, []);
});

test('finishing a game opens the results modal and records the game', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await aliceWins(page);

  // The finish is held for the last dart to be read, then the modal opens.
  await page.waitForSelector('#end-modal:not(.hidden)', { timeout: TURN_HANDOFF_MS + 5000 });
  assert.equal(await page.locator('#end-modal').isVisible(), true);
  assert.equal(await page.locator('#end-modal h2').innerText(), 'Game Over');

  const results = await innerTexts(page, '#results-list .result-entry');
  assert.equal(results.length, 2);
  assert.match(results[0], /🏆/);
  assert.match(results[0], /Alice/);
  assert.match(results[0], /Finished/);
  assert.match(results[1], /Bob/);

  // One dartboard per player in the modal.
  assert.equal(await page.locator('#player-boards .player-board').count(), 2);

  // The auto-restart countdown runs and can be cancelled.
  assert.match(await page.locator('#auto-restart-countdown').innerText(), /Next game in \d+s/);
  await page.locator('#cancel-restart-btn').click();
  assert.equal(await page.locator('#auto-restart-countdown').innerText(), '');

  // A record was written for the stats screen to derive from.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dartcounter_stats')));
  assert.equal(stored.games.length, 1);
  assert.equal(stored.games[0].winner, 'Alice');
  assert.deepEqual(stored.games[0].results.map((r) => r.name), ['Alice', 'Bob']);

  assert.deepEqual(app.errors, []);
});

test('a finished game shows up on the stats screen and can be expanded', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);
  await aliceWins(page);
  await page.waitForSelector('#end-modal:not(.hidden)', { timeout: TURN_HANDOFF_MS + 5000 });

  await page.locator('#back-to-setup-btn').click();
  assert.equal(await activeScreen(page), 'setup-screen');

  await page.locator('#view-stats-btn').click();
  assert.equal(await activeScreen(page), 'stats-screen');

  // One entry per named player plus the "Recent Games" card.
  const entries = await innerTexts(page, '#stats-list .stats-entry');
  assert.equal(entries.length, 3);
  assert.match(entries[0], /Alice/);
  assert.match(entries[1], /Bob/);
  assert.match(entries[2], /Recent Games/);

  // The detail body is collapsed until the entry is opened.
  const first = page.locator('#stats-list .stats-entry').first();
  assert.equal(await first.locator('.stats-entry-body').isVisible(), false);
  await first.locator('.stats-entry-header').click();
  assert.equal(await first.locator('.stats-entry-body').isVisible(), true);

  // The game itself is recorded under Recent Games — its mode label and
  // winner live in the expanded body, not the header.
  const recent = page.locator('#stats-list .stats-entry').nth(2);
  assert.equal(await recent.locator('.stats-entry-body').isVisible(), false);
  await recent.locator('.stats-entry-header').click();
  assert.equal(await recent.locator('.stats-entry-body').isVisible(), true);
  const recentBody = (await recent.innerText()).trim();
  assert.match(recentBody, /X01 301/);
  assert.match(recentBody, /Alice wins/);

  await page.locator('#stats-back-btn').click();
  assert.equal(await activeScreen(page), 'setup-screen');

  assert.deepEqual(app.errors, []);
});

test('a game played out under placeholder names is not recorded', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);

  // No names typed — the roster is "Player 1" / "Player 2", which the app
  // refuses to persist.
  await page.locator('.count-btn[data-count="2"]').click();
  await page.locator('#start-game-btn').click();
  await page.waitForSelector(`${GAME}.active`);

  // Player 1 goes out on 301, alternating with a miss-out from Player 2.
  await aliceWins(page, ['Player 1', 'Player 2']);

  await page.waitForSelector('#end-modal:not(.hidden)', { timeout: TURN_HANDOFF_MS + 5000 });
  // Nothing is written at all — the app refuses to persist placeholder names.
  assert.equal(await page.evaluate(() => localStorage.getItem('dartcounter_stats')), null);

  await page.locator('#back-to-setup-btn').click();
  await page.locator('#view-stats-btn').click();
  assert.deepEqual(await innerTexts(page, '#stats-list .stats-entry'), []);

  assert.deepEqual(app.errors, []);
});

test('back from a game returns to setup with the roster intact', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);

  await page.locator('#back-btn').click();
  assert.equal(await activeScreen(page), 'setup-screen');

  const values = await page.locator('.name-input').evaluateAll((els) => els.map((e) => e.value));
  assert.deepEqual(values, ['Alice', 'Bob']);
  assert.equal(await names(page).count(), 2);

  assert.deepEqual(app.errors, []);
});

test('a played game is remembered as a name suggestion', async (t) => {
  const app = await launchApp();
  t.after(app.close);
  const page = app.page;
  await page.goto(app.url);
  await startGame(page, ['Alice', 'Bob']);
  await page.locator('#back-btn').click();

  const options = await page.locator('#player-name-suggestions option').evaluateAll(
    (els) => els.map((e) => e.value)
  );
  assert.deepEqual(options, ['Alice', 'Bob']);

  const stored = await page.evaluate(() => localStorage.getItem('dartcounter_player_names'));
  assert.deepEqual(JSON.parse(stored), ['Alice', 'Bob']);

  assert.deepEqual(app.errors, []);
});