import { expect, test } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { HISTORY } from './fixtures/parcheesi';

/** 2027-01-02: delete games from History, one or several, with Undo. Synthetic fixtures only. */
const rows = (page: import('@playwright/test').Page) => page.getByRole('main').getByRole('listitem');
const toast = (page: import('@playwright/test').Page) => page.locator('[data-toast]');

test('single delete from a game’s detail: confirm, back to History, gone from Stats; Undo brings it back', async ({ page }) => {
  const id = HISTORY.matches[3]!.id;
  await openApp(page, `#/history/${id}`, HISTORY);
  const del = page.getByRole('button', { name: 'Delete game' });
  await expect(del).toBeVisible();
  expect((await del.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await del.click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete this game?' });
  await expect(dialog).toContainText("It'll be removed from History and Stats.");
  await expectLayoutClean(page);
  // Keep does nothing.
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(page.getByRole('heading', { name: 'Parcheesi' })).toBeVisible();
  await del.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/#\/history$/);
  await expect(rows(page)).toHaveCount(4);
  await expect(toast(page)).toContainText('Deleted 1 game');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(toast(page)).toHaveCount(0);
  await page.goto(`./#/history/${id}`);
  await expect(page.getByRole('button', { name: 'Delete game' })).toBeVisible();
});

test('bulk delete: Select, Select all under a filter, Delete (N) with one confirm, then Undo', async ({ page }) => {
  await openApp(page, '#/history', HISTORY);
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'All players' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Riley' }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const bar = page.getByRole('toolbar', { name: 'Selected games' });
  await expect(bar.getByRole('button', { name: 'Delete (0)' })).toBeDisabled();
  // Tapping a game checks it instead of opening it.
  await page.getByRole('checkbox').first().click();
  await expect(page.getByRole('checkbox').first()).toHaveAttribute('aria-checked', 'true');
  await expect(page).toHaveURL(/#\/history$/);
  await bar.getByRole('button', { name: 'Select all' }).click();
  await expect(bar.getByRole('button', { name: 'Delete (2)' })).toBeEnabled();
  await expectLayoutClean(page);
  await bar.getByRole('button', { name: 'Delete (2)' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete 2 games?' });
  await expect(dialog).toContainText("They'll be removed from History and Stats.");
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(toast(page)).toContainText('Deleted 2 games');
  // Only Riley's two games went: the other three stay. Riley has no games left, so the filter clears.
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole('toolbar', { name: 'Filters' }).getByRole('button', { name: 'All players' })).toBeVisible();
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(5);
});

test('the Undo toast goes after about 5 s; the delete stays', async ({ page }) => {
  await openApp(page, '#/history', HISTORY);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox').first().click();
  await page.getByRole('button', { name: 'Delete (1)' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(toast(page)).toBeVisible();
  await page.waitForTimeout(4000);
  await expect(toast(page)).toBeVisible();
  await expect(toast(page)).toHaveCount(0, { timeout: 2500 });
  await expect(rows(page)).toHaveCount(4);
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
});
