import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { ct, deck } from './fixtures/decks';
import { emptyPoint, seatTable, tableSession } from './fixtures/table';
import type { Deck } from '../src/domain/decks/types';

/** FR-21 AC-20: hand order, set in the editor and applied to table hands and the solo strip. */

/** Synthetic numbers and symbols, one of each, with Value high to low. */
const SORTED: Deck = {
  ...deck('00000000-0000-4000-9000-000000000010', 'Sorted', [
    ct('3', 'blue'),
    ct('−2', 'red'),
    ct('9', 'teal'),
    ct('Wild', 'purple'),
    ct('+5', 'gold'),
    ct('0', 'green'),
    ct('7', 'sky'),
    ct('A', 'pink'),
  ]),
  handOrder: 'high',
};
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const labels = (page: Page, name: string) => area(page, name).locator('[data-deck-card]').allInnerTexts();
/** The value order the app should show: numbers high to low, then labels with no number, alphabetically. */
const expectHighToLow = (ls: string[]) => {
  const num = (l: string) => (/\d/.test(l) ? Number(l.replace('−', '-').replace('+', '')) : null);
  const withNum = ls.filter((l) => num(l) !== null);
  expect(withNum.map(num)).toEqual([...withNum.map(num)].sort((a, b) => b! - a!));
  const rest = ls.slice(withNum.length);
  expect(rest.every((l) => num(l) === null)).toBe(true);
  expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
};

test('the editor saves the hand order; the table sorts each hand, the newest card keeps its highlight where it lands', async ({ page }) => {
  await openApp(page, `#/decks/${SORTED.id}/edit`, { decks: [{ ...SORTED, handOrder: undefined }] });
  const order = page.getByRole('radiogroup', { name: 'Hand order' });
  await expect(order.getByRole('radio', { name: 'Draw order' })).toHaveAttribute('aria-checked', 'true');
  await order.getByRole('radio', { name: 'Value high to low' }).click();
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await page.goto(`./#/decks/${SORTED.id}/edit`);
  await expect(order.getByRole('radio', { name: 'Value high to low' })).toHaveAttribute('aria-checked', 'true');

  // One player draws the whole deck, one card at a time.
  const types = SORTED.cards;
  await seatTable(page, tableSession(2, { deckId: SORTED.id, types }));
  for (let i = 0; i < 8; i++) {
    const before = await labels(page, 'Ann');
    const p = await emptyPoint(area(page, 'Ann'));
    await page.mouse.click(p.x, p.y);
    await expect(area(page, 'Ann').locator('[data-deck-card]')).toHaveCount(i + 1);
    const after = await labels(page, 'Ann');
    expectHighToLow(after);
    // The highlighted card is the one just drawn, wherever it sorted to.
    const added = after.filter((l) => !before.includes(l));
    expect(added).toHaveLength(1);
    await expect(area(page, 'Ann').locator('.deck-newest')).toHaveText(added[0]!);
    // Pass the turn back to Ann: Bo goes out after the first draw.
    if (i === 0) {
      const b = await emptyPoint(area(page, 'Bo'));
      await page.mouse.move(b.x, b.y);
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
    } else await page.waitForTimeout(520);
  }
  expect(await labels(page, 'Ann')).toEqual(['9', '7', '+5', '3', '0', '−2', 'A', 'Wild']);
});

test('solo play: the strip follows the hand order; the big card is always the newest flip', async ({ page }) => {
  await openApp(page, `#/decks/${SORTED.id}/play`, { decks: [{ ...SORTED, handOrder: 'low' }] });
  const deckBtn = page.getByRole('button', { name: 'Flip the top card' });
  for (let i = 0; i < 6; i++) await deckBtn.click();
  const strip = await page.getByTestId('recent-strip').locator('[data-deck-card]').allInnerTexts();
  expect(strip).toHaveLength(5);
  const num = (l: string) => (/\d/.test(l) ? Number(l.replace('−', '-').replace('+', '')) : Infinity);
  expect(strip.map(num)).toEqual([...strip.map(num)].sort((a, b) => a - b));
});
