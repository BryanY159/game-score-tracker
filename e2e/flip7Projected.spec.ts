import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { pickForCards, playerPill } from './helpers/flip7';
import { PROJ_BRUTAL, PROJ_EIGHT, PROJ_TWO } from './fixtures/flip7';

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
