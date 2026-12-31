import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { DECKS, TINY } from './fixtures/decks';

/** FR-21 AC-6: solo play with one shared pile. */

const deckButton = (page: Page) => page.getByRole('button', { name: /^(Flip the top card|Deck empty)/ });
const top = async (page: Page) => (await page.getByLabel('Face-up pile').locator('[data-deck-card]').getAttribute('aria-label'))?.replace('Flipped ', '') ?? null;
const strip = (page: Page) => page.getByTestId('recent-strip').locator('[data-deck-card]').allTextContents();

test('flip, the recent strip newest first, Undo puts the card back on top, Shuffle in, Reset with a confirm, the empty deck', async ({ page }) => {
  await openApp(page, '#/decks', DECKS);
  await page.getByRole('button', { name: 'Play Tiny' }).click();
  await expect(page.getByRole('heading', { name: 'Tiny' })).toBeVisible();
  await expect(page.getByText('Tap the deck to flip a card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    await deckButton(page).click();
    await expect.poll(() => top(page)).not.toBe(seen.at(-1) ?? null);
    seen.push((await top(page))!);
  }
  expect(new Set(seen).size).toBe(3);
  expect(await strip(page)).toEqual([seen[1], seen[0]]);
  // Undo returns the last card to the top: the next flip is the same card.
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await top(page)).toBe(seen[1]);
  await deckButton(page).click();
  expect(await top(page)).toBe(seen[2]);
  // The last card, then the empty deck.
  await deckButton(page).click();
  expect(new Set([...seen, await top(page)]).size).toBe(TINY.cards.length);
  await expect(deckButton(page)).toHaveAccessibleName('Deck empty. Shuffle in the flipped cards');
  await expect(page.locator('[data-deck-back]')).toHaveText('EmptyShuffle in');
  await expectLayoutClean(page);
  // Tapping the empty deck shuffles the flipped cards back in.
  await deckButton(page).click();
  await expect(page.getByLabel('Face-up pile').locator('[data-deck-card]')).toHaveCount(0);
  await expect(deckButton(page)).toHaveAccessibleName('Flip the top card');
  // Shuffle in from the toolbar.
  await deckButton(page).click();
  await page.getByRole('button', { name: 'Shuffle in' }).click();
  await expect(page.getByLabel('Face-up pile').locator('[data-deck-card]')).toHaveCount(0);
  // Reset asks once something is flipped.
  await deckButton(page).click();
  await page.getByRole('button', { name: 'Reset' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Reset the deck?' });
  await confirm.getByRole('button', { name: 'Keep' }).click();
  await expect(page.getByLabel('Face-up pile').locator('[data-deck-card]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Reset' }).click();
  await confirm.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByLabel('Face-up pile').locator('[data-deck-card]')).toHaveCount(0);
  // With nothing flipped, Reset doesn't ask.
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(confirm).toHaveCount(0);
});

test('the Standard 52 preset plays; the strip holds 7 behind the big card (8 recent flips)', async ({ page }) => {
  await openApp(page, '#/decks/preset:standard52/play');
  for (let i = 0; i < 10; i++) await deckButton(page).click();
  expect((await strip(page)).length).toBe(7);
  await expectLayoutClean(page);
});
