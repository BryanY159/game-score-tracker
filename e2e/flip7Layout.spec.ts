import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { FLIP7_EIGHT, FLIP7_FLIPMAS, FLIP7_MID, FLIP7_SIX, FLIP7_THREE } from './fixtures/flip7';

/** FR-8 AC-14: seat order, rank badges, two columns for 4+ players, no scrolling on a 390×844 iPhone. */

type Fixture = typeof FLIP7_MID;
const names = (f: Fixture) => [...f.matchPlayers].sort((a, b) => a.seatOrder - b.seatOrder).map((mp) => f.players.find((p) => p.id === mp.playerId)!.name);

/** Page and player list: scroll height equals client height (nothing to scroll). */
async function scrolls(page: Page) {
  await expect(page.getByTestId('flip7-list')).toBeVisible();
  return page.evaluate(() => {
    const doc = document.scrollingElement!;
    const list = document.querySelector<HTMLElement>('[data-testid="flip7-list"]')!;
    return { page: doc.scrollHeight - doc.clientHeight, list: list.scrollHeight - list.clientHeight };
  });
}

/** Tile names in reading order (top to bottom, then left to right), and the column count. */
async function grid(page: Page) {
  await expect(page.locator('[id^="flip7-row-"]').first()).toBeVisible();
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll<HTMLElement>('[id^="flip7-row-"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.querySelector('[data-user-text]')!.textContent!, top: Math.round(r.top), left: Math.round(r.left) };
    });
    tiles.sort((a, b) => a.top - b.top || a.left - b.left);
    return { order: tiles.map((t) => t.name), columns: new Set(tiles.map((t) => t.left)).size };
  });
}

test.describe('390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('3 players: one column, and the list does not scroll', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_THREE.matches[0]!.id}`, FLIP7_THREE);
    await expect(page.locator('[data-layout="grid"]')).toHaveCount(0);
    expect(await scrolls(page)).toEqual({ page: 0, list: 0 });
  });

  for (const [n, f] of [
    [4, FLIP7_MID],
    [6, FLIP7_SIX],
    [8, FLIP7_EIGHT],
  ] as const) {
    test(`${n} players: two columns in seat order, left to right then down, and no scrolling anywhere`, async ({ page }) => {
      await openApp(page, `#/play/${f.matches[0]!.id}`, f);
      await expect(page.locator('[data-layout="grid"]')).toBeVisible();
      const g = await grid(page);
      expect(g.columns).toBe(2);
      expect(g.order).toEqual(names(f));
      expect(await scrolls(page)).toEqual({ page: 0, list: 0 });
      // Every control stays at least 44 pt tall.
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.getAttribute('aria-label') ?? b.textContent),
      );
      expect(small).toEqual([]);
    });
  }

  test('seat order never changes; rank badges follow projected totals mid-round, and Confirm keeps them (FR-8 AC-17)', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
    const badges = () => page.locator('[id^="flip7-row-"] [data-badge]').allInnerTexts();
    // Banked: Alex 212 (to 250, −38), Sam 176 (−24), Jordan 127 (−73), Riley 141 (−59): 2nd, 1st, 4th, 3rd.
    // Projected with this round's draft: Alex 243 (−7), Sam 176 (−24), Jordan 185 (−15), Riley 164 (−36).
    expect((await grid(page)).order).toEqual(['Alex', 'Sam', 'Jordan', 'Riley']);
    expect(await badges()).toEqual(['1st', '3rd', '2nd', '4th']);
    await page.getByRole('button', { name: 'Confirm round' }).click();
    await expect(page.getByText('Round 7', { exact: true })).toBeVisible();
    expect(await badges()).toEqual(['1st', '3rd', '2nd', '4th']);
    expect((await grid(page)).order).toEqual(['Alex', 'Sam', 'Jordan', 'Riley']);
  });

  test('tapping a pill selects that player for the card selector (no keypad)', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
    const jordan = page.getByRole('button', { name: /^Jordan, total 127, 185 with this round/ });
    await jordan.click();
    await expect(page.getByRole('group', { name: "Jordan's cards" })).toBeVisible();
    await expect(page.getByRole('group', { name: /score keypad$/ })).toHaveCount(0);
    await expect(jordan).toHaveAttribute('aria-pressed', 'true');
  });

  test('the Gift Card layout fits in a Flipmas game', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_FLIPMAS.matches[0]!.id}`, FLIP7_FLIPMAS);
    await page.getByRole('button', { name: /^Alex, total / }).click();
    await expect(page.getByRole('button', { name: 'Gift Card +10' })).toBeVisible();
    expect(await scrolls(page)).toEqual({ page: 0, list: 0 });
  });
});

test.describe('375×667', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('8 players: only the list scrolls, and Next player brings the next player into view', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_EIGHT.matches[0]!.id}`, FLIP7_EIGHT);
    expect((await scrolls(page)).page).toBe(0); // the panel and toolbar stay put
    expect((await scrolls(page)).list).toBeGreaterThan(0);
    const list = page.getByTestId('flip7-list');
    const order = names(FLIP7_EIGHT);
    for (let i = 1; i < order.length; i++) {
      await page.getByRole('button', { name: 'Next player' }).click();
      const tile = page.getByRole('button', { name: new RegExp(`^${order[i]}, total `) });
      await expect(tile).toHaveAttribute('aria-pressed', 'true');
      // Fully visible inside the list, above the fixed card panel.
      await expect
        .poll(async () => {
          const [t, l] = await Promise.all([tile.boundingBox(), list.boundingBox()]);
          return t!.y >= l!.y - 1 && t!.y + t!.height <= l!.y + l!.height + 1;
        })
        .toBe(true);
    }
  });
});

test.describe('375×667, 3 players', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  test('the list does not scroll, even with the strip showing', async ({ page }) => {
    const { FLIP7_THREE_NEAR } = await import('./fixtures/flip7');
    for (const f of [FLIP7_THREE, FLIP7_THREE_NEAR]) {
      await openApp(page, `#/play/${f.matches[0]!.id}`, f);
      expect(await scrolls(page)).toEqual({ page: 0, list: 0 });
    }
    await expect(page.getByRole('status').filter({ hasText: 'more to beat Alex' })).toBeVisible();
  });
});
