import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { emptyPoint, seatTable, tableSession } from './fixtures/table';
import { outDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31: the next round starts after the last player out (FR-21 AC-10), the Starts chip
 * (AC-16), and Draw N dealing all N (FR-22 AC-7). Synthetic decks only.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).getByRole('group').locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const chip = (page: Page) => page.locator('[data-starts]').first();
async function point(page: Page, name: string) {
  return emptyPoint(area(page, name));
}
async function hold(page: Page, name: string) {
  const p = await point(page, name);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}
async function tap(page: Page, name: string) {
  const p = await point(page, name);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(520);
}

test('two rounds: the next starter follows the last player out, not a back-and-forth rotation', async ({ page }) => {
  await openApp(page, '#/decks');
  await seatTable(page, tableSession(2));
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Round 1: Ann goes out, then Bo: Bo was last, so Ann starts round 2 (the old rotation gave Bo).
  await hold(page, 'Ann');
  await hold(page, 'Bo');
  await expect(chip(page)).toHaveAttribute('data-starts', 'Ann');
  await expect(chip(page)).toContainText('Starts:');
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Round 2: Ann draws, Bo goes out, then Ann: Ann was last, so Bo starts round 3.
  await tap(page, 'Ann');
  await hold(page, 'Bo');
  await hold(page, 'Ann');
  await expect(chip(page)).toHaveAttribute('data-starts', 'Bo');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(status(page, 'Bo')).toHaveText('Your turn');
});

test('the Starts chip picks someone else for the next round; Undo end round brings the pick back', async ({ page }) => {
  const d = outDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n3'], actions: (ids) => ids.map((id): RulesAction => ({ type: 'stay', by: id })) }));
  // Christopher stayed last: Ann would start. Tap the chip twice: Christopher.
  await expect(chip(page)).toHaveAttribute('data-starts', 'Ann');
  await chip(page).click();
  await expect(chip(page)).toHaveAttribute('data-starts', 'Bo');
  await chip(page).click();
  await expect(chip(page)).toHaveAttribute('data-starts', 'Christopher');
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'End round' }).first().click();
  await page.getByRole('button', { name: 'Undo end round' }).first().click();
  await expect(chip(page)).toHaveAttribute('data-starts', 'Christopher');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await area(page, 'Ann').getByRole('button', { name: 'Next round' }).click();
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
});

test('a Draw 3 is taken by three taps on the drawing player’s own area; the turn passes once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const d = outDeck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['d3', 'n1', 'n2', 'n3', 'n4'] }));
  await tap(page, 'Ann');
  await holdOn(page.getByRole('button', { name: 'Bo: Hold to make draw 3' }));
  // Tap to take (2027-01-02): nothing is dealt until Bo taps; the Resolving slot shows the action.
  const pill = area(page, 'Bo').locator('[data-tap-draw]');
  await expect(pill).toHaveText('Tap to draw · 3 left');
  await expect(area(page, 'Ann').locator('[data-resolving-step]')).toHaveText('Tap to draw · 3 left');
  await expect(cards(page, 'Bo')).toHaveCount(0);
  // Other areas don't respond.
  await tap(page, 'Ann');
  await tap(page, 'Christopher');
  await expect(cards(page, 'Bo')).toHaveCount(0);
  await expect(cards(page, 'Ann')).toHaveCount(0);
  await tap(page, 'Bo');
  await expect(cards(page, 'Bo')).toHaveText(['1']);
  await expect(pill).toHaveText('Tap to draw · 2 left');
  await tap(page, 'Bo');
  await expect(pill).toHaveText('Tap to draw · 1 left');
  await tap(page, 'Bo');
  await expect(pill).toHaveCount(0);
  await expect(cards(page, 'Bo')).toHaveText(['1', '2', '3']);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(cards(page, 'Ann')).toHaveCount(0);
});
