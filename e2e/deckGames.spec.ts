import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { player } from './fixtures/players';
import { seatTable, tableSession } from './fixtures/table';
import { rulesDeck, rulesSession } from './fixtures/rulesTable';
import { deck } from './fixtures/decks';
import { STANDARD_52 } from '../src/domain/decks/presets';
import type { RulesAction } from '../src/domain/decks/rules/engine';

/** FR-22 AC-9 (M26): rules games save to History and Stats. Synthetic players and decks only. */

// Profiles with the table fixture's ids, so the saved game shows in Stats.
const PROFILES = [player('Ann', '🦊', 'blue', { id: 'p-ann' }), player('Bo', '🐢', 'red', { id: 'p-bo' }), player('Christopher', '🦉', 'green', { id: 'p-cy' })];
const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);

/** One round played to its end: Ann draws 6 and gives it to Bo (a manual action), everyone stays. */
const roundOne = (ids: string[]): RulesAction[] => [
  { type: 'draw', by: ids[0]! },
  { type: 'draw', by: ids[1]! },
  { type: 'draw', by: ids[2]! },
  { type: 'give', by: ids[0]!, card: 'n6#0', to: ids[1]! },
  { type: 'stay', by: ids[0]! },
  { type: 'stay', by: ids[1]! },
  { type: 'stay', by: ids[2]! },
];

test('a finished rules game: Results, then History (Decks filter, read-only detail with the manual action) and Stats', async ({ page }) => {
  const d = rulesDeck({ allowManual: true, end: { kind: 'target', n: 5 } });
  await openApp(page, '#/decks', { decks: [d], players: PROFILES });
  await seatTable(page, rulesSession(3, d, { order: ['n6', 'n2', 'n3'], actions: roundOne }));
  await page.getByRole('button', { name: 'End round' }).first().click();
  await area(page, 'Bo').getByRole('button', { name: 'Results' }).click();
  await expect(page.getByRole('heading', { name: 'Bo wins' })).toBeVisible();
  await expect(page.getByText('Rules test · Final results')).toBeVisible();
  await expect(page.getByText('8 points · highest wins')).toBeVisible();
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Done' }).click();
  // The table's copy is gone: the deck opens on setup again.
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);

  await page.goto('./#/history');
  await page.getByRole('button', { name: 'Decks' }).click();
  await page
    .getByRole('button', { name: /Rules test/ })
    .first()
    .click();
  const rounds = page.getByRole('region', { name: 'Rounds' });
  await expect(rounds).toContainText('Manual: Gave 6 to Bo');
  await expect(page.getByRole('button', { name: 'Edit scores' })).toHaveCount(0);
  await expectLayoutClean(page);

  await page.goto('./#/stats');
  await page
    .getByRole('tab', { name: 'Rules test' })
    .or(page.getByRole('button', { name: 'Rules test' }))
    .first()
    .click();
  await expect(page.getByText('Rules test records')).toBeVisible();
});

test('leaving mid-game: Save as ended early, Discard and Keep playing; nothing to save before a round is scored', async ({ page }) => {
  const d = rulesDeck({ end: { kind: 'target', n: 100 } });
  await openApp(page, '#/decks', { decks: [d], players: PROFILES });
  // No scored round yet: the plain confirm.
  await seatTable(page, rulesSession(3, d, { order: ['n6'], actions: (ids) => [{ type: 'draw', by: ids[0]! }] }));
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Leave the table?' })).toContainText('Nothing is saved.');
  await page.getByRole('button', { name: 'Keep' }).click();

  const played = rulesSession(3, d, {
    order: ['n6', 'n2', 'n3'],
    actions: (ids) => [...roundOne(ids).filter((a) => a.type !== 'give'), { type: 'endRound' }, { type: 'nextRound' }],
  });
  await seatTable(page, played);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Leave the game?' });
  await expect(dialog.getByRole('button')).toHaveText(['Save as ended early', 'Discard', 'Keep playing']);
  await expectLayoutClean(page);
  await dialog.getByRole('button', { name: 'Keep playing' }).click();
  await expect(dialog).toHaveCount(0);
  // Discard saves nothing.
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await page.goto('./#/history');
  await expect(page.getByText('No finished games')).toBeVisible();
  // Save as ended early.
  await seatTable(page, played);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await dialog.getByRole('button', { name: 'Save as ended early' }).click();
  await expect(page.getByText('Rules test · Ended early')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ann wins' })).toBeVisible();
});

test('rules off: table play still saves nothing', async ({ page }) => {
  const d = deck('00000000-0000-4000-9000-000000000021', 'Plain', STANDARD_52.cards);
  await openApp(page, '#/decks', { decks: [d], players: PROFILES });
  await seatTable(page, tableSession(2, { deckId: d.id, actions: (ids) => [{ type: 'draw', by: ids[0]! }] }));
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Leave the table?' })).toContainText('Nothing is saved.');
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.goto('./#/history');
  await expect(page.getByText('No finished games')).toBeVisible();
});
