import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { pickForCards, playerPill } from './helpers/flip7';
import { CHOICE_EIGHT, CHOICE_THREE, CHOICE_TWO_FLIPS } from './fixtures/flip7';

/** FR-8 AC-16 (changed 2026-12-27): Brutal Mode's Flip 7 choice at Confirm round, with live standings. */

const sheetOf = (page: Page, name: string) => page.getByRole('dialog', { name: `${name} flipped 7!` });
const standings = (page: Page, name: string) =>
  sheetOf(page, name)
    .getByRole('list', { name: 'Standings after this round' })
    .getByRole('listitem')
    .evaluateAll((li) => li.map((l) => [l.getAttribute('data-player'), l.querySelector('[data-total]')!.textContent, l.querySelector('[data-delta]')!.textContent]));
const status = (page: Page, name: string) => sheetOf(page, name).locator('[data-choice-status]');
const confirmBtn = (page: Page, name: string) => sheetOf(page, name).getByRole('button', { name: /confirm round$|^Pick an option$/ });

test('Confirm round opens the choice; +15 then −15 re-sort the standings with ▲/▼; confirming saves it and confirms the round', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_THREE.matches[0]!.id}`, CHOICE_THREE);
  // Pending: the badge, and no bonus in the projected total.
  await expect(playerPill(page, 'Alex').locator('[data-badge]')).toHaveText('Flip 7 · choose');
  await expect(page.getByLabel('Alex total')).toHaveText('138'); // 110 + 28
  await expect(sheetOf(page, 'Alex')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm round' }).click();
  const sheet = sheetOf(page, 'Alex');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Pick one to see the standings after this round')).toBeVisible();
  const labels = () => sheet.getByRole('group', { name: 'Flip 7 options' }).getByRole('button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') ?? x.textContent));
  expect(await labels()).toEqual(['+15 Alex', '−15 Jordan', '−15 Sam']);
  await expect(confirmBtn(page, 'Alex')).toBeDisabled();
  // Nothing picked: no bonus or penalty.
  expect(await standings(page, 'Alex')).toEqual([
    ['Alex', '138', ''],
    ['Jordan', '75', ''],
    ['Sam', '−5', ''],
  ]);
  await expect(status(page, 'Alex')).toHaveText('Game continues · no one reaches 200');
  await expect(sheet.getByRole('listitem').first()).toHaveAccessibleName('1st, Alex (you), 138');
  // +15 Alex.
  await sheet.getByRole('button', { name: '+15 Alex', exact: true }).click();
  await expect(sheet.getByRole('button', { name: '+15 Alex', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await standings(page, 'Alex')).toEqual([
    ['Alex', '153', '▲15'],
    ['Jordan', '75', ''],
    ['Sam', '−5', ''],
  ]);
  await expect(confirmBtn(page, 'Alex')).toHaveText('+15 to Alex · confirm round');
  // −15 Jordan: Jordan drops below… still second, with ▼15.
  await sheet.getByRole('button', { name: '−15 Jordan', exact: true }).click();
  expect(await standings(page, 'Alex')).toEqual([
    ['Alex', '138', ''],
    ['Jordan', '60', '▼15'],
    ['Sam', '−5', ''],
  ]);
  await expect(confirmBtn(page, 'Alex')).toHaveText('−15 to Jordan · confirm round');
  await confirmBtn(page, 'Alex').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Round 4', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Jordan total')).toHaveText('60');
  await expect(page.getByLabel('Alex total')).toHaveText('138');
  // Saved on the round.
  const saved = await page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('rounds').objectStore('rounds').getAll();
    const rs: { number: number; confirmed: boolean; entries: { raw?: { flip7Choice?: unknown } }[] }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    const r3 = rs.find((r) => r.number === 3)!;
    return { confirmed: r3.confirmed, choice: r3.entries[0]!.raw?.flip7Choice };
  });
  expect(saved.confirmed).toBe(true);
  expect(saved.choice).toMatchObject({ type: 'penalty' });
});

test('dismissing the sheet confirms nothing (Close, Esc, or tapping outside)', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_THREE.matches[0]!.id}`, CHOICE_THREE);
  const confirm = page.getByRole('button', { name: 'Confirm round' });
  for (const close of [
    () => sheetOf(page, 'Alex').getByRole('button', { name: 'Close' }).click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(10, 10),
  ]) {
    await confirm.click();
    await sheetOf(page, 'Alex').getByRole('button', { name: '+15 Alex', exact: true }).click();
    await close();
    await expect(sheetOf(page, 'Alex')).toHaveCount(0);
    await expect(page.getByText('Round 3', { exact: true })).toBeVisible();
    await expect(playerPill(page, 'Alex').locator('[data-badge]')).toHaveText('Flip 7 · choose');
    await expect(page.getByLabel('Alex total')).toHaveText('138');
  }
});

test('8 players: three −15 options, More players… adds the rest; the status follows the pick', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_EIGHT.matches[0]!.id}`, CHOICE_EIGHT);
  await page.getByRole('button', { name: 'Confirm round' }).click();
  const sheet = sheetOf(page, 'Alex');
  const labels = () => sheet.getByRole('group', { name: 'Flip 7 options' }).getByRole('button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') ?? x.textContent));
  expect(await labels()).toEqual(['+15 Alex', '−15 Sam', '−15 Jordan', '−15 Casey', 'More players…']);
  await expect(status(page, 'Alex')).toHaveText('Game ends · Sam wins');
  await sheet.getByRole('button', { name: '−15 Sam', exact: true }).click();
  await expect(status(page, 'Alex')).toHaveText('Game continues · no one reaches 200');
  await sheet.getByRole('button', { name: 'More players…' }).click();
  expect(await labels()).toEqual(['+15 Alex', '−15 Sam', '−15 Jordan', '−15 Casey', '−15 Morgan', '−15 Riley', '−15 Christopher Alexander', '−15 Drew']);
  await sheet.getByRole('button', { name: '−15 Drew', exact: true }).click();
  await expect(status(page, 'Alex')).toHaveText('Game ends · Sam wins');
  const rows = await standings(page, 'Alex');
  expect(rows[0]).toEqual(['Sam', '200', '']);
  expect(rows.at(-1)).toEqual(['Drew', '−26', '▼15']);
  await expectLayoutClean(page);
});

test('two Flip 7s in one round: a sheet for each, in seat order, before the round is confirmed', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_TWO_FLIPS.matches[0]!.id}`, CHOICE_TWO_FLIPS);
  await page.getByRole('button', { name: 'Confirm round' }).click();
  await sheetOf(page, 'Alex').getByRole('button', { name: '−15 Jordan', exact: true }).click();
  await sheetOf(page, 'Alex').getByRole('button', { name: /confirm round$/ }).click();
  // Jordan's sheet, with Alex's −15 already in the standings.
  const jordan = sheetOf(page, 'Jordan');
  await expect(jordan).toBeVisible();
  await expect(page.getByText('Round 2', { exact: true })).toBeVisible(); // not confirmed yet
  expect((await standings(page, 'Jordan')).find((r) => r[0] === 'Jordan')).toEqual(['Jordan', '57', '']); // 30 + 42 − 15
  await jordan.getByRole('button', { name: '+15 Jordan', exact: true }).click();
  await jordan.getByRole('button', { name: /confirm round$/ }).click();
  await expect(page.getByText('Round 3', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Jordan total')).toHaveText('72');
  await expect(page.getByLabel('Alex total')).toHaveText('88');
});

test('the Rounds editor reopens the same sheet with the saved choice, and saves a new one', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_THREE.matches[0]!.id}`, CHOICE_THREE);
  await page.getByRole('button', { name: 'Confirm round' }).click();
  await sheetOf(page, 'Alex').getByRole('button', { name: '−15 Sam', exact: true }).click();
  await sheetOf(page, 'Alex').getByRole('button', { name: /confirm round$/ }).click();
  await expect(page.getByLabel('Sam total')).toHaveText('−20');
  await page.getByRole('button', { name: 'Rounds', exact: true }).click();
  await page.getByRole('button', { name: 'Round 3', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit round 3' });
  await editor.getByRole('button', { name: /^Flip 7: −15 to Sam/ }).click();
  const sheet = sheetOf(page, 'Alex');
  await expect(sheet.getByRole('button', { name: '−15 Sam', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: '+15 Alex', exact: true }).click();
  await sheet.getByRole('button', { name: '+15 to Alex · done' }).click();
  await editor.getByRole('button', { name: 'Save round' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Sam total')).toHaveText('−5');
  await expect(page.getByLabel('Alex total')).toHaveText('153');
});

test('a new Flip 7 made in the Rounds editor is chosen at Save round', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_THREE.matches[0]!.id}`, CHOICE_THREE);
  await page.getByRole('button', { name: 'Rounds', exact: true }).click();
  await page.getByRole('button', { name: 'Round 2', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit round 2' });
  await editor.getByRole('button', { name: 'Re-enter with cards' }).click();
  for (const n of [1, 2, 3, 4, 5, 6, 7]) await editor.getByRole('button', { name: `Card ${n}`, exact: true }).click();
  await expect(sheetOf(page, 'Alex')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Save round' }).click();
  const sheet = sheetOf(page, 'Alex');
  await sheet.getByRole('button', { name: '+15 Alex', exact: true }).click();
  await sheet.getByRole('button', { name: '+15 to Alex · save round' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Alex total')).toHaveText('131'); // 60 + 43, then this round's 28
});

test.describe('375×667', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  test('8 players expanded: only the standings list scrolls; tap targets are 44 pt', async ({ page }) => {
    await openApp(page, `#/play/${CHOICE_EIGHT.matches[0]!.id}`, CHOICE_EIGHT);
    await pickForCards(page, 'Alex');
    await page.getByRole('button', { name: 'Confirm round' }).click();
    const sheet = sheetOf(page, 'Alex');
    await sheet.getByRole('button', { name: 'More players…' }).click();
    await sheet.getByRole('button', { name: '−15 Christopher Alexander', exact: true }).click();
    const box = await sheet.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(667.5);
    const scrollers = await sheet.evaluate((d) => [...d.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible' && getComputedStyle(e).overflowY !== 'hidden').map((e) => e.getAttribute('data-testid') ?? e.tagName));
    expect(scrollers).toEqual(['choice-standings']);
    const small = await sheet.evaluate((d) => [...d.querySelectorAll<HTMLElement>('button')].filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent));
    expect(small).toEqual([]);
    await expect(sheet.getByRole('button', { name: /confirm round$/ })).toBeVisible();
    await expectLayoutClean(page);
  });
});

test.describe('390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('8 players expanded: the whole sheet fits without scrolling', async ({ page }) => {
    await openApp(page, `#/play/${CHOICE_EIGHT.matches[0]!.id}`, CHOICE_EIGHT);
    await page.getByRole('button', { name: 'Confirm round' }).click();
    const sheet = sheetOf(page, 'Alex');
    await sheet.getByRole('button', { name: 'More players…' }).click();
    const list = page.getByTestId('choice-standings');
    expect(await list.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    await expectLayoutClean(page);
  });
});
