import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { DECKS, NEAR_CAP, NUMBERS } from './fixtures/decks';

/** FR-21 AC-2 to AC-5: the Decks list and the deck editor. */

const row = (page: Page, name: string) => page.locator(`[data-deck-row="${name}"]`);
const typeRows = (page: Page) => page.locator('[data-type-row]').evaluateAll((rs) => rs.map((r) => r.getAttribute('data-type-row')));
const total = (page: Page) => page.getByTestId('deck-total');

test('Home opens Decks; the preset is listed with its tag and has no Edit or Delete', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Decks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await expect(row(page, 'Standard 52')).toContainText('52 cards');
  await expect(row(page, 'Standard 52')).toContainText('Preset');
  await page.getByRole('button', { name: 'More for Standard 52' }).click();
  const sheet = page.getByRole('dialog', { name: 'Standard 52' });
  await expect(sheet.getByRole('button', { name: 'Duplicate' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expectLayoutClean(page);
});

test('build a deck: Add card, two ranges (one cycling colors), edit a label, reorder, duplicate a row, a count of 0, save', async ({ page }) => {
  await openApp(page, '#/decks');
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.getByLabel('Name').fill('Push your luck');
  // Range 1: −2 to 2, two of each, one color.
  await page.getByRole('button', { name: 'Add range' }).click();
  const range = page.getByRole('dialog', { name: 'Add range' });
  await range.getByLabel('From', { exact: true }).fill('2');
  await range.getByRole('button', { name: 'Change the sign of From' }).click();
  await range.getByLabel('To', { exact: true }).fill('2');
  await range.getByLabel('Count each').fill('2');
  await expect(range.getByTestId('range-preview')).toHaveText('−2, −1, 0, 1, 2 · 10 cards');
  await range.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(total(page)).toHaveText('10 cards');
  // Range 2: +2 to +10 step 2, cycling colors.
  await page.getByRole('button', { name: 'Add range' }).click();
  await range.getByLabel('From', { exact: true }).fill('2');
  await range.getByLabel('To', { exact: true }).fill('10');
  await range.getByLabel('Step').fill('2');
  await range.getByLabel('Prefix').fill('+');
  await range.getByRole('radio', { name: 'Cycle colors' }).click();
  await expect(range.getByTestId('range-preview')).toHaveText('+2, +4, +6, +8, +10 · 5 cards');
  // Too long a label is refused.
  await range.getByLabel('To', { exact: true }).fill('1000');
  await expect(range.getByTestId('range-preview')).toContainText('longer than 4 characters');
  await expect(range.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await range.getByLabel('To', { exact: true }).fill('10');
  await range.getByRole('button', { name: 'Add', exact: true }).click();
  const colors = await page.locator('[data-type-row^="+"] [data-deck-card]').evaluateAll((cs) => new Set(cs.map((c) => getComputedStyle(c).backgroundColor)).size);
  expect(colors).toBe(5);
  // Add card opens its label sheet at once (AC-5a); label it "Wild".
  await page.getByRole('button', { name: 'Add card' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit card' });
  await expect(edit.getByRole('textbox', { name: /^Label/ })).toBeFocused();
  await edit.getByRole('textbox', { name: /^Label/ }).fill('Wild');
  await edit.getByRole('button', { name: 'Done' }).click();
  await expect(total(page)).toHaveText('16 cards');
  // A count of 0 keeps the row but not the cards.
  await page.getByRole('button', { name: 'Fewer 0 cards' }).click();
  await page.getByRole('button', { name: 'Fewer 0 cards' }).click();
  await expect(page.getByLabel('0 0 cards')).toBeVisible();
  await expect(total(page)).toHaveText('14 cards');
  // Duplicate a row: right after it.
  await page.getByRole('button', { name: 'More for card Wild' }).click();
  await page.getByRole('dialog', { name: 'Card Wild' }).getByRole('button', { name: 'Duplicate' }).click();
  expect(await typeRows(page)).toEqual(['−2', '−1', '0', '1', '2', '+2', '+4', '+6', '+8', '+10', 'Wild', 'Wild']);
  // Reorder with the keyboard: Wild to the top.
  const grip = page.getByRole('button', { name: 'Drag card Wild to reorder' }).first();
  await grip.focus();
  // dnd-kit announces each step in its live region: wait for every announcement instead of
  // sleeping, so a slow runner can't drop a move.
  const live = page.locator('[id^="DndLiveRegion"]');
  const step = async (key: string) => {
    const before = await live.textContent();
    await page.keyboard.press(key);
    await expect.poll(() => live.textContent()).not.toBe(before);
  };
  await step('Space');
  for (let i = 0; i < 10; i++) await step('ArrowUp');
  await step('Space');
  await expect.poll(() => typeRows(page).then((r) => r[0])).toBe('Wild');
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Push your luck')).toContainText('15 cards');
  // Edit keeps everything.
  await page.getByRole('button', { name: 'More for Push your luck' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(total(page)).toHaveText('15 cards');
  expect((await typeRows(page)).length).toBe(12);
});

test('duplicate a preset, edit the copy, then delete it with a confirm', async ({ page }) => {
  await openApp(page, '#/decks');
  await page.getByRole('button', { name: 'More for Standard 52' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(row(page, 'Copy of Standard 52')).toContainText('52 cards');
  await expect(row(page, 'Copy of Standard 52')).not.toContainText('Preset');
  await page.getByRole('button', { name: 'More for Copy of Standard 52' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Fewer A♠ cards' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Copy of Standard 52')).toContainText('51 cards');
  await expect(row(page, 'Standard 52')).toContainText('52 cards');
  await page.getByRole('button', { name: 'More for Copy of Standard 52' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Delete Copy of Standard 52?' });
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'Copy of Standard 52')).toHaveCount(0);
});

test('the 500-card cap: + stops, Add range is off, "500 cards max" shows', async ({ page }) => {
  await openApp(page, `#/decks/${NEAR_CAP.id}/edit`, { decks: [NEAR_CAP] });
  await expect(total(page)).toHaveText('495 cards');
  const more = page.getByRole('button', { name: 'More 1 cards' });
  await expect(more).toBeDisabled(); // 99 already
  await page.getByRole('button', { name: 'Fewer 1 cards' }).click();
  await page.getByRole('button', { name: 'Add card' }).click(); // 494 + 1
  await page.getByRole('dialog', { name: 'Edit card' }).getByRole('textbox', { name: /^Label/ }).fill('Z');
  await page.getByRole('button', { name: 'Done' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'More Z cards' }).click();
  await expect(total(page)).toHaveText('500 cards');
  await expect(page.getByText('500 cards max')).toBeVisible();
  await expect(page.getByRole('button', { name: 'More Z cards' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add range' })).toBeDisabled();
  await expectLayoutClean(page);
});

test('leaving with unsaved changes asks first; saving needs a name and a card', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, DECKS);
  await page.getByLabel('Name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a name');
  await page.getByRole('button', { name: 'Back' }).click();
  const leave = page.getByRole('alertdialog', { name: 'Leave without saving?' });
  await leave.getByRole('button', { name: 'Keep' }).click();
  await expect(leave).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await leave.getByRole('button', { name: 'Leave' }).click();
  await expect(row(page, 'Numbers and symbols')).toContainText('26 cards');
  // A new deck with nothing in it can't be saved.
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add at least one card');
  // An untouched editor leaves without asking.
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
});

test('Duplicate in the editor opens the copy; the original keeps its saved version', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, DECKS);
  await page.getByRole('button', { name: 'Fewer Wild cards' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await page.getByRole('alertdialog', { name: 'Duplicate with your changes?' }).getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Copy of Numbers and symbols');
  await expect(total(page)).toHaveText('25 cards');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(row(page, 'Numbers and symbols')).toContainText('26 cards');
  await expect(row(page, 'Copy of Numbers and symbols')).toContainText('25 cards');
});

test('AC-5a: Add card focuses an empty label, typing replaces, a tapped label is all selected, the 24-color grid, and an empty label blocks Save', async ({ page }) => {
  await openApp(page, '#/decks');
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.getByRole('button', { name: 'Add card' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit card' });
  const input = edit.getByRole('textbox', { name: /^Label/ });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(input).toHaveAttribute('placeholder', '?');
  // The 6-column grid of 24 deck colors, the new card's color checked.
  const grid = edit.getByTestId('deck-color-grid');
  await expect(grid.getByRole('radio')).toHaveCount(24);
  await expect(grid.getByRole('radio', { checked: true })).toHaveAccessibleName('Light red');
  const boxes = await grid.getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
  expect(new Set(boxes.slice(0, 6).map((b) => Math.round(b.y))).size).toBe(1);
  expect(Math.round(boxes[6]!.y)).toBeGreaterThan(Math.round(boxes[0]!.y));
  for (const b of boxes) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
  // Typing "7" right away gives "7" (no "?" left to delete).
  await page.keyboard.type('7');
  await expect(input).toHaveValue('7');
  await grid.getByRole('radio', { name: 'Cream' }).click();
  await expect(grid.getByRole('radio', { name: 'Cream' })).toHaveAttribute('aria-checked', 'true');
  await expectLayoutClean(page);
  await edit.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('[data-type-row="7"] [data-deck-card]')).toHaveText('7');
  // Tapping an existing label: all of it is selected, so typing replaces it.
  await page.getByRole('button', { name: 'Edit card 7' }).click();
  await input.click();
  // The select-all lands a frame after the tap (so iOS can't move the caret after it).
  await expect.poll(() => input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 1]);
  await page.keyboard.type('12');
  await expect(input).toHaveValue('12');
  await edit.getByRole('button', { name: 'Done' }).click();
  // A card left without a label: the row says so, and Save refuses.
  await page.getByRole('button', { name: 'Add card' }).click();
  await edit.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Add a label')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add a label');
  await page.getByRole('button', { name: 'Edit card with no label' }).click();
  await page.keyboard.type('X');
  await edit.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await expect(page.locator('[data-deck-row="New deck"]')).toContainText('2 cards');
});
