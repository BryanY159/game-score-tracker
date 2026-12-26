import type { Page } from '@playwright/test';

/**
 * Flip 7 rows come in two forms (FR-8 AC-14): full-width rows (2–3 players, and the iPad) and
 * half-width pills (4+ players on the phone). Either way the whole pill is one button that
 * selects the player for the card selector; there's no keypad (removed 2026-12-26).
 */
const row = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, this round`) });
const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, round `) });

/** A player's pill, in either form. */
export const playerPill = (page: Page, name: string) => row(page, name).or(tile(page, name));

/** The player's round chip (display only). */
export function pill(page: Page, name: string) {
  return playerPill(page, name).locator('[data-round-chip]');
}

/** Select a player for the card selector. */
export async function pickForCards(page: Page, name: string) {
  await playerPill(page, name).first().waitFor();
  await playerPill(page, name).click();
}
