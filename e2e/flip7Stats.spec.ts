import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { STATS_FLIP7 } from './fixtures/stats';

/** FR-14 AC-8 to AC-12: the Flip 7 and Flip 7: Vengeance tabs. */

const section = (page: Page, title: string) => page.getByRole('list', { name: `${title} stats` });
const stat = (page: Page, id: string) => page.locator(`[data-stat="${id}"]`);

test('Flip 7 tab: Winning, Rounds and Cards sections with labels and explanations; Gift Cards from Flipmas', async ({ page }) => {
  await openApp(page, '#/stats', STATS_FLIP7);
  await page.getByRole('tab', { name: /^Flip 7 ?\d*$/ }).click();
  await expect(page.getByRole('region', { name: 'Winning' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Brutal' })).toHaveCount(0);
  for (const [sec, labels] of [
    ['Winning', ['Win %', 'Avg vs target', 'Avg winning lead', 'Closest win']],
    ['Rounds', ['Average round', 'Best round', 'Cards per round', 'Bust rate', 'Bust-free streak', 'Flip 7 rate']],
    ['Cards', ['Modifier luck', 'Lucky number', 'Gift Cards']],
  ] as const)
    for (const l of labels) await expect(section(page, sec)).toContainText(l);
  await expect(stat(page, 'vsTarget')).toContainText('How far past their target they usually finish');
  await expect(stat(page, 'cardsPerRound')).toContainText('% bust');
  await expect(section(page, 'Cards')).not.toContainText('Zero rounds');
  // A per-player row expands to every eligible player.
  await stat(page, 'luckyNumber').getByRole('button').click();
  await expect(page.getByRole('list', { name: 'Lucky number by player' }).getByRole('listitem')).toHaveCount(3);
  // Sections collapse.
  await page.getByRole('region', { name: 'Cards' }).getByRole('button', { name: 'Cards', exact: true }).click();
  await expect(section(page, 'Cards')).toHaveCount(0);
});

test('Vengeance tab: Vengeance card stats and a Brutal section, Riley under the minimum', async ({ page }) => {
  await openApp(page, '#/stats', STATS_FLIP7);
  await page.getByRole('tab', { name: 'Flip 7: Vengeance' }).click();
  for (const l of ['Modifier luck', 'Lucky number', 'Zero rounds', 'Points lost to minus cards']) await expect(section(page, 'Cards')).toContainText(l);
  await expect(section(page, 'Cards')).not.toContainText('Gift Cards');
  for (const l of ['Penalties given', 'Nemesis', 'Negative rounds']) await expect(section(page, 'Brutal')).toContainText(l);
  await expect(stat(page, 'minusPoints')).toContainText('a game');
  await expect(stat(page, 'modifierLuck')).toContainText('−'); // Vengeance modifiers only take away
  await stat(page, 'nemesis').getByRole('button').click();
  await expect(page.getByRole('list', { name: 'Nemesis by player' })).not.toContainText('Riley'); // 3 of 5 games
  await expect(page.getByRole('list', { name: 'Win rate' })).toContainText('Riley3 of 5 games played');
});
