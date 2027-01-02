import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { SESSION_KEY } from '../src/domain/decks/tableSession';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { layoutsFor, LAYOUT_LABEL, tableLayout } from '../src/domain/decks/seating';
import { emptyPoint, seatTable } from './fixtures/table';
import { effectsDeck, rulesDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31: Steal, All or nothing, Discard all, action cards that also count as numbers (FR-22),
 * and the Seats step's layouts (FR-21 AC-8). A synthetic deck, stacked so each test is exact.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const totals = (page: Page, name: string) => area(page, name).locator('[data-totals]');
const result = (page: Page, name: string) => area(page, name).locator('[data-round-result]');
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
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

test('Steal: pick a player, then one of their cards; a stolen duplicate busts; Shields can be off-limits', async ({ page }) => {
  const d = effectsDeck({ stealShields: false });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 2, Bo Shield, Christopher 4, Ann 6, Bo 4; then Christopher draws Grab (Steal).
  await seatTable(page, rulesSession(3, d, { order: ['n2', 'sh', 'n4', 'n6', 'n4', 'st'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1]) }));
  await tap(page, 'Christopher');
  await expect(target(page, 'Bo', 'Hold to steal')).toBeVisible();
  await expect(target(page, 'Christopher', 'Hold to steal')).toHaveCount(0); // never yourself
  await holdOn(target(page, 'Bo', 'Hold to steal'));
  // The Shield can't be taken, so the 4 is Bo's only card to steal: picked automatically (M39).
  await expect(area(page, 'Christopher').locator('[data-resolving-step]')).toHaveText("Bo's 4");
  await expectLayoutClean(page);
  // Christopher already has a 4: the stolen 4 busts him at once.
  await expect(status(page, 'Christopher')).toHaveText('Bust');
  await expect(cards(page, 'Bo')).toHaveText(['Shld']);
  // Undo takes the whole steal back.
  await area(page, 'Christopher').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Bo')).toHaveText(['Shld', '4']);
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
});

test('All or nothing: no staying, a badge, and a win only through the unique numbers bonus', async ({ page }) => {
  const d = effectsDeck({ bonus: { n: 3, x: 15 } });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann draws All or nothing (always the drawer: no player to pick); then 1, 2 and 3 between Bo's 6, Shield and 5.
  await seatTable(page, rulesSession(2, d, { order: ['an', 'n6', 'n1', 'sh', 'n2', 'n5', 'n3'] }));
  await tap(page, 'Ann');
  await expect(target(page, 'Ann', 'Hold for all or nothing')).toHaveCount(0);
  await expect(area(page, 'Ann').locator('[data-aon]')).toHaveText('All or nothing');
  await tap(page, 'Bo');
  await tap(page, 'Ann');
  // Holding does nothing for her.
  await tap(page, 'Bo');
  await hold(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await expectLayoutClean(page);
  await tap(page, 'Ann');
  await tap(page, 'Bo');
  await tap(page, 'Ann');
  await expect(page.getByText('Unique numbers bonus').first()).toBeVisible();
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(result(page, 'Ann')).toContainText('+21'); // 1 + 2 + 3 + 15
  await expect(result(page, 'Ann')).toContainText('All or nothing');
  await expect(result(page, 'Bo')).toContainText('+11');
});

test("All or nothing: another player's bonus scores 0, whatever the hand", async ({ page }) => {
  const d = effectsDeck({ bonus: { n: 3, x: 15 } });
  await openApp(page, '#/decks', { decks: [d] });
  // Bo draws All or nothing, then a 7; Ann reaches the bonus with 1, 2, 3.
  await seatTable(page, rulesSession(2, d, { order: ['n1', 'an', 'n2', 'n7', 'n3'], actions: (ids) => draws(ids, [0]) }));
  await tap(page, 'Bo');
  await expect(area(page, 'Bo').locator('[data-aon]')).toBeVisible();
  for (const p of ['Ann', 'Bo', 'Ann']) await tap(page, p);
  await expect(totals(page, 'Bo')).toHaveText('0 → 7');
  await page.getByRole('button', { name: 'End round' }).first().click();
  await expect(result(page, 'Bo')).toContainText('+0');
  await expect(result(page, 'Bo')).toContainText('All or nothing');
  await expect(result(page, 'Ann')).toContainText('+21');
  await expectLayoutClean(page);
});

test('Discard all with a Number value stays as the only card; a number-badged action makes a duplicate bust', async ({ page }) => {
  const d = effectsDeck();
  await openApp(page, '#/decks', { decks: [d] });
  // Ann holds 2 and 3, then draws Wipe (Discard all, Everything, counts as 6) and picks herself.
  await seatTable(page, rulesSession(2, d, { order: ['n2', 'n5', 'n3', 'n1', 'da', 's5'], actions: (ids) => draws(ids, [0, 1, 0, 1]) }));
  await tap(page, 'Ann');
  await holdOn(target(page, 'Ann', 'Hold to discard all'));
  await expect(cards(page, 'Ann')).toHaveText(['Wipe6']);
  await expect(cards(page, 'Ann').locator('[data-badge]')).toHaveText('6');
  await expect(totals(page, 'Ann')).toHaveText('0 → 6');
  await expectLayoutClean(page);
  // Bo holds a 5 and draws Hop (Skip, counts as 5): after the skip it stays as a 5, a duplicate.
  await tap(page, 'Bo');
  // Ann is the only other player: the skip goes to her automatically (M39).
  await expect(area(page, 'Bo').locator('[data-resolving-step]')).toHaveText('To Ann');
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await expect(area(page, 'Bo').locator('[data-bust]')).toHaveText('Bust · duplicate 5');
});

for (const n of [2, 3, 4])
  for (const id of layoutsFor(n))
    test(`layout ${n} players, ${LAYOUT_LABEL[id]}: pick it in Seats, play a turn, end a round`, async ({ page }) => {
      const d = rulesDeck();
      await openApp(page, '#/decks', { decks: [d] });
      const other = layoutsFor(n).find((x) => x !== id)!;
      await seatTable(page, rulesSession(n, d, { phase: 'seats', layout: other, order: ['n1', 'n2', 'n3', 'n4'] }));
      const picker = page.getByRole('radiogroup', { name: 'Layout' });
      await expect(picker.getByRole('radio')).toHaveCount(2);
      await picker.getByRole('radio', { name: LAYOUT_LABEL[id] }).click();
      await expect(picker.getByRole('radio', { name: LAYOUT_LABEL[id] })).toHaveAttribute('aria-checked', 'true');
      // Default rotations: each area faces its own edge.
      const l = tableLayout(n, false, id);
      for (const s of l.slots) await expect(area(page, ['Ann', 'Bo', 'Christopher', 'Dee'][s.seat]!).locator('[data-rotation]')).toHaveAttribute('data-rotation', String(s.facing));
      await expectLayoutClean(page);
      // Remembered as the next default.
      expect(await page.evaluate(() => localStorage.getItem('game-night:table-layouts'))).toContain(`"${n}":"${id}"`);
      await page.getByRole('button', { name: 'Start' }).click();
      await tap(page, 'Ann');
      await expect(cards(page, 'Ann')).toHaveText(['1']);
      const names = ['Ann', 'Bo', 'Christopher', 'Dee'].slice(0, n);
      for (const p of names.slice(1)) await tap(page, p);
      for (const p of names) await hold(page, p);
      await page.getByRole('button', { name: 'End round' }).first().click();
      await expect(result(page, 'Ann')).toContainText('+1');
      await expectLayoutClean(page);
      // The session copy keeps the layout.
      expect(await page.evaluate((k) => (JSON.parse(sessionStorage.getItem(k)!) as { layout: string }).layout, SESSION_KEY)).toBe(id);
    });
