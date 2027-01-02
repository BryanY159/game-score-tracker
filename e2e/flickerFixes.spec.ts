import { test } from '@playwright/test';
import { play } from './helpers/stressPlay';

/**
 * 2027-01-02 flicker fixes: each loop the stress test found, replayed from its seed up to past the
 * step that failed. 375×667, Chromium (the project's size).
 */
test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });

test('the Resolving slot beside the hand: its card no longer sizes from the hand it narrows (seed 4082658677, step 6)', async ({ page }) => {
  test.setTimeout(3 * 60_000);
  await play(page, 4082658677, 2, 'ends', 12);
});

test('the Resolving slot above the hand in a stacked area: the same loop, top to bottom (seed 1792186341, step 6)', async ({ page }) => {
  test.setTimeout(3 * 60_000);
  await play(page, 1792186341, 3, 'strips', 12);
});
