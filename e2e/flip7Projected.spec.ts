import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { pickForCards, playerPill } from './helpers/flip7';
import { CHOICE_THREE, PILL_LONG_NAME, PILL_MIX_THREE, PILL_MIX_TWO, PROJ_BRUTAL, PROJ_EIGHT, PROJ_TWO } from './fixtures/flip7';

/** FR-8 AC-17: projected totals on the pills, the "138 → 169" marker; AC-7: the card panel header. */

const total = (page: Page, name: string) => page.getByLabel(`${name} total`);
const marker = (page: Page, name: string) => playerPill(page, name).locator('[data-marker]:not([data-probe])');
const cards = (page: Page, name: string) => page.getByRole('group', { name: `${name}'s cards` });
const card = (page: Page, name: string, n: number) => cards(page, name).getByRole('button', { name: `Card ${n}`, exact: true });

test('toggling cards updates the projected total and the "138 →" marker; clearing removes it; Confirm banks it', async ({ page }) => {
  await openApp(page, `#/play/${PROJ_TWO.matches[0]!.id}`, PROJ_TWO);
  await expect(total(page, 'Alex')).toHaveText('169');
  await expect(marker(page, 'Alex')).toHaveText('138 →');
  await expect(playerPill(page, 'Alex')).toHaveAccessibleName('Alex, total 138, 169 with this round, 1st');
  // Nothing entered: the total as is, no marker.
  await expect(total(page, 'Sam')).toHaveText('122');
  await expect(marker(page, 'Sam')).toHaveCount(0);
  await expect(playerPill(page, 'Sam')).toHaveAccessibleName('Sam, total 122, 2nd');
  // Live as cards are toggled.
  await pickForCards(page, 'Alex');
  await card(page, 'Alex', 12).click();
  await expect(total(page, 'Alex')).toHaveText('157');
  await expect(marker(page, 'Alex')).toHaveText('138 →');
  await cards(page, 'Alex').getByRole('button', { name: 'Clear' }).click();
  await expect(total(page, 'Alex')).toHaveText('138');
  await expect(marker(page, 'Alex')).toHaveCount(0);
  await card(page, 'Alex', 9).click();
  await expect(total(page, 'Alex')).toHaveText('147');
  // A bust adds 0: no marker.
  await cards(page, 'Alex').getByRole('button', { name: 'Next player' }).click();
  await cards(page, 'Sam').getByRole('button', { name: 'Bust' }).click();
  await expect(total(page, 'Sam')).toHaveText('122');
  await expect(marker(page, 'Sam')).toHaveCount(0);
  // Confirm round: the projected total becomes the banked total, and the marker goes.
  await page.getByRole('button', { name: 'Confirm round' }).click();
  await expect(page.getByText('Round 4', { exact: true })).toBeVisible();
  await expect(total(page, 'Alex')).toHaveText('147');
  await expect(marker(page, 'Alex')).toHaveCount(0);
  await expect(playerPill(page, 'Alex')).toHaveAccessibleName('Alex, total 147, 1st');
});

test('rank badges and the crown re-order by projected totals mid-round', async ({ page }) => {
  await openApp(page, `#/play/${PROJ_TWO.matches[0]!.id}`, PROJ_TWO);
  const crown = (name: string) => playerPill(page, name).getByRole('img', { name: 'Leader' });
  await expect(crown('Alex')).toBeVisible();
  await pickForCards(page, 'Sam');
  for (const n of [8, 9, 10, 11, 12]) await card(page, 'Sam', n).click(); // 122 + 50 = 172 passes Alex's 169
  await expect(total(page, 'Sam')).toHaveText('172');
  await expect(crown('Sam')).toBeVisible();
  await expect(crown('Alex')).toHaveCount(0);
  await expect(playerPill(page, 'Sam')).toHaveAccessibleName('Sam, total 122, 172 with this round, 1st');
  await expect(playerPill(page, 'Alex')).toHaveAccessibleName('Alex, total 138, 169 with this round, 2nd');
  await card(page, 'Sam', 12).click(); // back to 160
  await expect(crown('Alex')).toBeVisible();
});

test('Brutal: a received −15 counts, and totals go below 0 with a real minus sign', async ({ page }) => {
  await openApp(page, `#/play/${PROJ_BRUTAL.matches[0]!.id}`, PROJ_BRUTAL);
  await expect(total(page, 'Alex')).toHaveText('−7');
  await expect(marker(page, 'Alex')).toHaveText('5 →');
  await expect(total(page, 'Sam')).toHaveText('68'); // 40 + 28, the +15 given away
  await expect(marker(page, 'Sam')).toHaveText('40 →');
});

test('the card panel header: no name, the order pill at the left edge, the sum on the right', async ({ page }) => {
  await openApp(page, `#/play/${PROJ_TWO.matches[0]!.id}`, PROJ_TWO);
  await pickForCards(page, 'Alex');
  const group = cards(page, 'Alex');
  await expect(group).toBeVisible();
  await expect(group.getByText("Alex's cards")).toHaveCount(0);
  const order = group.getByRole('button', { name: /^Cards 0 to 12/ });
  const sum = group.getByLabel('Round sum');
  await expect(sum).toHaveText('(1+8+10+12) =31');
  const [g, o, s] = await Promise.all([group.boundingBox(), order.locator('span').first().boundingBox(), sum.boundingBox()]);
  expect(o!.x - g!.x).toBeLessThanOrEqual(13); // the panel's 12 pt padding
  expect(Math.abs(o!.y + o!.height / 2 - (s!.y + s!.height / 2))).toBeLessThan(3); // one line
  expect(g!.x + g!.width - (s!.x + s!.width)).toBeLessThanOrEqual(13);
});

test.describe('375×667', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('8 players: a 3-digit round drops the small "→" for that pill only; nothing wraps or clips', async ({ page }) => {
    await openApp(page, `#/play/${PROJ_EIGHT.matches[0]!.id}`, PROJ_EIGHT);
    await expect(total(page, 'Drew')).toHaveText('291'); // 150 + 141
    await expect(marker(page, 'Drew')).toHaveCount(0);
    await expect(playerPill(page, 'Drew')).toHaveAccessibleName(/^Drew, total 150, 291 with this round/);
    for (const [name, m, t] of [
      ['Alex', '55 →', '65'],
      ['Riley', '40 →', '70'],
      ['Morgan', '33 →', '35'],
    ] as const) {
      await expect(marker(page, name)).toHaveText(m);
      await expect(total(page, name)).toHaveText(t);
    }
    for (const name of ['Sam', 'Jordan', 'Casey', 'Christopher Alexander']) await expect(marker(page, name)).toHaveCount(0);
    // Chip and total stay inside each pill, at full size.
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[id^="flip7-row-"] button')].flatMap((b) => {
        const box = b.getBoundingClientRect();
        return [...b.querySelectorAll<HTMLElement>('[data-round-chip], [data-value], [data-marker]:not([data-probe])')]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.left < box.left - 0.5 || r.right > box.right + 0.5 || e.scrollWidth > e.clientWidth + 1;
          })
          .map((e) => `${b.getAttribute('aria-label')}: ${e.textContent}`);
      }),
    );
    expect(clipped).toEqual([]);
    const sizes = await page.locator('[id^="flip7-row-"] [data-value]').evaluateAll((es) => [...new Set(es.map((e) => getComputedStyle(e).fontSize))]);
    expect(sizes).toEqual(['21px']);
    await expectLayoutClean(page);
  });
});

// One-column layout (2–3 players): the round chip under the name, left-aligned, in the same place on every
// row; the badge above the total on the right, "138 →" on the big total's baseline (2026-12-27).
const chipCenters = (page: Page) =>
  page.locator('[id^="flip7-row-"] [data-round-chip]').evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().x)));
/** Space under each big total inside its pill: from the digits' baseline (no descenders) and from its line box. */
const spaceBelow = (page: Page) =>
  page.locator('[id^="flip7-row-"] button[aria-pressed]').evaluateAll((pills) =>
    pills.map((p) => {
      const big = p.querySelector<HTMLElement>('[data-value]')!;
      const z = document.createElement('span');
      z.style.cssText = 'display:inline-block;width:0;height:0';
      big.appendChild(z);
      const baseline = z.getBoundingClientRect().bottom;
      z.remove();
      const bottom = p.getBoundingClientRect().bottom;
      return { baseline: bottom - baseline, box: bottom - p.querySelector<HTMLElement>('[data-total-line]')!.getBoundingClientRect().bottom };
    }),
  );
const baselines = (page: Page) =>
  page.locator('[data-total-area]').evaluateAll((areas) =>
    areas.flatMap((a) => {
      const m = a.querySelector<HTMLElement>('[data-marker]:not([data-probe])');
      if (!m) return [];
      // A zero-size inline-block sits on its line's baseline.
      const at = (el: HTMLElement) => { const z = document.createElement('span'); z.style.cssText = 'display:inline-block;width:0;height:0'; el.appendChild(z); const y = z.getBoundingClientRect().bottom; z.remove(); return y; };
      return [Math.abs(at(m) - at(a.querySelector<HTMLElement>('[data-value]')!))];
    }),
  );

test.describe('one column, 375×667', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  test('fit: a long name drops the small "→" first, and is kept whole; the chip and big total stay whole', async ({ page }) => {
    await openApp(page, `#/play/${PILL_LONG_NAME.matches[0]!.id}`, PILL_LONG_NAME);
    await expect(page.getByLabel('Christopher Alexander total')).toHaveText(/−\d+/);
    const pill = playerPill(page, 'Christopher Alexander');
    await expect(pill.locator('[data-marker]:not([data-probe])')).toHaveCount(0);
    // With the marker gone, the whole name fits: the name only truncates when it alone doesn't.
    expect(await pill.locator('[data-name]').evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    await expect(pill.locator('[data-round-chip]')).toHaveText('−10');
    await expectLayoutClean(page);
  });
});

for (const vp of [{ width: 375, height: 667 }, { width: 390, height: 844 }, { width: 1180, height: 820 }])
  test.describe(`one column at ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: vp });
    test('round chips line up on every row, with and without markers; the badge sits above the total; the marker shares its baseline', async ({ page }) => {
      for (const seed of [PROJ_TWO, PROJ_BRUTAL, CHOICE_THREE, PILL_MIX_TWO, PILL_MIX_THREE]) {
        await openApp(page, `#/play/${seed.matches[0]!.id}`, seed);
        await expect(page.locator('[id^="flip7-row-"] [data-round-chip]')).toHaveCount(seed.matchPlayers.length);
        await expect(page.locator('[data-layout="grid"]')).toHaveCount(0);
        const c = await chipCenters(page);
        expect(c.length).toBeGreaterThan(1);
        expect(new Set(c).size, `chips at ${c}`).toBe(1);
        for (const d of await baselines(page)) expect(d).toBeLessThan(0.6);
        // Badges: in the total area, right-aligned, above the big total; not next to the name.
        const placed = await page.locator('[data-total-area]').evaluateAll((areas) =>
          areas.map((a) => {
            const b = a.querySelector('[data-badge]');
            if (!b) return 'none';
            const [ar, br, tr] = [a.getBoundingClientRect(), b.getBoundingClientRect(), a.querySelector('[data-value]')!.getBoundingClientRect()];
            return Math.abs(ar.right - br.right) < 0.6 && br.bottom <= tr.top + 2 ? 'ok' : `off ${br.right}/${ar.right} ${br.bottom}/${tr.top}`;
          }),
        );
        expect(placed.filter((p) => p !== 'none' && p !== 'ok')).toEqual([]);
        expect(await page.locator('[data-name-col] [data-badge]').count()).toBe(0);
        // The chip sits under the name, left-aligned with it.
        const under = await page.locator('[data-name-col]').evaluateAll((cols) =>
          cols.map((c) => {
            const [n, ch] = [c.querySelector('[data-name]')!.getBoundingClientRect(), c.querySelector('[data-round-chip]')!.getBoundingClientRect()];
            return Math.abs(n.x - ch.x) < 0.6 && ch.top >= n.bottom - 0.5;
          }),
        );
        expect(under.every(Boolean), `chip under name: ${under}`).toBe(true);
        // The big number keeps clear of the pill's bottom edge: at least 8 pt under the digits.
        for (const d of await spaceBelow(page)) {
          expect(d.baseline).toBeGreaterThanOrEqual(8);
          expect(d.box).toBeGreaterThanOrEqual(4);
        }
      }
      // Toggling a marker on and off doesn't move the chips.
      await openApp(page, `#/play/${PROJ_TWO.matches[0]!.id}`, PROJ_TWO);
      await expect(page.locator('[id^="flip7-row-"] [data-round-chip]')).toHaveCount(2);
      const before = await chipCenters(page);
      await pickForCards(page, 'Alex');
      await cards(page, 'Alex').getByRole('button', { name: 'Clear' }).click();
      await expect(marker(page, 'Alex')).toHaveCount(0);
      expect(await chipCenters(page)).toEqual(before);
      await card(page, 'Alex', 12).click();
      await expect(marker(page, 'Alex')).toHaveText('138 →');
      expect(await chipCenters(page)).toEqual(before);
      await expect(playerPill(page, 'Alex').getByRole('img', { name: 'Leader' })).toBeVisible();
      await expectLayoutClean(page);
    });
  });
