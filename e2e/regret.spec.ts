import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable } from './fixtures/table';
import { rulesDeck, rulesSession } from './fixtures/rulesTable';

/** 2027-01-02 (M36): the regret tracker at the table, and its Rules tab toggle. Synthetic deck only. */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const chip = (page: Page, name: string) => area(page, name).locator('[data-verdict]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(520);
}
async function hold(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}
const draws = (ids: string[]) => ids.map((id): RulesAction => ({ type: 'draw', by: id }));

test('Regret and Good call show on the stayed player’s area once the noted card is drawn', async ({ page }) => {
  const d = rulesDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 1, Bo 2, Christopher 3. Then the deck has 5, 3.
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n3', 'n5', 'n3'], actions: draws }));
  await hold(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Out');
  // Noted, not shown.
  await expect(chip(page, 'Ann')).toHaveCount(0);
  await tap(page, 'Bo');
  await expect(chip(page, 'Ann')).toHaveAttribute('data-verdict', 'regret');
  await expect(chip(page, 'Ann')).toHaveAccessibleName('Regret: 5');
  await expect(chip(page, 'Ann').locator('[data-deck-card]')).toHaveText('5');
  // Christopher stays before a second 3: Bo draws it, and it would have busted him.
  await hold(page, 'Christopher');
  await tap(page, 'Bo');
  await expect(chip(page, 'Christopher')).toHaveAttribute('data-verdict', 'good');
  await expect(chip(page, 'Christopher')).toHaveAccessibleName('Good call: 3');
  await expect(chip(page, 'Ann')).toHaveCount(1);
  await expectLayoutClean(page);
  // Undo of the draw that revealed it takes the verdict away.
  await area(page, 'Bo').getByRole('button', { name: 'Undo draw' }).click();
  await expect(chip(page, 'Christopher')).toHaveCount(0);
  await expect(chip(page, 'Ann')).toHaveCount(1);
});

test('last to stay: the verdict shows on the first draw of round 2, marked Last round, and clears at their first draw', async ({ page }) => {
  const d = rulesDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 1, Bo 2; Ann stays before a 4 (Bo draws it); Bo stays last before a 6.
  await seatTable(page, rulesSession(2, d, { order: ['n1', 'n2', 'n4', 'n6', 'n7'], actions: draws }));
  await hold(page, 'Ann');
  await tap(page, 'Bo');
  await expect(chip(page, 'Ann')).toHaveAttribute('data-verdict', 'regret');
  await hold(page, 'Bo');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await area(page, 'Ann').getByRole('button', { name: 'Next round' }).click();
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Between rounds, Ann's verdict still shows; Bo's card is still waiting.
  await expect(chip(page, 'Ann')).toHaveCount(1);
  await expect(chip(page, 'Bo')).toHaveCount(0);
  await tap(page, 'Ann');
  // Ann's first draw of round 2 clears hers, and reveals Bo's.
  await expect(chip(page, 'Ann')).toHaveCount(0);
  await expect(chip(page, 'Bo')).toHaveAttribute('data-verdict', 'regret');
  await expect(chip(page, 'Bo')).toHaveAttribute('data-verdict-last', '');
  await expect(chip(page, 'Bo')).toContainText('Last round');
  await expect(chip(page, 'Bo')).toHaveAccessibleName('Regret: 6, last round');
  await expectLayoutClean(page);
  await tap(page, 'Bo');
  await expect(chip(page, 'Bo')).toHaveCount(0);
});

test('the Rules tab toggle: on by default when the deck busts on duplicates; off: nothing shows', async ({ page }) => {
  const on = rulesDeck();
  const off = rulesDeck({ bustDuplicate: null, bustOver: 30 }, '00000000-0000-4000-9000-000000000036');
  await openApp(page, `#/decks/${on.id}/edit`, { decks: [on, off] });
  await page.getByRole('radio', { name: /^Rules/ }).click();
  await expect(page.getByRole('switch', { name: 'Regret tracker' })).toHaveAttribute('aria-checked', 'true');
  await page.goto(`./#/decks/${off.id}/edit`);
  await page.getByRole('radio', { name: /^Rules/ }).click();
  await expect(page.getByRole('switch', { name: 'Regret tracker' })).toHaveAttribute('aria-checked', 'false');
  await expectLayoutClean(page);
  // Turned off on a duplicate deck: staying notes nothing.
  const quiet = rulesDeck({ regret: false });
  await openApp(page, '#/decks', { decks: [quiet] });
  await seatTable(page, rulesSession(3, quiet, { order: ['n1', 'n2', 'n3', 'n5'], actions: draws }));
  await hold(page, 'Ann');
  await tap(page, 'Bo');
  await expect(page.locator('[data-verdict]')).toHaveCount(0);
});

test('Draw 2 with tap to take: a duplicate partway stops the rest; Undo reverses the whole action', async ({ page }) => {
  const d = rulesDeck({ allowManual: false });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 1, Bo 4; Ann's D2 on Bo: 5, then another 4 busts him.
  await seatTable(page, rulesSession(2, d, { order: ['n1', 'n4', 'd2', 'n5', 'n4', 'n6'], actions: draws }));
  await tap(page, 'Ann');
  // Bo is the only other player: picked automatically (M39); the draws still wait on his taps.
  await expect(area(page, 'Ann').locator('[data-resolving-step]')).toHaveText('To Bo');
  await expect(area(page, 'Bo').locator('[data-tap-draw]')).toHaveText('Tap to draw · 2 left');
  await tap(page, 'Bo');
  await tap(page, 'Bo');
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await expect(area(page, 'Bo').locator('[data-tap-draw]')).toHaveCount(0);
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(area(page, 'Bo').getByRole('group', { name: "Bo's hand" }).locator('[data-deck-card]')).toHaveText(['4']);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
});
