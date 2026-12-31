import type { Locator } from '@playwright/test';

/**
 * Picking a player is a hold (2026-12-31): press the middle of the target area for 0.7 s, past the
 * 0.6 s pick. `ms` under 0.6 s lets go early, which cancels.
 */
export async function holdOn(target: Locator, ms = 700) {
  const page = target.page();
  await target.waitFor();
  const b = (await target.boundingBox())!;
  // Off the label pill, so the press lands on the area itself.
  await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height - 8, b.height / 2 + 40));
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
