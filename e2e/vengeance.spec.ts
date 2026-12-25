import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { pickForCards, pill } from './helpers/flip7';
import { FOUR } from './fixtures/players';
import { NOW } from './fixtures/matches';
import { VENG_BRUTAL_DONE, VENG_BRUTAL_THREE, VENG_THREE } from './fixtures/flip7';

/** FR-3 AC-5, FR-8 AC-15 and AC-16: Flip 7: With a Vengeance, and Brutal Mode. */

const edition = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'Edition' }).getByRole('radio', { name });
const brutalSwitch = (page: Page) => page.getByRole('switch', { name: 'Brutal Mode' });
const tiles = (page: Page, name: string) =>
  page.getByRole('group', { name: `${name}'s cards` }).locator('.grid-cols-5 > button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
const sum = (page: Page) => page.getByLabel('Round sum');

async function settingsOfLatest(page: Page) {
  return page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('matches').objectStore('matches').getAll();
    const ms: { startedAt: number; settings: Record<string, unknown> }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    return ms.sort((a, b) => b.startedAt - a.startedAt)[0]!.settings;
  });
}

test('setup: three editions, the Brutal switch only for Vengeance, remembered with the edition', async ({ page }) => {
  await openApp(page, '#/', { players: FOUR });
  await page.goto('./#/new/flip7');
  await expect(edition(page, 'Classic')).toHaveAttribute('aria-checked', 'true');
  await expect(brutalSwitch(page)).toHaveCount(0);
  await edition(page, '12 Days of Flipmas').click();
  await expect(brutalSwitch(page)).toHaveCount(0);
  await edition(page, 'With a Vengeance').click();
  await expect(brutalSwitch(page)).toHaveAttribute('aria-checked', 'false'); // off by default
  await brutalSwitch(page).click();
  for (const n of ['Alex', 'Sam', 'Jordan']) await page.getByRole('button', { name: n, exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('[data-edition-tag]')).toHaveText('Vengeance · Brutal');
  expect(await settingsOfLatest(page)).toEqual({ edition: 'vengeance', brutal: true });

  // The next Flip 7 setup defaults to Vengeance with Brutal on.
  await page.clock.setFixedTime(NOW + 60_000);
  await page.goto('./#/new/flip7');
  await expect(edition(page, 'With a Vengeance')).toHaveAttribute('aria-checked', 'true');
  await expect(brutalSwitch(page)).toHaveAttribute('aria-checked', 'true');
});

test('tiles: 0–13 and Lucky 13 next to the 13, both orders; the Zero and Lucky 13 are striped', async ({ page }) => {
  await openApp(page, `#/play/${VENG_THREE.matches[0]!.id}`, VENG_THREE);
  await expect(page.locator('[data-edition-tag]')).toHaveText('Vengeance');
  await pickForCards(page, 'Alex');
  const asc = ['The Zero', ...Array.from({ length: 13 }, (_, i) => `Card ${i + 1}`), 'Lucky 13'];
  expect(await tiles(page, 'Alex')).toEqual(asc);
  await page.getByRole('button', { name: 'Cards 0 to 13. Tap to show 13 to 0.' }).click();
  await expect(page.getByRole('button', { name: 'Cards 13 to 0. Tap to show 0 to 13.' })).toContainText('13→0');
  expect(await tiles(page, 'Alex')).toEqual([...asc].reverse());
  // Lucky 13 and the 13 are both selected in the fixture.
  await expect(page.getByRole('button', { name: 'Lucky 13' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Card 13' })).toHaveAttribute('aria-pressed', 'true');
  for (const special of ['Lucky 13', 'The Zero']) {
    const look = await page.getByRole('button', { name: special }).evaluate((b) => ({
      border: getComputedStyle(b).borderTopColor,
      stripes: getComputedStyle(b.querySelector('span')!).backgroundImage,
    }));
    expect(look.border).toBe('rgb(202, 138, 4)');
    expect(look.stripes).toContain('repeating-linear-gradient');
  }
  // The 13's numeral color.
  expect(await page.getByRole('button', { name: 'Card 13' }).evaluate((b) => getComputedStyle(b).color)).toBe('rgb(47, 128, 200)');
});

test('modifiers toggle, and the scoring runs in order: 48 → ÷2 → −4 → +15 = 35', async ({ page }) => {
  await openApp(page, `#/play/${VENG_THREE.matches[0]!.id}`, VENG_THREE);
  await pickForCards(page, 'Alex');
  const group = page.getByRole('group', { name: "Alex's cards" });
  await group.getByRole('button', { name: 'Clear' }).click();
  for (const n of [1, 3, 5, 7, 9, 10]) await group.getByRole('button', { name: `Card ${n}`, exact: true }).click();
  await group.getByRole('button', { name: 'Card 13' }).click();
  await group.getByRole('button', { name: 'Divide by 2' }).click();
  await group.getByRole('button', { name: 'Minus 4' }).click();
  await expect(sum(page)).toHaveText('(1+3+5+7+9+10+13) ÷2 − 4 + 15 =35');
  await expect(group.getByRole('button', { name: 'Divide by 2' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: 'Minus 4' }).click(); // toggles off
  await expect(group.getByRole('button', { name: 'Minus 4' })).toHaveAttribute('aria-pressed', 'false');
  await expect(sum(page)).toHaveText('(1+3+5+7+9+10+13) ÷2 + 15 =39');
  // No positive modifiers, ×2 or Gift Card in this edition.
  await expect(group.getByRole('button', { name: '+2', exact: true })).toHaveCount(0);
  await expect(group.getByRole('button', { name: '×2' })).toHaveCount(0);
  // The Zero without a Flip 7 zeroes the number cards.
  await group.getByRole('button', { name: 'Clear' }).click();
  await group.getByRole('button', { name: 'Card 12' }).click();
  await group.getByRole('button', { name: 'The Zero' }).click();
  await expect(sum(page)).toHaveText('Zero → 0 =0');
});

test('Brutal: a Flip 7 gives −15 to another player, or takes +15; negative totals use "−"', async ({ page }) => {
  await openApp(page, `#/play/${VENG_BRUTAL_THREE.matches[0]!.id}`, VENG_BRUTAL_THREE);
  await expect(page.getByLabel('Sam total')).toHaveText('−5');
  await pickForCards(page, 'Alex');
  const group = page.getByRole('group', { name: "Alex's cards" });
  for (const n of [1, 2, 3, 4, 5, 6, 7]) await group.getByRole('button', { name: `Card ${n}`, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Alex flipped 7!' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Take \+15/ })).toContainText('Round +43');
  await sheet.getByRole('button', { name: 'Give −15 to Sam, total −5' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(pill(page, 'Sam')).toContainText('−15'); // Sam's round chip
  await expect(pill(page, 'Alex')).toContainText('+28'); // no bonus for Alex
  await expect(page.getByRole('button', { name: /^Flip 7: −15 to Sam/ })).toBeVisible();
  // Change it: take +15.
  await page.getByRole('button', { name: /^Flip 7: −15 to Sam/ }).click();
  await sheet.getByRole('button', { name: /Take \+15/ }).click();
  await expect(pill(page, 'Alex')).toContainText('+43');
  await expect(pill(page, 'Sam')).not.toContainText('−15');
  // Unselecting a card clears the Flip 7 and its choice.
  await group.getByRole('button', { name: 'Card 7', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Flip 7:/ })).toHaveCount(0);
  // A busted player can still take minus cards in Brutal.
  await pickForCards(page, 'Jordan');
  const jordan = page.getByRole('group', { name: "Jordan's cards" });
  await jordan.getByRole('button', { name: 'Bust' }).click();
  await pickForCards(page, 'Jordan');
  await jordan.getByRole('button', { name: 'Minus 6' }).click();
  await expect(pill(page, 'Jordan')).toContainText('−6');
});

test('a finished Vengeance Brutal game shows its tags and round breakdown in History', async ({ page }) => {
  await openApp(page, `#/play/${VENG_BRUTAL_DONE.matches[0]!.id}/results`, VENG_BRUTAL_DONE);
  await expect(page.getByLabel('With a Vengeance edition, Brutal Mode')).toBeVisible();
  await page.getByRole('button', { name: 'Finalize' }).click();
  await expect(page.getByRole('heading', { name: 'Game Night' })).toBeVisible(); // saved, back Home
  await page.goto(`./#/history/${VENG_BRUTAL_DONE.matches[0]!.id}`);
  await expect(page.getByLabel('With a Vengeance edition, Brutal Mode')).toHaveText('Vengeance · Brutal');
  await expect(page.getByRole('region', { name: 'Rounds' })).toContainText('Round 2');
  await expect(page.getByRole('list', { name: 'Players' })).toContainText('15'); // Jordan: −5 + 20
});

test('Brutal keypad: the − key types a negative round score', async ({ page }) => {
  const { openKeypad } = await import('./helpers/flip7');
  await openApp(page, `#/play/${VENG_BRUTAL_THREE.matches[0]!.id}`, VENG_BRUTAL_THREE);
  await openKeypad(page, 'Sam');
  const pad = page.getByRole('group', { name: "Sam's score keypad" });
  await pad.getByRole('button', { name: 'Negative score' }).click();
  await pad.getByRole('button', { name: '8', exact: true }).click();
  await expect(page.getByLabel("Sam's round score", { exact: true })).toHaveValue('−8');
  await expect(pill(page, 'Sam')).toContainText('−8');
});
