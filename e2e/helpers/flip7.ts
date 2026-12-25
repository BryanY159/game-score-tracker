import type { Page } from '@playwright/test';

/**
 * Flip 7 rows come in two forms (FR-8 AC-14): full-width rows (2–3 players, and the iPad),
 * where the pill selects the player for the cards and a chip opens the keypad; and half-width
 * pills (4+ players on the phone), where the whole pill opens that player's keypad.
 */
const row = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, this round`) });
const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, round `) });

/** Where the player's round score shows: the chip on a full-width row, or the half-width pill. */
export function pill(page: Page, name: string) {
  return page.getByRole('button', { name: `Type ${name}'s round score` }).or(tile(page, name));
}

/** Select a player for the card selector. */
export async function pickForCards(page: Page, name: string) {
  await row(page, name).or(tile(page, name)).first().waitFor();
  if (await row(page, name).count()) {
    await row(page, name).click();
    return;
  }
  await tile(page, name).click();
  await page.getByRole('button', { name: 'Back to cards' }).click();
}

/** Open a player's keypad. */
export async function openKeypad(page: Page, name: string) {
  await row(page, name).or(tile(page, name)).first().waitFor();
  const chip = page.getByRole('button', { name: `Type ${name}'s round score` });
  if (await chip.count()) await chip.click();
  else await tile(page, name).click();
}
