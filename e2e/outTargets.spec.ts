import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { outDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31: modifiers that go to other players (FR-22 AC-2) and cards that can target players
 * who are out (AC-3). A synthetic deck, stacked so each test is exact.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).getByRole('group').locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const totals = (page: Page, name: string) => area(page, name).locator('[data-totals]');
const slot = (page: Page, name: string) => area(page, name).locator('[data-resolving]');
const target = (page: Page, name: string, text: string) => page.getByRole('button', { name: `${name}: ${text}` });
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
}
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

test('a −5 modifier goes to another player: the Resolving slot, "Hold to give −5", their total drops; Undo takes it back', async ({ page }) => {
  const d = outDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 2, Bo 7, Christopher 3; then Ann draws the −5.
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'n7', 'n3', 'm5'], actions: (ids) => draws(ids, [0, 1, 2]) }));
  await tap(page, 'Ann');
  await expect(slot(page, 'Ann').locator('[data-resolving-title]')).toHaveText('−5');
  await expect(slot(page, 'Ann').locator('[data-resolving-step]')).toHaveText('Hold a player');
  await expect(target(page, 'Ann', 'Hold to give −5')).toHaveCount(0);
  await expect(target(page, 'Christopher', 'Hold to give −5')).toBeVisible();
  await expectLayoutClean(page);
  await holdOn(target(page, 'Bo', 'Hold to give −5'));
  await expect(cards(page, 'Bo')).toHaveText(['7', '−5']);
  await expect(totals(page, 'Bo')).toHaveText('0 → 2');
  await expect(cards(page, 'Ann')).toHaveText(['2']);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Bo')).toHaveText(['7']);
});

for (const [mode, card] of [
  ['all', 'sw'],
  ['perCard', 'so'],
] as const)
  test(`a swap into a stayed player that busts them (${mode === 'all' ? 'All eligible cards' : 'Per card'})`, async ({ page }) => {
    const d = outDeck({ outTargets: mode });
    await openApp(page, '#/decks', { decks: [d] });
    // Ann 5, Bo 5, Ann 2, Bo 7, Ann 3; Bo stays; then Ann draws the swap.
    await seatTable(
      page,
      rulesSession(2, d, {
        order: ['n5', 'n5', 'n2', 'n7', 'n3', card],
        actions: (ids) => [...draws(ids, [0, 1, 0, 1, 0]), { type: 'stay', by: ids[1]! }],
      }),
    );
    await expect(status(page, 'Bo')).toHaveText('Out');
    await tap(page, 'Ann');
    // Bo stayed, but this card can target him: his area is a target like any other.
    await expect(target(page, 'Bo', 'Hold to swap')).toBeVisible();
    await expectLayoutClean(page);
    await holdOn(target(page, 'Bo', 'Hold to swap'));
    await cards(page, 'Bo').filter({ hasText: '7' }).click();
    // Ann is the only second player: picked automatically (M39), straight to her cards.
    await expect(area(page, 'Ann').locator('[data-resolving-step]')).toHaveText('Tap their card');
    await cards(page, 'Ann').filter({ hasText: '5' }).click();
    // Bo now holds two 5s: a bust, though he had stayed.
    await expect(status(page, 'Bo')).toHaveText('Bust');
    await expect(area(page, 'Bo').locator('[data-bust]')).toContainText('duplicate 5');
    await expect(cards(page, 'Ann')).toHaveText(['2', '3', '7']);
    await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
    await expect(status(page, 'Bo')).toHaveText('Out');
    await expect(cards(page, 'Bo')).toHaveText(['5', '7']);
  });
