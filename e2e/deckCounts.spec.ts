import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { DECKS, NUMBERS } from './fixtures/decks';

/**
 * FR-21 AC-5 (2027-01-02): deck editor counts. Tap the count to type it; + and − are scroll-safe
 * (a tap only when the finger lifts where it started, never during or just after a scroll); hold to
 * repeat starts after a short, still hold. Synthetic decks only.
 */
const total = (page: Page) => page.getByTestId('deck-total');
const count = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^\\d+ ${label} cards, tap to type$`) });
const more = (page: Page, label: string) => page.getByRole('button', { name: `More ${label} cards`, exact: true });

async function open(page: Page) {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, DECKS);
  await expect(total(page)).toHaveText('26 cards');
}

test('tap the count to type it: the numeric keypad, the value selected, saved on Done or blur, clamped', async ({ page }) => {
  await open(page);
  await count(page, '3').click();
  const input = page.getByRole('textbox', { name: 'Number of 3 cards' });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('inputmode', 'numeric');
  expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value])).toEqual([0, 1, '2']);
  // Typing replaces the selected value; Done (Enter) saves.
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect(count(page, '3')).toHaveAccessibleName('7 3 cards, tap to type');
  await expect(total(page)).toHaveText('31 cards');
  // Blur saves too.
  await count(page, '4').click();
  await page.keyboard.type('0');
  await page.getByTestId('deck-total').click();
  await expect(count(page, '4')).toHaveAccessibleName('0 4 cards, tap to type');
  // Only digits, at most two: 99 is the most.
  await count(page, '5').click();
  await page.keyboard.type('-123');
  await expect(page.getByRole('textbox', { name: 'Number of 5 cards' })).toHaveValue('12');
  await page.keyboard.press('Enter');
  await expect(count(page, '5')).toHaveAccessibleName('12 5 cards, tap to type');
  // Emptied: no change.
  await count(page, '6').click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await expect(count(page, '6')).toHaveAccessibleName('2 6 cards, tap to type');
  await expectLayoutClean(page);
});

test('+ steps only when the finger lifts without moving', async ({ page }) => {
  await open(page);
  const b = (await more(page, '2').boundingBox())!;
  // A press that slides away (the start of a scroll) does nothing.
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await expect(count(page, '2')).toHaveAccessibleName('2 2 cards, tap to type');
  // Nothing on the press itself: the step comes when the finger lifts.
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await expect(count(page, '2')).toHaveAccessibleName('2 2 cards, tap to type');
  await page.mouse.up();
  await expect(count(page, '2')).toHaveAccessibleName('3 2 cards, tap to type');
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });
  test('a scroll that starts on a stepper doesn’t change it; a tap right after a scroll is ignored', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'touch scroll gestures need Chromium’s DevTools protocol');
    await open(page);
    const b = (await more(page, '1').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const before = await page.evaluate(() => {
      const el = document.scrollingElement!;
      return el.scrollTop;
    });
    // A touch drag upward that starts on the + button: the list scrolls, the count stays.
    const x = Math.round(b.x + b.width / 2);
    const y0 = Math.round(b.y + b.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - i * 20 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop)).toBeGreaterThan(before);
    await expect(count(page, '1')).toHaveAccessibleName('2 1 cards, tap to type');
    // A tap right as the list scrolls is ignored…
    const m = more(page, '9');
    await m.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const c = (await m.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.wheel(0, 2);
    await page.waitForTimeout(30);
    await page.mouse.down();
    await page.mouse.up();
    await expect(count(page, '9')).toHaveAccessibleName('2 9 cards, tap to type');
    // …and a moment later, a tap works.
    await page.waitForTimeout(400);
    const d = (await m.boundingBox())!;
    await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2);
    await expect(count(page, '9')).toHaveAccessibleName('3 9 cards, tap to type');
  });
});

test('hold to repeat: after a short, still hold; a tap steps exactly once', async ({ page }) => {
  await open(page);
  const b = (await more(page, '0').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
  const held = Number((await count(page, '0').getAttribute('aria-label'))!.split(' ')[0]);
  expect(held).toBeGreaterThan(5);
  // It stops when the finger lifts.
  await page.waitForTimeout(300);
  expect(Number((await count(page, '0').getAttribute('aria-label'))!.split(' ')[0])).toBe(held);
  // A tap: exactly one.
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(count(page, '0')).toHaveAccessibleName(`${held + 1} 0 cards, tap to type`);
  // The keyboard still works.
  await more(page, '0').focus();
  await page.keyboard.press('Enter');
  await expect(count(page, '0')).toHaveAccessibleName(`${held + 2} 0 cards, tap to type`);
});
