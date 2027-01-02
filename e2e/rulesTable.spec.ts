import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { SESSION_KEY } from '../src/domain/decks/tableSession';
import type { RulesState } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { rulesDeck, rulesSession } from './fixtures/rulesTable';

/** FR-22 AC-8 (M25): the table with deck rules on. A synthetic deck, stacked so each test is exact. */

const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const totals = (page: Page, name: string) => area(page, name).locator('[data-totals]');
const target = (page: Page, name: string, text: string) => page.getByRole('button', { name: `${name}: ${text}` });
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(520); // the 500 ms gate between draws
}
async function hold(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}
const state = (page: Page) => page.evaluate((k) => (JSON.parse(sessionStorage.getItem(k)!) as { rules: RulesState }).rules, SESSION_KEY);

test('manual actions off: a chain with two picks, a bust with its reason, the turn skips, Undo takes back the whole chain; no manual tools', async ({ page }) => {
  const d = rulesDeck({ allowManual: false });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['d2', 'sk', 'n5', 'n5'] }));
  await expect(page.getByRole('button', { name: 'Deck' })).toHaveCount(0);
  await expect(totals(page, 'Ann')).toHaveText('0 → 0');
  // Ann draws "Draw 2": she picks Bo.
  await tap(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Pick a player');
  await expect(target(page, 'Christopher', 'Hold to make draw 2')).toBeVisible();
  await expectLayoutClean(page);
  await holdOn(target(page, 'Bo', 'Hold to make draw 2'));
  // Bo taps to take each card (2027-01-02). The first is Skip: Bo picks Christopher, then takes a 5.
  await expect(status(page, 'Bo')).toHaveText('Drawing');
  await tap(page, 'Bo');
  await expect(status(page, 'Bo')).toHaveText('Pick a player');
  await holdOn(target(page, 'Christopher', 'Hold to skip'));
  await tap(page, 'Bo');
  await expect(cards(page, 'Bo')).toHaveText(['5']);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  // Undo takes back the draw, both picks and both forced cards.
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Bo')).toHaveCount(0);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  expect((await state(page)).deck.slice(0, 2).map((c) => c.label)).toEqual(['D2', 'Skip']);
  // Again, then Bo draws a second 5: bust, with the reason; Christopher's turn is skipped.
  await tap(page, 'Ann');
  await holdOn(target(page, 'Bo', 'Hold to make draw 2'));
  await tap(page, 'Bo');
  await holdOn(target(page, 'Christopher', 'Hold to skip'));
  await tap(page, 'Bo');
  await tap(page, 'Bo');
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await expect(area(page, 'Bo').locator('[data-bust]')).toHaveText('Bust · duplicate 5');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await expectLayoutClean(page);
});

test('manual actions off: a Shield saves a bust, a kept action is used on a later turn (only Use shows), hold to stay, round end, results, next round, game end', async ({
  page,
}) => {
  const d = rulesDeck({ allowManual: false, end: { kind: 'target', n: 12 } });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['sh', 'n4', 'kk', 'n6', 'n6', 'n6', 'n3'] }));
  await tap(page, 'Ann'); // Shield, kept
  await expect(area(page, 'Ann').getByLabel('1 Shield')).toBeVisible();
  await tap(page, 'Bo'); // 4
  await tap(page, 'Christopher'); // Kick, kept
  await tap(page, 'Ann'); // 6
  await tap(page, 'Bo'); // 6
  // A Number card can't be lifted with manual actions off; the kept Kick shows only Use.
  await cards(page, 'Christopher').filter({ hasText: 'Kick' }).click();
  const panel = page.getByRole('group', { name: 'Card Kick' });
  await expect(panel.getByRole('button', { name: 'Use' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Discard' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Give' })).toHaveCount(0);
  await expectLayoutClean(page);
  await panel.getByRole('button', { name: 'Use' }).click();
  await holdOn(target(page, 'Bo', 'Hold to put out'));
  await expect(status(page, 'Bo')).toHaveText('Out');
  await expect(status(page, 'Christopher')).toHaveText('Your turn'); // using a card doesn't end the turn
  await hold(page, 'Christopher');
  await expect(status(page, 'Christopher')).toHaveText('Out');
  // Ann's second 6 would bust: her Shield cancels it.
  await tap(page, 'Ann');
  await expect(page.getByRole('status').first()).toHaveText('Shield used');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await expect(area(page, 'Ann').getByLabel('1 Shield')).toHaveCount(0);
  await hold(page, 'Ann');
  await expect(page.getByText("Everyone's out").first()).toBeVisible();
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(area(page, 'Bo').locator('[data-round-result]')).toContainText('+10');
  await expect(area(page, 'Bo').locator('[data-round-result]')).toContainText('Total 10 · 1st');
  await expect(area(page, 'Ann').locator('[data-round-result]')).toContainText('Total 6 · 2nd');
  await expectLayoutClean(page);
  await area(page, 'Ann').getByRole('button', { name: 'Next round' }).click();
  // Round 2: Bo starts and reaches the target.
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(totals(page, 'Bo')).toHaveText('10 → 10');
  await tap(page, 'Bo'); // 3
  await expect(totals(page, 'Bo')).toHaveText('10 → 13');
  // One draw a turn: the turn passed to Christopher, then Ann, then back to Bo.
  await hold(page, 'Christopher');
  await hold(page, 'Ann');
  await hold(page, 'Bo');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(area(page, 'Bo').getByRole('button', { name: 'Results' })).toBeVisible();
  await expect(area(page, 'Bo').locator('[data-round-result]')).toContainText('Total 13 · Winner');
  await expect(page.getByRole('button', { name: 'Next round' })).toHaveCount(0);
  // Undo end round (the center button) brings the round back.
  await page.getByRole('button', { name: 'Undo end round' }).click();
  await expect(page.getByText("Everyone's out").first()).toBeVisible();
});

test('manual actions on: Give that makes a duplicate busts the receiver; Deal to resolves an action, keeps a Keep card and stops at a bust; Skip, Put out; each logged as manual', async ({
  page,
}) => {
  const d = rulesDeck({ allowManual: true });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'n2', 'n7', 'sk', 'kk', 'n7', 'n4'] }));
  await tap(page, 'Ann');
  await tap(page, 'Bo');
  await tap(page, 'Christopher');
  // Give Ann's 2 to Bo: a duplicate, so Bo busts at once.
  await cards(page, 'Ann').first().click();
  const panel = page.getByRole('group', { name: 'Card 2' });
  await expect(panel.getByRole('button', { name: 'Discard' })).toBeVisible();
  await panel.getByRole('button', { name: 'Give' }).click();
  await holdOn(target(page, 'Bo', 'Hold to give'));
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Deal 1 to Christopher: a Skip, resolved as if drawn. Bo is bust, so Ann is the only other
  // player: picked automatically (M39).
  await page.getByRole('button', { name: 'Deck' }).click();
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'Deal 1' }).click();
  await holdOn(target(page, 'Christopher', 'Hold to deal 1'));
  await expect(area(page, 'Christopher').locator('[data-resolving-step]')).toHaveText('To Ann');
  await expect(area(page, 'Christopher').locator('[data-resolving]')).toHaveCount(0);
  // Deal 3: Kick is kept, then a second 7 busts Christopher and the deal stops (the 4 stays on the deck).
  await page.getByRole('button', { name: 'Deck' }).click();
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'Deal 3' }).click();
  await holdOn(target(page, 'Christopher', 'Hold to deal 3'));
  await expect(cards(page, 'Christopher')).toHaveText(['7', 'Kick', '7']);
  await expect(area(page, 'Christopher').locator('[data-bust]')).toHaveText('Bust · duplicate 7');
  expect((await state(page)).deck[0]!.label).toBe('4');
  // Undo puts the whole deal back, then deal again.
  await area(page, 'Ann').getByRole('button', { name: 'Undo deal' }).click();
  await expect(cards(page, 'Christopher')).toHaveText(['7']);
  expect((await state(page)).deck.slice(0, 3).map((c) => c.label)).toEqual(['Kick', '7', '4']);
  await page.getByRole('button', { name: 'Deck' }).click();
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'Deal 3' }).click();
  await holdOn(target(page, 'Christopher', 'Hold to deal 3'));
  await expect(area(page, 'Christopher').locator('[data-bust]')).toHaveText('Bust · duplicate 7');
  // Skip, then Put out (Ann is the only one in, so both come back to her).
  await page.getByRole('button', { name: 'Deck' }).click();
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Deck' }).click();
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'Put out' }).click();
  await holdOn(target(page, 'Ann', 'Hold to put out'));
  await page.getByRole('button', { name: 'End round' }).first().click();
  const s = await state(page);
  expect(s.rounds[0]!.players['p-ann']!.manual.map((m) => m.kind)).toEqual(['give', 'deal', 'deal', 'skip', 'putOut']);
  expect(s.rounds[0]!.players['p-bo']!.manual).toEqual([]);
});

test('draw until you stay: the unique numbers bonus ends the round at once, with its reason; the area shows the bonus in its total', async ({ page }) => {
  const d = rulesDeck({ turns: 'untilStay', bonus: { n: 3, x: 15 } });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n3'] }));
  await tap(page, 'Ann');
  await tap(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await tap(page, 'Ann');
  await expect(page.getByText('Unique numbers bonus').first()).toBeVisible();
  await expect(totals(page, 'Ann')).toHaveText('0 → 21');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(area(page, 'Ann').locator('[data-round-result]')).toContainText('+21');
  await expectLayoutClean(page);
});

test('the fallback target: "Make another player draw 2" with no one else in makes the drawer draw', async ({ page }) => {
  const d = rulesDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(2, d, { order: ['n4', 'd2', 'n5', 'n6'] }));
  await tap(page, 'Ann');
  await hold(page, 'Bo');
  await expect(status(page, 'Bo')).toHaveText('Out');
  await tap(page, 'Ann');
  // Ann taps to take both (2027-01-02), once the card has shown in the Resolving slot.
  await expect(area(page, 'Ann').locator('[data-tap-draw]')).toHaveText('Tap to draw · 2 left');
  await tap(page, 'Ann');
  await tap(page, 'Ann');
  await expect(cards(page, 'Ann')).toHaveText(['4', '5', '6']);
  await expect(status(page, 'Ann')).not.toHaveText('Pick a player');
  await expect(totals(page, 'Ann')).toHaveText('0 → 15');
});
