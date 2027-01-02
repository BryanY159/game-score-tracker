import { expect, test } from '@playwright/test';
import { openApp } from './helpers/app';
import { PARCHEESI_MID } from './fixtures/parcheesi';
import { NOW } from './fixtures/matches';

const id = PARCHEESI_MID.matches[0]!.id;

// FR-5 lifecycle flows (M3). The clock is controlled so paused time is exact.
test('pause stops the clock and paused time is left out (FR-5 AC-1)', async ({ page }) => {
  await openApp(page, `#/play/${id}`, PARCHEESI_MID);
  const clock = page.getByLabel('Game time');
  await expect(clock).toHaveText('41:37');
  await page.clock.setFixedTime(NOW + 60_000);
  await expect(clock).toHaveText('42:37');

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /More pawns home/ }).first()).toBeVisible(); // covered by the overlay
  await page.clock.setFixedTime(NOW + 10 * 60_000);
  await expect(clock).toHaveText('42:37');

  await page.getByRole('button', { name: 'Resume' }).last().click();
  await page.clock.setFixedTime(NOW + 11 * 60_000);
  await expect(clock).toHaveText('43:37');
});

test('back pauses the game and keeps it under In progress (FR-5 AC-2)', async ({ page }) => {
  await openApp(page, `#/play/${id}`, PARCHEESI_MID);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Game Night' })).toBeVisible();
  await expect(page.getByText('1 placed · 42 min · paused')).toBeVisible();

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).last().click();
  await expect(page.getByText('Paused', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'More pawns home for Sam' }).click();
  await expect(page.getByLabel('2 of 4 pawns home')).toHaveCount(2);
});

test('Cancel (×) goes straight to the confirmation; there are no notes (FR-5 AC-3)', async ({ page }) => {
  await openApp(page, `#/play/${id}`, PARCHEESI_MID);
  await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Notes' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'Cancel this game?' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Game options' })).toHaveCount(0);
});

test('a finalized game shows under Recent games', async ({ page }) => {
  await openApp(page, `#/play/${id}`, PARCHEESI_MID);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'More pawns home for Jordan' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More pawns home for Sam' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('Recent games')).toBeVisible();
  await expect(page.getByText('Riley won · 4 players')).toBeVisible();
  await expect(page.getByText('Today')).toBeVisible();
});
