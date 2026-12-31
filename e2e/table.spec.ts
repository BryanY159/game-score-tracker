import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { SESSION_KEY } from '../src/domain/decks/tableSession';
import { draws, emptyPoint, seatTable, tableSession } from './fixtures/table';

/** FR-21 AC-7 to AC-12, AC-18: table setup, seats, draw and going out. */

const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');

async function tapArea(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
}
async function holdArea(page: Page, name: string, ms: number) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
/** Waits out the 500 ms gate between two draws. */
const gap = (page: Page) => page.waitForTimeout(520);

test('setup: 2–4 players and who goes first; Seats turns each area; Start; the session copy survives a reload; Leave asks first and clears it', async ({ page }) => {
  await openApp(page, '#/decks');
  await page.getByRole('button', { name: 'Table with Standard 52' }).click();
  await expect(page.getByRole('heading', { name: 'Table', exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next: seats' });
  await expect(next).toBeDisabled();
  for (const name of ['Ann', 'Bo', 'Cy']) {
    await page.getByRole('button', { name: 'Guest' }).click();
    await page.getByRole('textbox').fill(name);
    await page.getByRole('button', { name: 'Add guest' }).click();
  }
  await page.getByRole('button', { name: 'Bo goes first' }).click();
  await expect(page.getByRole('button', { name: 'Bo goes first' })).toHaveAttribute('aria-pressed', 'true');
  await next.click();

  // Seats: 3 strips facing left, right, left. Each arrow turns its area a quarter.
  await expect(page.getByRole('heading', { name: 'Seats' })).toBeAttached();
  const rot = (name: string) => area(page, name).locator('[data-rotation]').getAttribute('data-rotation');
  expect([await rot('Ann'), await rot('Bo'), await rot('Cy')]).toEqual(['90', '270', '90']);
  await page.getByRole('button', { name: "Turn Ann's area" }).click();
  expect(await rot('Ann')).toBe('180');
  await page.getByRole('button', { name: "Turn Ann's area" }).click();
  await page.getByRole('button', { name: "Turn Ann's area" }).click();
  await page.getByRole('button', { name: "Turn Ann's area" }).click();
  expect(await rot('Ann')).toBe('90');
  await page.getByRole('button', { name: "Turn Cy's area" }).click();
  expect(await rot('Cy')).toBe('180');
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: /^Turn / })).toHaveCount(0);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(status(page, 'Ann')).toHaveText('Waiting');

  await tapArea(page, 'Bo');
  await expect(cards(page, 'Bo')).toHaveCount(1);
  const drawn = await cards(page, 'Bo').first().textContent();
  // AC-18: an iOS reload brings back the same table, rotations included.
  await page.reload();
  await expect(cards(page, 'Bo')).toHaveText([drawn!]);
  expect(await rot('Cy')).toBe('180');
  await expect(status(page, 'Cy')).toHaveText('Your turn');

  await page.getByRole('button', { name: 'Leave the table' }).click();
  await expect(page.getByText('Nothing is saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(cards(page, 'Bo')).toHaveCount(1);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  expect(await page.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY)).toBeNull();
});

test('only the active area draws; the turn passes clockwise; a second tap within 500 ms is ignored', async ({ page }) => {
  await openApp(page, '#/decks');
  await seatTable(page, tableSession(4));
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Waiting areas don't respond.
  await tapArea(page, 'Bo');
  await gap(page);
  await expect(cards(page, 'Bo')).toHaveCount(0);
  // A double tap: one draw, and the turn moves once.
  const p = await emptyPoint(area(page, 'Ann'));
  await page.mouse.click(p.x, p.y);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  const q = await emptyPoint(area(page, 'Bo'));
  await page.mouse.click(q.x, q.y);
  await expect(cards(page, 'Ann')).toHaveCount(1);
  await expect(cards(page, 'Bo')).toHaveCount(0);
  await gap(page);
  for (const name of ['Bo', 'Christopher', 'Dee', 'Ann']) {
    await expect(status(page, name)).toHaveText('Your turn');
    await tapArea(page, name);
    await gap(page);
  }
  expect([await cards(page, 'Ann').count(), await cards(page, 'Bo').count(), await cards(page, 'Christopher').count(), await cards(page, 'Dee').count()]).toEqual([2, 1, 1, 1]);
  // The newest card is highlighted, and only there.
  await expect(area(page, 'Ann').locator('.deck-newest')).toHaveCount(1);
  await expect(page.locator('.deck-newest')).toHaveCount(1);
  // Undo the draw, on the area of the player who drew.
  await area(page, 'Ann').getByRole('button', { name: 'Undo draw' }).click();
  await expect(cards(page, 'Ann')).toHaveCount(1);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
});

test('hold 0.6 s to go out (ring under the finger); letting go early cancels; holding a card does nothing; out players are skipped', async ({ page }) => {
  await openApp(page, '#/decks');
  await seatTable(page, tableSession(3, { actions: draws(1) }));
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  // Let go at 0.35 s, with the ring showing: no draw, not out.
  const p = await emptyPoint(area(page, 'Ann'));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await expect(area(page, 'Ann').locator('[data-hold-ring]')).toBeVisible();
  await page.waitForTimeout(250);
  await page.mouse.up();
  await expect(area(page, 'Ann').locator('[data-hold-ring]')).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await expect(cards(page, 'Ann')).toHaveCount(1);
  // Holding a card: nothing, no ring.
  const card = await cards(page, 'Ann').first().boundingBox();
  await page.mouse.move(card!.x + card!.width / 2, card!.y + card!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await expect(page.locator('[data-hold-ring]')).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await expect(cards(page, 'Ann')).toHaveCount(1);
  // A full hold: out, hand kept, turn passes.
  await holdArea(page, 'Ann', 750);
  await expect(status(page, 'Ann')).toHaveText('Out');
  await expect(cards(page, 'Ann')).toHaveCount(1);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(area(page, 'Ann').getByRole('button', { name: 'Undo out' })).toBeVisible();
  // Bo then Christopher draw; Ann is skipped, so it's Bo again.
  await tapArea(page, 'Bo');
  await gap(page);
  await tapArea(page, 'Christopher');
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await expect(status(page, 'Ann')).toHaveText('Out');
  // An out player's area doesn't respond.
  await gap(page);
  await holdArea(page, 'Ann', 750);
  await tapArea(page, 'Ann');
  await expect(cards(page, 'Ann')).toHaveCount(1);
  await expect(status(page, 'Bo')).toHaveText('Your turn');
});

test('layouts: 2, 3 and 4 players; iPad landscape faces the top and bottom edges', async ({ page }) => {
  await openApp(page, '#/decks');
  for (const [width, height, landscape] of [[375, 667, false], [1180, 820, true]] as const) {
    await page.setViewportSize({ width, height });
    for (const n of [2, 3, 4]) {
      await seatTable(page, tableSession(n, { landscape, actions: draws(2) }));
      const rots = await page.locator('[data-rotation]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rotation')));
      expect(rots).toHaveLength(n);
      for (const r of rots) expect(landscape ? ['0', '180'] : ['90', '270']).toContain(r);
      await expectLayoutClean(page);
    }
  }
});
