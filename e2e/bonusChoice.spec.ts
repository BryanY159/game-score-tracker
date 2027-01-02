import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { holdOn } from './helpers/hold';
import { expectLayoutClean } from './helpers/noWrap';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { seatTable, tableSession } from './fixtures/table';
import { effectsDeck, m31Deck, rulesSession } from './fixtures/rulesTable';
import type { TableAction } from '../src/domain/decks/table';

/**
 * 2026-12-31 (M31): the unique numbers bonus as a choice, the end-of-round box shown once facing
 * the next starter, a stolen kept action, and negatives on a bust (FR-21 AC-16; FR-22 AC-3 to AC-8).
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) =>
  area(page, name)
    .getByRole('group', { name: `${name}'s hand` })
    .locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const totals = (page: Page, name: string) => area(page, name).locator('[data-totals]');
const target = (page: Page, name: string, text: string) => page.getByRole('button', { name: `${name}: ${text}` });
const rotationOf = (page: Page, name: string) => area(page, name).locator('[data-rotation]').getAttribute('data-rotation');
const box = (page: Page) => page.locator('[data-end-box]');
async function tapEmpty(page: Page, name: string) {
  const b = (await area(page, name)
    .getByRole('group', { name: `${name}'s hand` })
    .boundingBox())!;
  await page.mouse.click(b.x + b.width - 12, b.y + b.height - 12);
  await page.waitForTimeout(520);
}
const draws = (ids: string[], seq: number[]) => seq.map((i): RulesAction => ({ type: 'draw', by: ids[i]! }));

test('a round won with Give −10 to a busted player: their round goes below 0', async ({ page }) => {
  const d = m31Deck({ bonus: { n: 3, x: 10 }, bonusTo: 'choice' });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 1, Bo 2, Christopher 4, Ann 5, Bo 2 (bust), Christopher 6; then Ann draws 3: three different numbers.
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n4', 'n5', 'n2', 'n6', 'n3'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1, 2]) }));
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await tapEmpty(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Bonus');
  await expect(area(page, 'Ann').getByRole('button', { name: 'Take +10' })).toBeVisible();
  await expectLayoutClean(page);
  await area(page, 'Ann').getByRole('button', { name: 'Give −10' }).click();
  await expect(target(page, 'Ann', 'Hold to give −10')).toHaveCount(0);
  await holdOn(target(page, 'Bo', 'Hold to give −10'));
  await expect(box(page)).toContainText('Unique numbers bonus');
  await box(page).getByRole('button', { name: 'End round' }).click();
  await expect(area(page, 'Bo').locator('[data-minus]')).toHaveText('−10 from Ann');
  await expect(area(page, 'Bo').locator('[data-round-result]')).toContainText('−10');
  await expect(area(page, 'Bo').locator('[data-round-result]')).toContainText('Total −10');
  await expect(area(page, 'Ann').locator('[data-round-result]')).toContainText('+9');
});

test('the end-of-round box shows once, facing the next starter, and turns with the Starts chip', async ({ page }) => {
  const d = m31Deck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(4, d, { layout: 'around', order: ['n1', 'n2', 'n3', 'n4'], actions: (ids) => ids.map((id): RulesAction => ({ type: 'stay', by: id })) }));
  await expect(box(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'End round' })).toHaveCount(1);
  // Dee stayed last: Ann starts, and the box faces her.
  const facing = () => box(page).locator('xpath=..').getAttribute('data-facing');
  await expect(box(page).locator('[data-starts]')).toHaveAttribute('data-starts', 'Ann');
  expect(await facing()).toBe(await rotationOf(page, 'Ann'));
  await box(page).locator('[data-starts]').click();
  await expect(box(page).locator('[data-starts]')).toHaveAttribute('data-starts', 'Bo');
  expect(await facing()).toBe(await rotationOf(page, 'Bo'));
  expect(await rotationOf(page, 'Bo')).not.toBe(await rotationOf(page, 'Ann'));
  await expectLayoutClean(page);
});

test('rules off: the End round box and Undo end round show once, facing the next starter', async ({ page }) => {
  await openApp(page, '#/decks');
  await seatTable(page, tableSession(3, { actions: (ids) => [0, 1, 2].map((i): TableAction => ({ type: 'goOut', by: ids[i]! })) }));
  await expect(box(page)).toHaveCount(1);
  const facing = () => box(page).locator('xpath=..').getAttribute('data-facing');
  expect(await facing()).toBe(await rotationOf(page, 'Ann'));
  await box(page).getByRole('button', { name: 'End round' }).click();
  await expect(page.getByRole('button', { name: 'Undo end round' })).toHaveCount(1);
  expect(await facing()).toBe(await rotationOf(page, 'Ann'));
});

test('stealing an unused kept action, then using it', async ({ page }) => {
  const d = m31Deck();
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(3, d, { order: ['n1', 'kk', 'n2', 'gr', 'n3', 'n4'], actions: (ids) => draws(ids, [0, 1, 2]) }));
  await expect(cards(page, 'Bo')).toHaveText(['Kick']);
  await tapEmpty(page, 'Ann');
  await holdOn(target(page, 'Bo', 'Hold to steal'));
  await cards(page, 'Bo').filter({ hasText: 'Kick' }).click();
  await expect(cards(page, 'Ann')).toHaveText(['1', 'Kick']);
  await tapEmpty(page, 'Bo');
  await tapEmpty(page, 'Christopher');
  await cards(page, 'Ann').filter({ hasText: 'Kick' }).click();
  await area(page, 'Ann').getByRole('button', { name: 'Use' }).click();
  await holdOn(target(page, 'Christopher', 'Hold to put out'));
  await expect(status(page, 'Christopher')).toHaveText('Out');
});

test('negative modifiers count on a bust: a bust holding −5 scores −5', async ({ page }) => {
  const d = m31Deck({ negOnBust: true });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 4, Bo 1, Christopher 2, Ann −5, Bo 3, Christopher 5, Ann 4 again: bust.
  await seatTable(page, rulesSession(3, d, { order: ['n4', 'n1', 'n2', 'm5', 'n3', 'n5', 'n4'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1, 2, 0]) }));
  await expect(status(page, 'Ann')).toHaveText('Bust');
  await expect(area(page, 'Ann').locator('[data-bust]')).toHaveText('Bust · duplicate 4 · −5');
  await expect(totals(page, 'Ann')).toHaveText('0 → −5');
});

test('a −3 modifier given to a busted player lowers their score', async ({ page }) => {
  const d = m31Deck({ negOnBust: true });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann 4, Bo 1, Christopher 2, Ann 5, Bo 1 again (bust), Christopher 6; then Ann draws −3 (Goes to: another player).
  await seatTable(page, rulesSession(3, d, { order: ['n4', 'n1', 'n2', 'n5', 'n1', 'n6', 'g3'], actions: (ids) => draws(ids, [0, 1, 2, 0, 1, 2]) }));
  await expect(status(page, 'Bo')).toHaveText('Bust');
  await expect(totals(page, 'Bo')).toHaveText('0 → 0');
  await tapEmpty(page, 'Ann');
  await holdOn(target(page, 'Bo', 'Hold to give −3'));
  await expect(cards(page, 'Bo')).toHaveText(['1', '1', '−3']);
  await expect(area(page, 'Bo').locator('[data-bust]')).toHaveText('Bust · duplicate 1 · −3');
  await expect(totals(page, 'Bo')).toHaveText('0 → −3');
});

// 2027-01-02 bug: All or nothing scored 0 when the unique bonus was given away.
test('All or nothing won by giving −10: Ann scores her cards, Bo gets −10', async ({ page }) => {
  const d = effectsDeck({ bonus: { n: 3, x: 10 }, bonusTo: 'choice' });
  await openApp(page, '#/decks', { decks: [d] });
  // Ann: All or nothing, then 1 and 2; Bo: 6 and 5, then stays. Ann draws 3: three different numbers.
  await seatTable(
    page,
    rulesSession(2, d, {
      order: ['an', 'n6', 'n1', 'n5', 'n2', 'n3'],
      actions: (ids) => [...draws(ids, [0, 1, 0, 1, 0]), { type: 'stay', by: ids[1]! }],
    }),
  );
  await expect(area(page, 'Ann').locator('[data-aon]')).toBeVisible();
  await tapEmpty(page, 'Ann');
  await expect(status(page, 'Ann')).toHaveText('Bonus');
  await area(page, 'Ann').getByRole('button', { name: 'Give −10' }).click();
  await holdOn(target(page, 'Bo', 'Hold to give −10'));
  await box(page).getByRole('button', { name: 'End round' }).click();
  const ann = area(page, 'Ann').locator('[data-round-result]');
  const bo = area(page, 'Bo').locator('[data-round-result]');
  await expect(ann.locator('[data-result-title]')).toHaveText('All or nothing · won');
  await expect(ann.locator('[data-gave]')).toHaveText('Gave −10 to Bo');
  await expect(ann).toContainText('+6');
  await expect(ann).toContainText('Total 6');
  await expect(bo.locator('[data-minus]')).toHaveText('−10 from Ann');
  await expect(bo).toContainText('+1');
  await expect(bo).toContainText('Total 1');
  await expectLayoutClean(page);
});
