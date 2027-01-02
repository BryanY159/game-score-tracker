import { expect, test } from '@playwright/test';
import { play } from './helpers/stressPlay';
import { holdOn } from './helpers/hold';
import { openApp } from './helpers/app';
import { installFlickerWatch, watched } from './helpers/flicker';
import { emptyPoint, seatTable } from './fixtures/table';
import { LONG_NAMES } from './fixtures/stress';
import { autoDeck, rulesSession } from './fixtures/rulesTable';
import type { RulesAction } from '../src/domain/decks/rules/engine';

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

test.describe('390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('a status change no longer switches a long-named area between stacked and row (CI seed 619617290, step 9)', async ({ page }) => {
    // Auto-resolve (M39): while an automatic card pick shows, the choice waiting after it is hidden,
    // so Alexandria's status goes Pick a player → Your turn → Pick a player. The stacked/row choice
    // measured the status shown, so it switched twice; it now allows for the widest status.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await installFlickerWatch(page);
    const d = autoDeck();
    await openApp(page, '#/decks', { decks: [d] });
    // Alexandria 2, Bartholomew 5, Christopherson 6, Alexandria 3, Bartholomew 4; Christopherson's
    // Hop skips Bartholomew. Then Alexandria draws Swap; Christopherson holds a single card.
    const s = rulesSession(3, d, {
      layout: 'strips',
      order: ['n2', 'n5', 'n6', 'n3', 'n4', 'hp', 'sw'],
      actions: (ids) => [...[0, 1, 2, 0, 1, 2].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })), { type: 'choose', by: ids[2]!, player: ids[1]! }],
    });
    await seatTable(page, { ...s, players: s.players.map((p, i) => ({ ...p, name: LONG_NAMES[i]!.name })) });
    const alex = page.locator('[data-area="Alexandria"]');
    await expect(alex.locator('[data-status]')).toHaveText('Your turn');
    const pt = await emptyPoint(alex);
    await page.mouse.click(pt.x, pt.y);
    await expect(alex.locator('[data-resolving-step]')).toHaveText('Hold a player');
    const problem = await watched(page, () => holdOn(page.getByRole('button', { name: 'Christopherson: Hold to swap' })), 2300);
    await expect(alex.locator('[data-resolving-step]')).toHaveText('Hold another player');
    expect(problem).toBeNull();
  });
});
