import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { DECKS, TINY } from './fixtures/decks';
import { emptyPoint, seatTable, tableSession } from './fixtures/table';

/** FR-21 AC-13 to AC-17: card actions, the deck menu, Undo, end of round and the empty deck. */

const area = (page: Page, name: string) => page.locator(`[data-area="${name}"]`);
const cards = (page: Page, name: string) => area(page, name).locator('[data-deck-card]');
const status = (page: Page, name: string) => area(page, name).locator('[data-status]');
const count = (page: Page, name: string) => cards(page, name).count();
async function tap(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(520); // the 500 ms gate
}
async function hold(page: Page, name: string) {
  const p = await emptyPoint(area(page, name));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(750);
  await page.mouse.up();
}
const undo = (page: Page, name: string, label: string) => area(page, name).getByRole('button', { name: label }).click();
const menu = (page: Page) => page.getByRole('button', { name: 'Deck', exact: true }).click();
const panel = (page: Page, name: string) => area(page, name).getByRole('group', { name: 'Deck' });

test('a full round with 3 players: draw, deal out of turn, skip, discard, give, reshuffle, put out, go out, End round and its Undo', async ({ page }) => {
  await openApp(page, '#/decks', DECKS);
  // Tiny: 4 cards, so the deck runs out and the discard pile is reshuffled.
  await seatTable(page, tableSession(3, { types: TINY.cards, deckId: TINY.id }));
  await tap(page, 'Ann');
  await tap(page, 'Bo');
  await expect(status(page, 'Christopher')).toHaveText('Your turn');

  // Deal 2 to Ann, out of turn: cards land one at a time, Ann sees who dealt, the turn stays.
  await menu(page);
  await panel(page, 'Christopher').getByRole('button', { name: 'Deal 2' }).click();
  await expect(status(page, 'Christopher')).toHaveText('Pick a player');
  for (const name of ['Ann', 'Bo', 'Christopher']) await expect(area(page, name).getByRole('button', { name: `${name}: Hold to deal 2` })).toBeVisible();
  await holdOn(page.getByRole('button', { name: 'Ann: Hold to deal 2' }));
  await expect(area(page, 'Ann').getByRole('status')).toHaveText('Dealt 2 by Christopher');
  await expect.poll(() => count(page, 'Ann')).toBe(3);
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
  await undo(page, 'Christopher', 'Undo deal');
  await expect.poll(() => count(page, 'Ann')).toBe(1);
  await menu(page);
  await panel(page, 'Christopher').getByRole('button', { name: 'Deal 2' }).click();
  await holdOn(page.getByRole('button', { name: 'Ann: Hold to deal 2' }));
  await expect.poll(() => count(page, 'Ann')).toBe(3);

  // Skip, undo it, skip again.
  await menu(page);
  await panel(page, 'Christopher').getByRole('button', { name: 'Skip' }).click();
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await undo(page, 'Christopher', 'Undo skip');
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
  await menu(page);
  await panel(page, 'Christopher').getByRole('button', { name: 'Skip' }).click();

  // Ann lifts a card and discards it; the turn stays. Undo, then discard again.
  const first = await cards(page, 'Ann').first().getAttribute('aria-label');
  await cards(page, 'Ann').first().click();
  const lifted = area(page, 'Ann').getByRole('group', { name: first! });
  await expect(lifted).toBeVisible();
  await lifted.getByRole('button', { name: 'Put the card back' }).click();
  await expect(lifted).toHaveCount(0);
  await cards(page, 'Ann').first().click();
  await lifted.getByRole('button', { name: 'Discard' }).click();
  await expect.poll(() => count(page, 'Ann')).toBe(2);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await undo(page, 'Ann', 'Undo discard');
  await expect.poll(() => count(page, 'Ann')).toBe(3);
  await cards(page, 'Ann').first().click();
  await lifted.getByRole('button', { name: 'Discard' }).click();

  // Give a card to Bo: never to yourself. Undo, then give again.
  await cards(page, 'Ann').first().click();
  await area(page, 'Ann').getByRole('button', { name: 'Give' }).click();
  await expect(status(page, 'Ann')).toHaveText('Pick a player');
  await expect(page.getByRole('button', { name: 'Ann: Hold to give' })).toHaveCount(0);
  await holdOn(page.getByRole('button', { name: 'Bo: Hold to give' }));
  await expect.poll(() => count(page, 'Bo')).toBe(2);
  await undo(page, 'Ann', 'Undo give');
  await expect.poll(() => count(page, 'Bo')).toBe(1);
  await cards(page, 'Ann').first().click();
  await area(page, 'Ann').getByRole('button', { name: 'Give' }).click();
  // Changing your mind: the center ✕ cancels picking.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await cards(page, 'Ann').first().click();
  await area(page, 'Ann').getByRole('button', { name: 'Give' }).click();
  await holdOn(page.getByRole('button', { name: 'Bo: Hold to give' }));
  await expect.poll(() => count(page, 'Bo')).toBe(2);
  await expect.poll(() => count(page, 'Ann')).toBe(1);

  // The deck is empty: Ann's draw reshuffles the discard pile first.
  await tap(page, 'Ann');
  await expect(page.getByRole('status').filter({ hasText: 'Reshuffled' })).toHaveCount(2);
  await expect.poll(() => count(page, 'Ann')).toBe(2);
  await expect(status(page, 'Bo')).toHaveText('Your turn');

  // Bo puts Christopher out and keeps the turn. Undo, then again.
  await menu(page);
  await panel(page, 'Bo').getByRole('button', { name: 'Put out' }).click();
  await holdOn(page.getByRole('button', { name: 'Christopher: Hold to put out' }));
  await expect(status(page, 'Christopher')).toHaveText('Out');
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  await undo(page, 'Bo', 'Undo put out');
  await expect(status(page, 'Christopher')).toHaveText('Waiting');
  await menu(page);
  await panel(page, 'Bo').getByRole('button', { name: 'Put out' }).click();
  await expect(page.getByRole('button', { name: 'Bo: Hold to put out' })).toBeVisible();
  await holdOn(page.getByRole('button', { name: 'Christopher: Hold to put out' }));
  // Out players can't be dealt to or given to.
  await menu(page);
  await panel(page, 'Bo').getByRole('button', { name: 'Put out' }).click();
  await expect(page.getByRole('button', { name: 'Christopher: Hold to put out' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  // No cards anywhere: the center says so, and Deal is off.
  await expect(page.getByRole('status').filter({ hasText: 'No cards left' })).toHaveCount(2);
  await menu(page);
  await expect(panel(page, 'Bo').getByRole('button', { name: 'Deal 1' })).toBeDisabled();
  await panel(page, 'Bo').getByRole('button', { name: 'Close the deck menu' }).click();

  // Bo goes out, then Ann: everyone's out. The round never ends by itself.
  await hold(page, 'Bo');
  await expect(status(page, 'Ann')).toHaveText('Your turn');
  await hold(page, 'Ann');
  const endRound = page.getByRole('button', { name: 'End round' });
  // Shown once, facing the next starter (FR-21 AC-16, 2026-12-31).
  await expect(endRound).toHaveCount(1);
  await expect(page.locator('[data-facing]')).toHaveCount(1);
  await expectLayoutClean(page);
  await page.waitForTimeout(500);
  await expect(status(page, 'Ann')).toHaveText('Out');
  await endRound.first().click();
  // Round 2 starts with the player after round 1's starter (Ann → Bo); every hand went to the discard pile.
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  for (const name of ['Ann', 'Bo', 'Christopher']) await expect(cards(page, name)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo end round' }).click();
  await expect(endRound).toHaveCount(1);
  await expect.poll(() => count(page, 'Ann')).toBe(2);
  await endRound.click();
  await expect(status(page, 'Bo')).toHaveText('Your turn');
  // The first action of the new round clears Undo end round; the reshuffled pile deals again.
  await tap(page, 'Bo');
  await expect(page.getByRole('button', { name: 'Undo end round' })).toHaveCount(0);
  await expect.poll(() => count(page, 'Bo')).toBe(1);
  await expect(status(page, 'Christopher')).toHaveText('Your turn');
});

test('Reduce Motion: a deal lands at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/decks');
  await seatTable(page, tableSession(2));
  await menu(page);
  await panel(page, 'Ann').getByRole('button', { name: 'Deal 3' }).click();
  await holdOn(page.getByRole('button', { name: 'Ann: Hold to deal 3' }));
  expect(await count(page, 'Ann')).toBe(3);
  await expect(status(page, 'Ann')).toHaveText('Your turn');
});
