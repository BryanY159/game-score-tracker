import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { holdOn } from './helpers/hold';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { NUMBERS } from './fixtures/decks';
import { seatTable } from './fixtures/table';
import { comboDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31 (M30): combo action cards, Bonus points, ×0.5, hold to pick a player, and tap
 * anywhere to draw (FR-21 AC-11, AC-13; FR-22 AC-2, AC-5 to AC-8). Synthetic decks only.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) =>
  area(page, name)
    .getByRole('group', { name: `${name}'s hand` })
    .locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const totals = (page: Page, name: string) => area(page, name).locator('[data-totals]');
const target = (page: Page, name: string, text: string) => page.getByRole('button', { name: `${name}: ${text}` });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Edit card' });
async function tapEmpty(page: Page, name: string) {
  const b = (await area(page, name)
    .getByRole('group', { name: `${name}'s hand` })
    .boundingBox())!;
  await page.mouse.click(b.x + b.width - 12, b.y + b.height - 12);
  await page.waitForTimeout(520);
}

test('the editor builds a 3-step card: Draw 2, then put that player out, then +10 bonus to yourself', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, { decks: [NUMBERS] });
  await page.getByRole('button', { name: 'Edit card Wild' }).first().click();
  await sheet(page).getByRole('radio', { name: 'Action' }).click();
  // Every action has at least 1 step.
  await expect(sheet(page).locator('[data-step]')).toHaveCount(1);
  await sheet(page).getByRole('radiogroup', { name: 'Step 1 effect' }).getByRole('radio', { name: 'Make a player draw N' }).click();
  await sheet(page).getByRole('textbox', { name: 'N (1 to 5)', exact: true }).fill('2');
  await sheet(page).getByRole('button', { name: 'Add step' }).click();
  // Step 2 opens, with Same as step 1 offered; Shield and Give this card aren't (Give only last: it is last here).
  const s2 = sheet(page).getByRole('radiogroup', { name: 'Step 2 effect' });
  await expect(s2.getByRole('radio', { name: 'Shield (cancels your next bust)' })).toHaveCount(0);
  await s2.getByRole('radio', { name: 'Put a player out' }).click();
  await expect(sheet(page).getByRole('radiogroup', { name: 'Step 2 target' }).getByRole('radio', { name: 'Same as step 1' })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('button', { name: 'Add step' }).click();
  await sheet(page).getByRole('radiogroup', { name: 'Step 3 effect' }).getByRole('radio', { name: 'Bonus points' }).click();
  await sheet(page).getByRole('textbox', { name: 'Points (−99 to 99)', exact: true }).fill('10');
  await sheet(page).getByRole('radiogroup', { name: 'Step 3 target' }).getByRole('radio', { name: 'Yourself' }).click();
  // Up to 3 steps.
  await expect(sheet(page).getByRole('button', { name: 'Add step' })).toHaveCount(0);
  await expectLayoutClean(page);
  // Reorder and back: step 3 up, then down again.
  await sheet(page).getByRole('button', { name: 'Move step 3 up' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Step 2: \+10 bonus/ })).toBeVisible();
  // The moved step stays open.
  await sheet(page).getByRole('button', { name: 'Move step 2 down' }).click();
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('[data-type-row="Wild"] [data-kind-tag]')).toHaveText('3 steps');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await page.getByRole('button', { name: 'Edit card Wild' }).first().click();
  await expect(sheet(page).getByRole('button', { name: 'Step 1: Draw 2 · Another player' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Step 2: Put out · Same as step 1' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Step 3: +10 bonus · Yourself' })).toBeVisible();
  // Delete step 2: two steps left.
  await sheet(page).getByRole('button', { name: 'Step 2: Put out · Same as step 1' }).click();
  await sheet(page).getByRole('button', { name: 'Delete step 2' }).click();
  await expect(sheet(page).locator('[data-step]')).toHaveCount(2);
});

test('"Draw 2, then put that player out": Step 2 of 2 in the Resolving slot; one Undo reverses it all', async ({ page }) => {
  const d = comboDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['cb', 'n1', 'n2'] }));
  await tapEmpty(page, 'Ann');
  const slot = area(page, 'Ann').locator('[data-resolving]');
  await expect(slot.locator('[data-resolving-of]')).toHaveText('Step 1 of 2');
  await expect(slot.locator('[data-resolving-step]')).toHaveText('Hold a player');
  await holdOn(target(page, 'Bo', 'Hold to make draw 2'));
  // Tap to take (2027-01-02): Bo taps for each card.
  await expect(slot.locator('[data-resolving-step]')).toHaveText('Tap to draw · 2 left');
  await tapEmpty(page, 'Bo');
  await tapEmpty(page, 'Bo');
  await expect(cards(page, 'Bo')).toHaveText(['1', '2']);
  await expect(slot.locator('[data-resolving-of]')).toHaveText('Step 2 of 2');
  await expect(slot.locator('[data-resolving-title]')).toHaveText('Put out');
  await expect(status(page, 'Bo')).toHaveText('Out');
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Bo')).toHaveCount(0);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
});

test('"+10 bonus to yourself, then put yourself out": the bonus note, and the total keeps it', async ({ page }) => {
  const d = comboDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n4', 'n1', 'n2', 'bo'], actions: (ids) => ids.map((id): RulesAction => ({ type: 'draw', by: id })) }));
  await tapEmpty(page, 'Ann');
  await expect(area(page, 'Ann').locator('[data-points]')).toHaveText('+10 bonus');
  await expect(totals(page, 'Ann')).toHaveText('0 → 14');
  await expect(status(page, 'Ann')).toHaveText('Out');
  await expectLayoutClean(page);
});

test('a ×0.5 card halves the round, rounded once at the end (7 × 0.5 = 3.5 → 4)', async ({ page }) => {
  const d = comboDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n7', 'n1', 'n2', 'hf'], actions: (ids) => ids.map((id): RulesAction => ({ type: 'draw', by: id })) }));
  await expect(totals(page, 'Ann')).toHaveText('0 → 7');
  await tapEmpty(page, 'Ann');
  await expect(totals(page, 'Ann')).toHaveText('0 → 4');
  await expect(area(page, 'Ann').locator('[data-info]')).toContainText('7 ×0.5 = 4');
});

test('picking a player is a hold: a tap does nothing, letting go early cancels, 0.6 s picks', async ({ page }) => {
  const d = comboDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['cb', 'n1', 'n2'] }));
  await tapEmpty(page, 'Ann');
  const bo = target(page, 'Bo', 'Hold to make draw 2');
  await bo.click();
  await expect(bo).toBeVisible();
  await expect(cards(page, 'Bo')).toHaveCount(0);
  // Let go at 0.3 s: the ring showed, then cancelled.
  const b = (await bo.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 20);
  await page.mouse.down();
  await expect(bo.locator('[data-hold-ring]')).toBeVisible();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(bo.locator('[data-hold-ring]')).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(cards(page, 'Bo')).toHaveCount(0);
  // The drawer's own area isn't a target here, and holding it never means stay.
  await expect(target(page, 'Ann', 'Hold to make draw 2')).toHaveCount(0);
  await holdOn(bo);
  await expect(area(page, 'Bo').locator('[data-tap-draw]')).toHaveText('Tap to draw · 2 left');
  await tapEmpty(page, 'Bo');
  await tapEmpty(page, 'Bo');
  await expect(cards(page, 'Bo')).toHaveText(['1', '2']);
});

test('manual actions off: a tap on a hand card draws; a kept action still opens Use', async ({ page }) => {
  const d = comboDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(
    page,
    rulesSession(3, d, {
      order: ['kk', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6'],
      actions: (ids) => [...ids, ids[0]!, ids[1]!, ids[2]!].map((id): RulesAction => ({ type: 'draw', by: id })),
    }),
  );
  // Ann holds Kick (kept) and 3.
  await expect(cards(page, 'Ann')).toHaveText(['Kick', '3']);
  await cards(page, 'Ann').filter({ hasText: '3' }).click();
  await expect(cards(page, 'Ann')).toHaveCount(3);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  // Bo's card: a tap draws (after the 500 ms debounce); then it's Christopher's turn, and so on back to Ann.
  await page.waitForTimeout(520);
  await cards(page, 'Bo').first().click();
  await page.waitForTimeout(520);
  await expect(cards(page, 'Bo')).toHaveCount(3);
  await tapEmpty(page, 'Christopher');
  await cards(page, 'Ann').filter({ hasText: 'Kick' }).click();
  await expect(area(page, 'Ann').getByRole('button', { name: 'Use' })).toBeVisible();
  await expect(cards(page, 'Ann')).toHaveCount(3);
});

test('manual actions on: tapping a card lifts it, as before', async ({ page }) => {
  const d = comboDeck({ allowManual: true });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n3'], actions: (ids) => ids.map((id): RulesAction => ({ type: 'draw', by: id })) }));
  await cards(page, 'Ann').first().click();
  await expect(area(page, 'Ann').getByRole('button', { name: 'Discard' })).toBeVisible();
  await expect(cards(page, 'Ann')).toHaveCount(1);
});
