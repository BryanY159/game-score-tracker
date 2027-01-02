import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { resolveDeck, rulesSession } from './fixtures/rulesTable';

/** 2026-12-31: Swap between any two players (FR-22 AC-7, AC-8). A synthetic deck, stacked so each test is exact. */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) =>
  area(page, name)
    .getByRole('group', { name: `${name}'s hand` })
    .locator('[data-deck-card]');
const slot = (page: Page, name: string) => area(page, name).locator('[data-resolving]');
const title = (page: Page, name: string) => slot(page, name).locator('[data-resolving-title]');
const step = (page: Page, name: string) => slot(page, name).locator('[data-resolving-step]');
const target = (page: Page, name: string) => page.getByRole('button', { name: `${name}: Hold to swap` });
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
}
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

test('a swap between two other players; the drawer keeps their hand; the same player can not be picked twice', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 2 and 3, Bo 5 and 4, Christopher 6 and 7; then Ann draws Swap. Two cards each, so every
  // step is a real choice (a one-card hand is picked automatically: M39).
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'n5', 'n6', 'n3', 'n4', 'n7', 'sw'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1, 2]) }));
  await tap(page, 'Ann');
  await expect(title(page, 'Ann')).toHaveText('Swap');
  await expect(step(page, 'Ann')).toHaveText('Hold a player');
  for (const p of ['Ann', 'Bo', 'Christopher']) await expect(target(page, p)).toBeVisible();
  await holdOn(target(page, 'Bo'));
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Bo').filter({ hasText: '5' }).click();
  await expect(step(page, 'Ann')).toHaveText('Hold another player');
  // Bo is no longer a target: no swapping within one hand.
  await expect(target(page, 'Bo')).toHaveCount(0);
  await expect(target(page, 'Christopher')).toBeVisible();
  await expectLayoutClean(page);
  await holdOn(target(page, 'Christopher'));
  await expect(step(page, 'Ann')).toHaveText('Tap their card');
  await cards(page, 'Christopher').filter({ hasText: '6' }).click();
  await expect(cards(page, 'Bo')).toHaveText(['4', '6']);
  await expect(cards(page, 'Christopher')).toHaveText(['7', '5']);
  await expect(cards(page, 'Ann')).toHaveText(['2', '3']);
  await expect(slot(page, 'Ann')).toHaveCount(0);
});

test('a one-way swap: only one player has cards, so a card moves to an empty hand', async ({ page }) => {
  const d = resolveDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann draws a 2; then Bo draws Swap: only Ann has a card.
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'sw'], actions: (ids) => draws(ids, [0]) }));
  await tap(page, 'Bo');
  // Ann is the only player to take from, and the 2 her only card: both picked automatically (M39).
  await expect(title(page, 'Bo')).toHaveText('Swap');
  await expect(step(page, 'Bo')).toHaveText("Ann's 2");
  await expect(target(page, 'Bo')).toHaveCount(0);
  await expect(target(page, 'Christopher')).toHaveCount(0);
  await expectLayoutClean(page);
  await expect(title(page, 'Bo')).toHaveText('Swap · one-way');
  await expect(step(page, 'Bo')).toHaveText('Hold another player');
  await expect(target(page, 'Ann')).toHaveCount(0);
  await holdOn(target(page, 'Christopher'));
  await expect(cards(page, 'Christopher')).toHaveText(['2']);
  await expect(cards(page, 'Ann')).toHaveCount(0);
  await expect(slot(page, 'Bo')).toHaveCount(0);
});
