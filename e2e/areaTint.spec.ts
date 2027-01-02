import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { holdOn } from './helpers/hold';
import { expectLayoutClean } from './helpers/noWrap';
import { tintContrast } from './helpers/contrast';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import type { TableAction } from '../src/domain/decks/table';
import { emptyPoint, seatTable, tableSession } from './fixtures/table';
import { outDeck, rulesDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2027-01-02 (M33): areas of players who are out are tinted blue, busted ones red with faded cards
 * (FR-21 AC-9, FR-22 AC-8; §6 area tokens). Synthetic decks only.
 */
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const inner = (page: Page, name: string) => area(page, name).locator('[data-rotation]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const draws = (ids: string[], seats: number[]): RulesAction[] => seats.map((i) => ({ type: 'draw', by: ids[i]! }));

const HEX = {
  light: { outBg: '#D5E3F7', outBorder: '#8DAEE0', outNote: '#2B4470', bustBg: '#F8D8DB', bustBorder: '#E0949B', bustNote: '#9B1C1C' },
  dark: { outBg: '#1B3354', outBorder: '#34578C', outNote: '#B9CAE6', bustBg: '#4A1C21', bustBorder: '#7A2D34', bustNote: '#FCA5A5' },
};
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};
const bg = (page: Page, name: string) => inner(page, name).evaluate((el) => getComputedStyle(el).backgroundColor);
const border = (page: Page, name: string) =>
  area(page, name)
    .locator('[data-tone-border]')
    .evaluate((el) => getComputedStyle(el).boxShadow);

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

for (const scheme of ['light', 'dark'] as const)
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });
    const c = HEX[scheme];

    test('staying turns the area blue; a bust turns it red with faded cards; Undo reverts the tint', async ({ page }) => {
      const d = rulesDeck();
      await openApp(page, '#/decks', { decks: [d] });
      // Ann 1, Bo 2, Christopher 3; Ann stays, then Bo draws another 2 (a duplicate: bust).
      await seatTable(page, rulesSession(3, d, { order: ['n1', 'n2', 'n3', 'n2'], actions: (ids) => draws(ids, [0, 1, 2]) }));
      const waiting = await bg(page, 'Bo');
      await hold(page, 'Ann');
      await expect(status(page, 'Ann')).toHaveText('Out');
      await expect(inner(page, 'Ann')).toHaveAttribute('data-tone', 'out');
      await expect.poll(() => bg(page, 'Ann')).toBe(rgb(c.outBg));
      expect(await border(page, 'Ann')).toContain(rgb(c.outBorder));
      await expect(status(page, 'Ann')).toHaveCSS('background-color', 'rgb(58, 90, 140)');
      await expect(status(page, 'Ann')).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(area(page, 'Ann').locator('[data-totals]')).toHaveCSS('color', rgb(c.outNote));

      await tap(page, 'Bo');
      await expect(status(page, 'Bo')).toHaveText('Bust');
      await expect(inner(page, 'Bo')).toHaveAttribute('data-tone', 'bust');
      await expect.poll(() => bg(page, 'Bo')).toBe(rgb(c.bustBg));
      expect(await border(page, 'Bo')).toContain(rgb(c.bustBorder));
      await expect(status(page, 'Bo')).toHaveCSS('background-color', 'rgb(185, 28, 28)');
      await expect(area(page, 'Bo').locator('[data-bust]')).toHaveCSS('color', rgb(c.bustNote));
      await expect(area(page, 'Bo').locator('[data-hand-cards]')).toHaveCSS('opacity', '0.55');
      await expect(area(page, 'Ann').locator('[data-hand-cards]')).toHaveCSS('opacity', '1');
      await expectLayoutClean(page);
      expect(await tintContrast(page)).toEqual([]);

      await area(page, 'Bo').getByRole('button', { name: 'Undo draw' }).click();
      await expect(status(page, 'Bo')).toHaveText('Your turn');
      await expect(inner(page, 'Bo')).not.toHaveAttribute('data-tone', /./);
      await expect.poll(() => bg(page, 'Bo')).not.toBe(rgb(c.bustBg));
      expect(await border(page, 'Bo')).toBe('none');
      await expect(area(page, 'Bo').locator('[data-hand-cards]')).toHaveCSS('opacity', '1');
      // Ann stays out, Christopher (waiting) is unchanged.
      await expect(inner(page, 'Ann')).toHaveAttribute('data-tone', 'out');
      expect(await bg(page, 'Christopher')).toBe(waiting);
    });

    test('the next round clears both tints', async ({ page }) => {
      const d = rulesDeck();
      await openApp(page, '#/decks', { decks: [d] });
      // Ann 1, Bo 2, Christopher 3, Ann 4, Bo 2 (bust); Christopher and Ann stay.
      await seatTable(
        page,
        rulesSession(3, d, {
          order: ['n1', 'n2', 'n3', 'n4', 'n2'],
          actions: (ids) => [...draws(ids, [0, 1, 2, 0, 1]), { type: 'stay', by: ids[2]! }, { type: 'stay', by: ids[0]! }],
        }),
      );
      await expect(inner(page, 'Ann')).toHaveAttribute('data-tone', 'out');
      await expect(inner(page, 'Bo')).toHaveAttribute('data-tone', 'bust');
      await expect(inner(page, 'Christopher')).toHaveAttribute('data-tone', 'out');
      await page.locator('[data-end-box]').getByRole('button', { name: 'End round' }).click();
      // The results still show on the tint, until the next round starts.
      await expect(inner(page, 'Bo')).toHaveAttribute('data-tone', 'bust');
      await page.getByRole('button', { name: 'Next round' }).first().click();
      for (const name of ['Ann', 'Bo', 'Christopher']) {
        await expect(inner(page, name)).not.toHaveAttribute('data-tone', /./);
        expect(await border(page, name)).toBe('none');
      }
    });

    test('rules off: going out tints the area blue', async ({ page }) => {
      await openApp(page, '#/decks');
      await seatTable(page, tableSession(3, { actions: (ids) => [{ type: 'goOut', by: ids[0]! } satisfies TableAction] }));
      await expect(status(page, 'Ann')).toHaveText('Out');
      await expect.poll(() => bg(page, 'Ann')).toBe(rgb(c.outBg));
      expect(await border(page, 'Ann')).toContain(rgb(c.outBorder));
      await expect(inner(page, 'Bo')).not.toHaveAttribute('data-tone', /./);
    });
  });

test('a targeting ring and its label draw over an out player’s tint', async ({ page }) => {
  const d = outDeck({ outTargets: 'all' });
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, rulesSession(2, d, { order: ['n5', 'n5', 'n2', 'n7', 'n3', 'sw'], actions: (ids) => [...draws(ids, [0, 1, 0, 1, 0]), { type: 'stay', by: ids[1]! }] }));
  await expect(inner(page, 'Bo')).toHaveAttribute('data-tone', 'out');
  await tap(page, 'Ann');
  const t = page.getByRole('button', { name: 'Bo: Hold to swap' });
  await expect(t).toBeVisible();
  // The hold target (ring and label) is the topmost thing at the area's center and along its edge.
  const top = await area(page, 'Bo').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [
      [r.left + r.width / 2, r.top + r.height / 2],
      // Just inside the tint border (away from the table's center controls).
      [r.left + 1, r.top + r.height * 0.2],
      [r.right - 1, r.top + r.height * 0.8],
    ].map(([x, y]) => {
      const hit = document.elementFromPoint(x!, y!);
      return hit?.closest('[data-hold-target]') ? true : `${hit?.tagName}.${hit?.className}`;
    });
  });
  expect(top).toEqual([true, true, true]);
  await holdOn(t);
  await expect(inner(page, 'Bo')).toHaveAttribute('data-tone', 'out');
});
