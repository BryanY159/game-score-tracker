import { expect, test } from '@playwright/test';
import { openApp } from './helpers/app';

test('the Home settings button is a gear, still named "Settings", 44 pt, and opens Settings', async ({ page }) => {
  await openApp(page, '#/');
  const btn = page.getByRole('button', { name: 'Settings', exact: true });
  await expect(btn).toBeVisible();
  // The gear's outline path (Tabler "settings"), not the old sun-like rays.
  await expect(btn.locator('svg path')).toHaveAttribute('d', /^M10\.325 4\.317/);
  await expect(btn.locator('svg')).toHaveAttribute('stroke', 'currentColor');
  const box = (await btn.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await btn.click();
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});
