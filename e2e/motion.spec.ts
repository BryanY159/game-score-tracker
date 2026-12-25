import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { openKeypad } from './helpers/flip7';
import { FLIP7_DONE, FLIP7_LEAD } from './fixtures/flip7';
import { TTR_BEFORE_FINAL } from './fixtures/ticketToRide';
import { MONOPOLY_MID } from './fixtures/monopoly';
import { PARCHEESI_MID } from './fixtures/parcheesi';

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
const celebration = (page: Page) => page.locator('[data-celebration]');
const keypad = (page: Page) => page.getByRole('group', { name: /score keypad$/ });
const digits = async (page: Page, v: string) => {
  for (const d of v) await keypad(page).getByRole('button', { name: d, exact: true }).click();
};

/** Each FR-19 moment, run with motion on and with Reduce Motion on. */
for (const motion of ['no-preference', 'reduce'] as const) {
  test.describe(`motion: ${motion}`, () => {
    test.use({ reducedMotion: motion });
    const animated = motion === 'no-preference';
    const expectMotion = async (page: Page) => {
      if (animated) expect(await running(page)).toBeGreaterThan(0);
      else expect(await running(page)).toBe(0); // AC-3: nothing moves
    };

    test('Flip 7, the lead change crown, count-up totals, rows stay in seat order (AC-1, AC-2, FR-8 AC-14)', async ({ page }) => {
      await openApp(page, `#/play/${FLIP7_LEAD.matches[0]!.id}`, FLIP7_LEAD);
      const rows = page.locator('[id^="flip7-row-"]');
      await expect(rows.first()).toContainText('Alex'); // seat order: Alex, then Sam
      await expect(rows.first().getByRole('img', { name: 'Leader' })).toBeVisible(); // Alex leads after round 1: 1st with the crown

      // Alex busts; Sam's score is typed with Flip 7!
      await page.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Bust' }).click();
      await openKeypad(page, 'Sam');
      await digits(page, '35');
      await keypad(page).getByRole('button', { name: 'Flip 7!' }).click();
      await expect(celebration(page)).toHaveAttribute('data-celebration', 'flip7');
      await expect(celebration(page)).toContainText('Flip 7! Sam +15');
      await expectMotion(page);

      await page.getByRole('button', { name: 'Confirm round' }).click();
      // Sam 90 + 50 = 140 passes Alex's 100: new leader and crown, but the rows don't move.
      await expect(celebration(page)).toHaveAttribute('data-celebration', 'leadChange');
      await expect(celebration(page)).toContainText('Sam takes the lead');
      await expectMotion(page);
      await expect(page.getByLabel('Sam total')).toHaveText('140');
      await expect(rows.first()).toContainText('Alex'); // still seat order
      await expect(rows.nth(1).getByRole('img', { name: 'Leader' })).toBeVisible(); // Sam's badge: 1st with the crown
      await expect(rows.nth(1).locator('[data-badge]')).toHaveText('1st');
      await expect(rows.first().locator('[data-badge]')).toHaveText('2nd');
    });

    test('the Ticket to Ride final round (AC-2)', async ({ page }) => {
      await openApp(page, `#/play/${TTR_BEFORE_FINAL.matches[0]!.id}`, TTR_BEFORE_FINAL);
      await page.getByRole('button', { name: 'Claim a 1-route' }).click();
      await expect(celebration(page)).toHaveAttribute('data-celebration', 'finalRound');
      await expectMotion(page);
    });

    test('a Monopoly bankruptcy (AC-2)', async ({ page }) => {
      await openApp(page, `#/play/${MONOPOLY_MID.matches[0]!.id}`, MONOPOLY_MID);
      await page.getByRole('listitem').filter({ hasText: 'Riley' }).getByRole('button', { name: 'Bankrupt' }).click();
      await expect(celebration(page)).toContainText('Riley is bankrupt');
      await expectMotion(page);
    });

    test('all four Parcheesi pawns home (AC-2)', async ({ page }) => {
      await openApp(page, `#/play/${PARCHEESI_MID.matches[0]!.id}`, PARCHEESI_MID);
      await page.getByRole('button', { name: 'More pawns home for Alex' }).click(); // 3 → 4
      await expect(celebration(page)).toContainText('Alex: all 4 pawns home!');
      await expectMotion(page);
    });

    test('the animated podium (FR-12 AC-1)', async ({ page }) => {
      await openApp(page, `#/play/${FLIP7_DONE.matches[0]!.id}/results`, FLIP7_DONE);
      await expect(page.getByRole('heading', { name: 'Jordan wins' })).toBeVisible();
      await expectMotion(page);
    });
  });
}
