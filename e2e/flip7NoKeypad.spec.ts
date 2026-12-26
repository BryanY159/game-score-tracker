import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { pickForCards, pill, playerPill } from './helpers/flip7';
import { PAST_BRUTAL, PAST_CLASSIC, PAST_FLIPMAS } from './fixtures/flip7';

/** FR-8 AC-7 and AC-8, FR-18 AC-2: Flip 7 has no keypad in any edition (2026-12-26). */

const noKeypad = async (page: Page) => {
  await expect(page.getByRole('group', { name: /score keypad$/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /round score/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Back to cards' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Type .* round score$/ })).toHaveCount(0);
};
const total = (page: Page, name: string) => page.getByLabel(`${name} total`);
const roundsInDb = (page: Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('rounds').objectStore('rounds').getAll();
    const rs: { number: number; entries: unknown }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    return JSON.stringify(rs.filter((r) => r.number === 1).map((r) => r.entries));
  });

const editions = [
  { edition: 'Classic', seed: PAST_CLASSIC, alex: '48', sam: '31' },
  { edition: '12 Days of Flipmas', seed: PAST_FLIPMAS, alex: '23', sam: '31' },
  { edition: 'With a Vengeance, Brutal', seed: PAST_BRUTAL, alex: '10', sam: '16' },
];

for (const { edition, seed, alex, sam } of editions)
  test.describe(edition, () => {
    const url = `#/play/${seed.matches[0]!.id}`;

    test('tapping a pill, the round chip included, selects that player for the card selector; Next player moves on', async ({ page }) => {
      await openApp(page, url, seed);
      await expect(total(page, 'Alex')).toHaveText(alex);
      await expect(total(page, 'Sam')).toHaveText(sam);
      await noKeypad(page);
      // The round chip is part of the pill's one button.
      await pill(page, 'Sam').click();
      await expect(page.getByRole('group', { name: "Sam's cards" })).toBeVisible();
      await expect(playerPill(page, 'Sam')).toHaveAttribute('aria-pressed', 'true');
      await noKeypad(page);
      await page.getByRole('group', { name: "Sam's cards" }).getByRole('button', { name: 'Next player' }).click();
      await expect(page.getByRole('group', { name: "Alex's cards" })).toBeVisible();
      await page.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Next player' }).click();
      await expect(page.getByRole('group', { name: "Sam's cards" })).toBeVisible();
      await pickForCards(page, 'Alex');
      await expect(page.getByRole('group', { name: "Alex's cards" })).toBeVisible();
      await noKeypad(page);
    });

    test('editing a past card round pre-selects its cards; an untouched save keeps both rounds exactly', async ({ page }) => {
      await openApp(page, url, seed);
      const before = await roundsInDb(page);
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 1', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Edit round 1' });
      const group = sheet.getByRole('group', { name: "Alex's cards" });
      await expect(group).toBeVisible();
      const pressed = (name: string) => expect(group.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      if (edition === 'Classic') for (const n of ['Card 3', 'Card 7', 'Card 12', '+4', '×2']) await pressed(n);
      if (edition === '12 Days of Flipmas') for (const n of ['Card 2', 'Card 5', '+6', 'Gift Card +10']) await pressed(n);
      if (edition.startsWith('With')) {
        for (const n of ['Card 1', 'Card 7', 'Divide by 2', 'Minus 4']) await pressed(n);
        await expect(group.getByRole('button', { name: /^Flip 7: −15 to Sam/ })).toBeVisible();
      }
      await noKeypad(page);
      // Sam's round was typed: Keep is the default.
      await sheet.getByRole('button', { name: /^Sam/ }).click();
      const typed = sheet.getByRole('group', { name: "Sam's typed score" });
      await expect(typed).toContainText('Typed 31');
      await expect(typed.getByRole('button', { name: 'Keep' })).toHaveAttribute('aria-pressed', 'true');
      await typed.getByRole('button', { name: 'Keep' }).click();
      await sheet.getByRole('button', { name: 'Save round' }).click();
      await page.getByRole('button', { name: 'Close' }).click();
      await expect(total(page, 'Alex')).toHaveText(alex);
      await expect(total(page, 'Sam')).toHaveText(sam);
      expect(await roundsInDb(page)).toBe(before);
    });
  });
