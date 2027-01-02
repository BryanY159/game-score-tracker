import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { resolveDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31: the Resolving slot (FR-22 AC-8), Swap in three steps (AC-7), and the targets each
 * effect offers (AC-2). A synthetic deck, stacked so each test is exact.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).getByRole('group').locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const slot = (page: Page, name: string) => area(page, name).locator('[data-resolving]');
const step = (page: Page, name: string) => slot(page, name).locator('[data-resolving-step]');
const target = (page: Page, name: string, text: string) => page.getByRole('button', { name: `${name}: ${text}` });
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
}
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

test('Swap: four steps in the Resolving slot; the turn moves on only after the last card; Undo reverses it all', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 2, Bo 5, Christopher 7, Ann 3, Bo 6, Christopher 1; then Ann draws Swap. Three players with
  // cards, so each step is a real choice (with two, the second player is picked automatically: M39).
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'n5', 'n7', 'n3', 'n6', 'n1', 'sw'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1, 2]) }));
  await tap(page, 'Ann');
  await expect(slot(page, 'Ann')).toHaveAttribute('data-resolving', 'Swap');
  await expect(slot(page, 'Ann').locator('[data-resolving-title]')).toHaveText('Swap');
  await expect(step(page, 'Ann')).toHaveText('Hold a player');
  await expectLayoutClean(page);
  await holdOn(target(page, 'Bo', 'Hold to swap'));
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Bo').filter({ hasText: '6' }).click();
  // The second player (2026-12-31): still Ann's turn, the Swap card still in the slot; Bo isn't a target again.
  await expect(step(page, 'Ann')).toHaveText('Hold another player');
  await expect(target(page, 'Bo', 'Hold to swap')).toHaveCount(0);
  await expect(status(page, 'Bo')).toHaveText('Waiting');
  await expect(cards(page, 'Ann')).toHaveText(['2', '3']);
  await expectLayoutClean(page);
  await holdOn(target(page, 'Ann', 'Hold to swap'));
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Ann').filter({ hasText: '2' }).click();
  await expect(cards(page, 'Ann')).toHaveText(['3', '6']);
  await expect(cards(page, 'Bo')).toHaveText(['5', '2']);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(slot(page, 'Ann')).toHaveCount(0);
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Ann')).toHaveText(['2', '3']);
  await expect(cards(page, 'Bo')).toHaveText(['5', '6']);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
});

test('a choice action slides to the discard pile; with Reduce Motion it just disappears', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Two cards each, so the cards are real choices; Ann, the only second player, is picked automatically (M39).
  await seatTable(page, rulesSession(2, d, { order: ['n2', 'n5', 'n3', 'n6', 'sw'], actions: (ids) => draws(ids, [0, 1, 0, 1]) }));
  await tap(page, 'Ann');
  await holdOn(target(page, 'Bo', 'Hold to swap'));
  await cards(page, 'Bo').filter({ hasText: '5' }).click();
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Ann').filter({ hasText: '2' }).click();
  await expect(slot(page, 'Ann')).toHaveAttribute('data-leaving', 'discard');
  await expect(slot(page, 'Ann')).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await tap(page, 'Ann');
  await holdOn(target(page, 'Bo', 'Hold to swap'));
  await cards(page, 'Bo').filter({ hasText: '5' }).click();
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Ann').filter({ hasText: '2' }).click();
  await expect(slot(page, 'Ann')).toHaveCount(0, { timeout: 100 });
});

test('a no-choice action shows for about a second, then resolves', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann draws Draw again, then a 4.
  await seatTable(page, rulesSession(2, d, { order: ['ag', 'n4'] }));
  await tap(page, 'Ann');
  const shownAt = Date.now();
  await expect(slot(page, 'Ann')).toHaveAttribute('data-resolving', 'Agn');
  await expect(slot(page, 'Ann').locator('[data-resolving-title]')).toHaveText('Draw again');
  await expect(step(page, 'Ann')).toHaveText('On you');
  await expectLayoutClean(page);
  await page.waitForTimeout(600);
  await expect(slot(page, 'Ann')).toHaveAttribute('data-resolving', 'Agn');
  // Then it waits for Ann's tap (2027-01-02): Draw again no longer draws by itself.
  await expect(step(page, 'Ann')).toHaveText('Tap to draw · 1 left', { timeout: 2000 });
  expect(Date.now() - shownAt).toBeGreaterThanOrEqual(900);
  await expect(cards(page, 'Ann')).toHaveCount(0);
  await tap(page, 'Ann');
  await expect(slot(page, 'Ann')).toHaveCount(0, { timeout: 2000 });
  await expect(cards(page, 'Ann')).toHaveText(['4']);
});

test('a chain shows each action in order, one at a time', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann draws Draw again, which draws Nxt (skip the next player, Bo): Bo is skipped, so it's Christopher's turn.
  await seatTable(page, rulesSession(3, d, { order: ['ag', 'nx'] }));
  await tap(page, 'Ann');
  await expect(slot(page, 'Ann')).toHaveAttribute('data-resolving', 'Agn');
  await expect(slot(page, 'Ann')).toHaveCount(1);
  await expect(step(page, 'Ann')).toHaveText('Tap to draw · 1 left', { timeout: 2000 });
  await tap(page, 'Ann');
  await expect(slot(page, 'Ann')).toHaveAttribute('data-resolving', 'Nxt', { timeout: 2000 });
  await expect(slot(page, 'Ann').locator('[data-resolving-title]')).toHaveText('Skip');
  await expect(step(page, 'Ann')).toHaveText('On Bo');
  await expect(page.locator('[data-resolving]:not([data-leaving])')).toHaveCount(1);
  await expect(slot(page, 'Ann')).toHaveCount(0, { timeout: 2000 });
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
});

test('the Target picker offers only the targets that make sense for the effect', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, `#/decks/${d.id}/edit`, { decks: [d] });
  await page.getByRole('button', { name: 'Edit card Swap' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Edit card' });
  const targets = sheet.getByRole('radiogroup', { name: 'Target' }).getByRole('radio');
  // Swap picks both players at the table (2026-12-31): no Target choice.
  await expect(sheet.locator('[data-pick-two]')).toContainText('Pick any two players');
  await expect(targets).toHaveCount(0);
  for (const e of ['Steal a card from a player', 'Give this card']) {
    await sheet.getByRole('radio', { name: e }).click();
    await expect(targets).toHaveText(['Another player', 'Next player']);
  }
  for (const e of ['Make a player draw N', 'Put a player out', "Skip a player's next turn", 'Discard a card from a player', 'Discard all']) {
    await sheet.getByRole('radio', { name: e }).click();
    await expect(targets).toHaveText(['Any player', 'Another player', 'Yourself', 'Next player']);
  }
  for (const e of ['Shield (cancels your next bust)', 'Draw again', 'All or nothing']) {
    await sheet.getByRole('radio', { name: e }).click();
    await expect(sheet.getByRole('radiogroup', { name: 'Target' })).toHaveCount(0);
  }
  await expectLayoutClean(page);
});
