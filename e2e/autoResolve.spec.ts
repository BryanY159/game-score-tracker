import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { autoDeck, rulesSession } from './fixtures/rulesTable';

/**
 * Auto-resolve actions with no real choice (2027-01-02): the card shows in the Resolving slot with
 * what happened for about 1.5 s, then goes on by itself. A synthetic deck, stacked so each test is exact.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).getByRole('group').locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const slot = (page: Page, name: string) => area(page, name).locator('[data-resolving]');
const title = (page: Page, name: string) => slot(page, name).locator('[data-resolving-title]');
const step = (page: Page, name: string) => slot(page, name).locator('[data-resolving-step]');
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
}
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

/** It shows for about 1.5 s: still there after 1 s, gone by 2.5 s. */
async function showsForAutoTime(page: Page, name: string) {
  await page.waitForTimeout(1000);
  await expect(slot(page, name)).toBeVisible();
  await expect(slot(page, name)).toHaveCount(0, { timeout: 1500 });
}

test('Discard with nothing to discard: "No cards to discard", then to the discard pile', async ({ page }) => {
  const d = autoDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(2, d, { order: ['dc'] }));
  await tap(page, 'Ann');
  await expect(title(page, 'Ann')).toHaveText('Discard');
  await expect(step(page, 'Ann')).toHaveText('No cards to discard');
  // The slot says it: no second note in the center.
  await expect(page.getByText('No one to target')).toHaveCount(0);
  await expectLayoutClean(page);
  await showsForAutoTime(page, 'Ann');
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(cards(page, 'Ann')).toHaveCount(0);
});

test('Give to the only eligible player: picked automatically, "To Bo"', async ({ page }) => {
  const d = autoDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Cy stays first: Bo is the only other player in.
  await seatTable(
    page,
    rulesSession(3, d, {
      order: ['n1', 'n2', 'gv'],
      actions: (ids) => [
        { type: 'draw', by: ids[0]! },
        { type: 'draw', by: ids[1]! },
        { type: 'stay', by: ids[2]! },
      ],
    }),
  );
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // No Hold to give on anyone: nothing to choose.
  await tap(page, 'Ann');
  await expect(title(page, 'Ann')).toHaveText('Give');
  await expect(step(page, 'Ann')).toHaveText('To Bo');
  await expect(page.getByRole('button', { name: /Hold to give/ })).toHaveCount(0);
  await expectLayoutClean(page);
  await showsForAutoTime(page, 'Ann');
  await expect(cards(page, 'Bo').filter({ hasText: 'Gift' })).toHaveCount(1);
});

test('Steal from a one-card hand: the card is taken automatically, "Bo’s 5"; Undo reverses it', async ({ page }) => {
  const d = autoDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(2, d, { order: ['n2', 'n5', 'st'], actions: (ids) => draws(ids, [0, 1]) }));
  await tap(page, 'Ann');
  await expect(title(page, 'Ann')).toHaveText('Steal');
  await expect(step(page, 'Ann')).toHaveText("Bo's 5");
  await expectLayoutClean(page);
  await showsForAutoTime(page, 'Ann');
  await expect(cards(page, 'Ann')).toHaveText(['2', '5']);
  await expect(cards(page, 'Bo')).toHaveCount(0);
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Ann')).toHaveText(['2']);
  await expect(cards(page, 'Bo')).toHaveText(['5']);
});

test('a kept Steal with no one to steal from: Use is disabled, with why', async ({ page }) => {
  const d = autoDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann keeps Nab; Bo stays with no cards: on Ann's turn, no one has a card.
  await seatTable(
    page,
    rulesSession(2, d, {
      order: ['sk'],
      actions: (ids) => [
        { type: 'draw', by: ids[0]! },
        { type: 'stay', by: ids[1]! },
      ],
    }),
  );
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await cards(page, 'Ann').filter({ hasText: 'Nab' }).click();
  const use = area(page, 'Ann').getByRole('button', { name: 'Use' });
  await expect(use).toBeDisabled();
  await expect(area(page, 'Ann').locator('[data-use-blocked]')).toHaveText('No one to steal from');
  expect((await use.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expectLayoutClean(page);
});
