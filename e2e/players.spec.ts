import { expect, test } from '@playwright/test';
import { openApp } from './helpers/app';
import { playerPill } from './helpers/flip7';
import { FOUR, RILEY } from './fixtures/players';

// Interaction flows for FR-2, run once (iPhone 390, light).
test('add a player', async ({ page }) => {
  await openApp(page, '#/players');
  await page.getByRole('button', { name: 'Add player' }).click();
  const sheet = page.getByRole('dialog', { name: 'New player' });
  await sheet.getByRole('textbox').fill('Taylor');
  await sheet.getByRole('radio', { name: '🦄' }).click();
  await sheet.getByRole('radio', { name: 'Purple' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: /Taylor/ })).toBeVisible();
  // Survives a relaunch.
  await page.reload();
  await expect(page.getByRole('button', { name: /Taylor/ })).toBeVisible();
});

test('a duplicate name is refused', async ({ page }) => {
  await openApp(page, '#/players', { players: FOUR });
  await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('textbox').fill('alex');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('A player already has this name');
});

test('edit, hide from stats, then delete', async ({ page }) => {
  await openApp(page, '#/players', { players: FOUR });
  await page.getByRole('button', { name: /Sam/ }).click();
  await page.getByRole('switch', { name: 'Hide from stats' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Sam.*Hidden from stats/ })).toBeVisible();

  await page.getByRole('button', { name: new RegExp(RILEY.name) }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Riley/ })).toHaveCount(0);
  // Soft delete: the record is still there for history.
  const stored = await page.evaluate(async (id) => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const get = dbh.transaction('players').objectStore('players').get(id);
    return new Promise<{ deletedAt: number | null }>((r) => (get.onsuccess = () => r(get.result)));
  }, RILEY.id);
  expect(stored.deletedAt).not.toBeNull();
});

test('Other… emoji: any single emoji, validated, saved and shown everywhere (FR-2 AC-4)', async ({ page }) => {
  const { STATS_HISTORY } = await import('./fixtures/stats');
  const { FLIP7_MID } = await import('./fixtures/flip7');
  const { ALEX } = await import('./fixtures/players');
  const seed = {
    players: STATS_HISTORY.players,
    matches: [...STATS_HISTORY.matches, ...FLIP7_MID.matches],
    matchPlayers: [...STATS_HISTORY.matchPlayers, ...FLIP7_MID.matchPlayers],
    rounds: [...STATS_HISTORY.rounds, ...FLIP7_MID.rounds],
  };
  await openApp(page, '#/players', seed);
  await page.getByRole('button', { name: /^Alex/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit player' });
  const other = page.getByRole('dialog', { name: 'Other emoji' });
  const field = other.getByRole('textbox', { name: 'Emoji' });
  const use = other.getByRole('button', { name: 'Use' });

  // Cancel changes nothing.
  await edit.getByRole('button', { name: 'Other…' }).click();
  await expect(other.getByText('Tap 🌐 or 😀 on your keyboard to pick an emoji.')).toBeVisible();
  await expect(use).toBeDisabled();
  await field.fill('🐙');
  await other.getByRole('button', { name: 'Cancel' }).click();
  await expect(other).toHaveCount(0);
  await expect(edit.getByRole('radio', { name: '🦊' })).toHaveAttribute('aria-checked', 'true');

  // Invalid input keeps Use disabled.
  await edit.getByRole('button', { name: 'Other…' }).click();
  for (const bad of ['abc', '🦊🐢', '🦊 hi', '   ']) {
    await field.fill(bad);
    await expect(use).toBeDisabled();
    await expect(other.getByRole('alert')).toHaveText('Enter a single emoji');
  }
  // A skin-tone emoji, with spaces trimmed; the preview pill shows it.
  await field.fill('  👍🏽 ');
  await expect(use).toBeEnabled();
  await expect(other.getByLabel('Preview')).toContainText('👍🏽');
  await field.press('Enter'); // Enter uses it, as on the iPad keyboard
  await expect(other).toHaveCount(0);
  // Shown as the selected tile, just before Other….
  const custom = edit.getByRole('radio', { name: '👍🏽' });
  await expect(custom).toHaveAttribute('aria-checked', 'true');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /^Alex/ })).toContainText('👍🏽');

  // Reopening shows it selected; Esc cancels the Other… sheet.
  await page.getByRole('button', { name: /^Alex/ }).click();
  await expect(edit.getByRole('radio', { name: '👍🏽' })).toHaveAttribute('aria-checked', 'true');
  await edit.getByRole('button', { name: 'Other…' }).click();
  await field.fill('🇺🇸');
  await page.keyboard.press('Escape');
  await expect(other).toHaveCount(0);
  await expect(edit).toBeVisible();
  await edit.getByRole('button', { name: 'Cancel' }).click();

  // In a game pill, History and Stats.
  await page.goto(`./#/play/${FLIP7_MID.matches[0]!.id}`);
  await expect(playerPill(page, 'Alex')).toContainText('👍🏽');
  const alexGame = STATS_HISTORY.matchPlayers.find((mp) => mp.playerId === ALEX.id)!.matchId;
  await page.goto(`./#/history/${alexGame}`);
  await expect(page.getByRole('list', { name: 'Players' }).getByRole('listitem').filter({ hasText: 'Alex' })).toContainText('👍🏽');
  await page.goto('./#/stats');
  await expect(page.getByText('👍🏽').first()).toBeVisible();
});

test('Players tab: Frequent / A–Z switch, remembered after a reload; setup uses Frequent (FR-2 AC-5, FR-3 AC-7)', async ({ page }) => {
  const { STATS_HISTORY } = await import('./fixtures/stats');
  const { NOW } = await import('./fixtures/matches');
  const { frequentOrder } = await import('../src/domain/playerOrder');
  const ended = new Map(STATS_HISTORY.matches.filter((m) => m.status === 'finished').map((m) => [m.id, m.endedAt!]));
  const plays = STATS_HISTORY.matchPlayers.filter((mp) => ended.has(mp.matchId)).map((mp) => ({ playerId: mp.playerId, endedAt: ended.get(mp.matchId)! }));
  const saved = STATS_HISTORY.players.filter((p) => !p.isGuest && p.deletedAt === null);
  const frequent = frequentOrder(saved, plays, NOW).map((p) => p.name);
  const az = [...saved].map((p) => p.name).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  expect(frequent).not.toEqual(az); // the fixture tells the two orders apart

  await openApp(page, '#/players', STATS_HISTORY);
  const names = () => page.getByRole('main').getByRole('listitem').locator('span.text-\\[17px\\]').allInnerTexts();
  const sort = page.getByRole('radiogroup', { name: 'Sort players' });
  await expect(sort.getByRole('radio', { name: 'Frequent' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(names).toEqual(frequent);
  await sort.getByRole('radio', { name: 'A–Z' }).click();
  await expect.poll(names).toEqual(az);
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: 'Sort players' }).getByRole('radio', { name: 'A–Z' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(names).toEqual(az);

  // Setup's picker always uses Frequent, whatever the Players tab shows.
  await page.goto('./#/new/parcheesi');
  const chips = page.locator('section', { has: page.getByRole('heading', { name: 'Add players' }) }).getByRole('button');
  await expect.poll(async () => (await chips.allInnerTexts()).map((t) => t.trim().split('\n').pop()!.trim()).filter((t) => t !== 'Guest')).toEqual(frequent);
  // Adding one keeps the rest in Frequent order.
  await chips.filter({ hasText: frequent[2]! }).click();
  await expect.poll(async () => (await chips.allInnerTexts()).map((t) => t.trim().split('\n').pop()!.trim()).filter((t) => t !== 'Guest')).toEqual(frequent.filter((_, i) => i !== 2));
});
