import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { player } from './fixtures/players';
import { seatTable } from './fixtures/table';
import { rulesDeck, rulesSession } from './fixtures/rulesTable';
import type { RulesAction } from '../src/domain/decks/rules/engine';

/**
 * FR-12 AC-3 (2027-01-02): Results for a table game. Play again starts the table again at once with
 * the same players, layout and rotations, the next player first; Change setup opens the table's
 * setup with the players kept; Done goes Home. Synthetic players and decks only.
 */
const PROFILES = [player('Ann', '🦊', 'blue', { id: 'p-ann' }), player('Bo', '🐢', 'red', { id: 'p-bo' }), player('Christopher', '🦉', 'green', { id: 'p-cy' })];
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const rotation = (page: Page, name: string) => area(page, name).locator('[data-rotation]').getAttribute('data-rotation');
const NAMES = ['Ann', 'Bo', 'Christopher'];

/** One round to a target of 5: Ann 6, Bo 2, Christopher 3, everyone stays. Ann wins. */
const round = (ids: string[]): RulesAction[] => [...ids.map((by): RulesAction => ({ type: 'draw', by })), ...ids.map((by): RulesAction => ({ type: 'stay', by }))];

async function finish(page: Page) {
  const d = rulesDeck({ end: { kind: 'target', n: 5 } });
  await openApp(page, '#/decks', { decks: [d], players: PROFILES });
  const s = rulesSession(3, d, { layout: 'around', order: ['n6', 'n2', 'n3'], actions: round });
  // Bo turned his area to face the bottom edge.
  s.rotations['p-bo'] = 0;
  await seatTable(page, s);
  const before = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await rotation(page, n)] as const)));
  expect(before.Bo).toBe('0');
  await page.locator('[data-end-box]').getByRole('button', { name: 'End round' }).click();
  await area(page, 'Ann').getByRole('button', { name: 'Results' }).click();
  await expect(page.getByRole('heading', { name: 'Ann wins' })).toBeVisible();
  return before;
}

test('Play again: the same players, layout and rotations, at once, with the next player first', async ({ page }) => {
  const before = await finish(page);
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('heading', { name: 'Table' })).toBeAttached();
  await expect(page.locator('[data-table-layout]')).toHaveAttribute('data-table-layout', 'around');
  for (const n of NAMES) expect(await rotation(page, n)).toBe(before[n]);
  // Ann went first last game: Bo goes first now.
  await expect(area(page, 'Bo').locator('[data-status]')).toHaveText('Your turn');
  await expect(area(page, 'Ann').locator('[data-totals]')).toHaveText('0 → 0');
  // A reload keeps the new table (the address no longer says "again").
  await page.reload();
  await expect(area(page, 'Bo').locator('[data-status]')).toHaveText('Your turn');
});

test('Change setup: the same players and first player, then Seats with the layout and rotations', async ({ page }) => {
  const before = await finish(page);
  await page.getByRole('button', { name: 'Change setup' }).click();
  await expect(page.getByRole('heading', { name: 'Players, clockwise' })).toBeVisible();
  await expect(page.getByRole('button', { name: / goes first$/ })).toHaveText([/Ann/, /Bo/, /Christopher/]);
  await expect(page.getByRole('button', { name: 'Ann goes first' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Next: seats' }).click();
  await expect(page.getByRole('heading', { name: 'Seats' })).toBeAttached();
  await expect(page.getByRole('radio', { name: 'Around' })).toHaveAttribute('aria-checked', 'true');
  for (const n of NAMES) expect(await rotation(page, n)).toBe(before[n]);
});

test('Done goes Home', async ({ page }) => {
  await finish(page);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Game Night' })).toBeVisible();
});
