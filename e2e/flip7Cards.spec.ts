import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { pickForCards } from './helpers/flip7';
import { FLIP7_CARDS, FLIP7_FLIPMAS } from './fixtures/flip7';

/** FR-8 AC-10 and AC-13: the special Zero in every edition, and the Flipmas grid. */

const box = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).boundingBox().then((b) => b!);

async function zeroIsSpecial(page: Page) {
  const look = await page.getByRole('button', { name: 'Card 0', exact: true }).evaluate((b) => ({
    special: b.hasAttribute('data-special'),
    border: getComputedStyle(b).borderTopColor,
    stripes: getComputedStyle(b.querySelector('span')!).backgroundImage,
  }));
  expect(look.special).toBe(true);
  expect(look.border).toBe('rgb(202, 138, 4)');
  expect(look.stripes).toContain('repeating-linear-gradient');
}

test('Classic: the 0 has the striped style, and still scores as a normal 0', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS);
  await pickForCards(page, 'Alex');
  await zeroIsSpecial(page);
  const group = page.getByRole('group', { name: "Alex's cards" });
  await group.getByRole('button', { name: 'Clear' }).click();
  await group.getByRole('button', { name: 'Card 5', exact: true }).click();
  await group.getByRole('button', { name: 'Card 0', exact: true }).click();
  await expect(group.getByRole('button', { name: 'Card 0', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Round sum')).toHaveText('(5+0) =5');
  // Classic modifiers: one row of six, unchanged.
  const tops = await Promise.all(['+2', '+4', '+6', '+8', '+10', '×2'].map(async (m) => (await box(page, m)).y));
  expect(new Set(tops).size).toBe(1);
});

test('Flipmas: special 0; the Gift Card fills row 3 after the last number in both orders; modifiers in one row of six', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_FLIPMAS.matches[0]!.id}`, FLIP7_FLIPMAS);
  await pickForCards(page, 'Alex');
  await zeroIsSpecial(page);
  const gift = page.getByRole('button', { name: 'Gift Card +10' });
  for (const [last, toggle] of [
    ['Card 12', 'Cards 0 to 12. Tap to show 12 to 0.'],
    ['Card 0', 'Cards 12 to 0. Tap to show 0 to 12.'],
  ] as const) {
    const g = await gift.boundingBox();
    const l = await box(page, last);
    const c = await box(page, 'Card 1');
    expect(Math.abs(g!.y - l.y)).toBeLessThan(2); // same row as the last number tile
    expect(g!.x).toBeGreaterThan(l.x + l.width); // right after it
    expect(g!.width).toBeGreaterThan(c.width * 2); // spans two columns
    expect(g!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: toggle }).click();
  }
  // Toggles, with the ring and ✓ state.
  await gift.click();
  await expect(gift).toHaveAttribute('aria-pressed', 'true');
  await gift.click();
  await expect(gift).toHaveAttribute('aria-pressed', 'false');
  // One row of six modifiers, below the number grid.
  const mods = await Promise.all(['+2', '+4', '+6', '+8', '+10', '×2'].map((m) => box(page, m)));
  expect(new Set(mods.map((b) => b.y)).size).toBe(1);
  expect(mods[0]!.y).toBeGreaterThan((await gift.boundingBox())!.y);
  for (const b of mods) expect(b.width).toBeGreaterThanOrEqual(44);
});
