import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { NUMBERS } from './fixtures/decks';

/** FR-22 AC-2 to AC-4 (M23): card properties, the Rules tab, validation, save and reopen. Synthetic deck only. */

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Edit card' });
async function editCard(page: Page, label: string) {
  await page
    .getByRole('button', { name: `Edit card ${label}` })
    .first()
    .click();
  await expect(sheet(page)).toBeVisible();
}
const done = (page: Page) => sheet(page).getByRole('button', { name: 'Done' }).click();

test('card kinds: Number points, a ×N and a +N modifier, Draw N and a Shield action; saved and shown again', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, { decks: [NUMBERS] });
  // Number: points default to the label, and can be changed.
  await editCard(page, '9');
  await expect(sheet(page).getByRole('radio', { name: 'Number' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('textbox', { name: 'Points', exact: true })).toHaveValue('9');
  await sheet(page).getByRole('textbox', { name: 'Points', exact: true }).fill('15');
  await expectLayoutClean(page);
  await done(page);
  await expect(page.locator('[data-type-row="9"] [data-kind-tag]')).toHaveText('15 pts');
  // Modifier: "×2" reads as ×2; out of range is refused.
  await editCard(page, '×2');
  await sheet(page).getByRole('radio', { name: 'Modifier' }).click();
  await expect(sheet(page).getByRole('radio', { name: '×N' })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('textbox', { name: 'N (−5 to 5)', exact: true }).fill('7');
  await expect(sheet(page).getByRole('alert')).toHaveText('×N is −5 to 5, up to 2 decimals');
  await expect(sheet(page).getByRole('button', { name: 'Done' })).toBeDisabled();
  await sheet(page).getByRole('textbox', { name: 'N (−5 to 5)', exact: true }).fill('3');
  // A label still at its default follows the value.
  await expect(sheet(page).getByRole('textbox', { name: /^Label/ })).toHaveValue('×3');
  await done(page);
  await expect(page.locator('[data-type-row="×3"] [data-kind-tag]')).toHaveText('×3');
  await editCard(page, '+12');
  await sheet(page).getByRole('radio', { name: 'Modifier' }).click();
  await expect(sheet(page).getByRole('radio', { name: '+N' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('textbox', { name: 'N (−99 to 99)', exact: true })).toHaveValue('12');
  await done(page);
  // Action: Draw N with a target, then a Shield (always kept, no target).
  await editCard(page, 'Wild');
  await sheet(page).getByRole('radio', { name: 'Action' }).click();
  await sheet(page).getByRole('radio', { name: 'Make a player draw N' }).click();
  await sheet(page).getByRole('textbox', { name: 'N (1 to 5)', exact: true }).fill('3');
  await sheet(page).getByRole('radio', { name: 'Keep' }).click();
  await sheet(page).getByRole('radio', { name: 'Next player' }).click();
  await expectLayoutClean(page);
  await done(page);
  await expect(page.locator('[data-type-row="Wild"] [data-kind-tag]')).toHaveText('Draw 3');
  await editCard(page, '−10');
  await sheet(page).getByRole('radio', { name: 'Action' }).click();
  await sheet(page).getByRole('radio', { name: 'Shield (cancels your next bust)' }).click();
  await expect(sheet(page).getByRole('radiogroup', { name: 'Target' })).toHaveCount(0);
  await expect(sheet(page).getByRole('radiogroup', { name: 'When drawn' })).toHaveCount(0);
  await done(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  // Reopen: every property came back.
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await expect(page.locator('[data-type-row="9"] [data-kind-tag]')).toHaveText('15 pts');
  await expect(page.locator('[data-type-row="−10"] [data-kind-tag]')).toHaveText('Shield');
  await editCard(page, 'Wild');
  await expect(sheet(page).getByRole('radio', { name: 'Make a player draw N' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('textbox', { name: 'N (1 to 5)', exact: true })).toHaveValue('3');
  await expect(sheet(page).getByRole('radio', { name: 'Keep' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('radio', { name: 'Next player' })).toHaveAttribute('aria-checked', 'true');
});

test('Rules tab: off by default and disabled; validation; Allow manual actions; saved and reopened', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, { decks: [NUMBERS] });
  await page.getByRole('radio', { name: 'Rules' }).click();
  const tab = page.getByTestId('rules-tab');
  const useRules = tab.getByRole('switch', { name: 'Use rules' });
  await expect(useRules).toHaveAttribute('aria-checked', 'false');
  const manual = tab.getByRole('switch', { name: 'Allow manual actions' });
  await expect(manual).toBeDisabled();
  await expect(manual).toHaveAttribute('aria-checked', 'false');
  await expectLayoutClean(page);
  await useRules.click();
  await expect(manual).toBeEnabled();
  await expect(page.getByRole('radio', { name: 'Rules · On' })).toBeVisible();
  // Nothing can bust or end the round yet.
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add a way to bust or end the round');
  // A missing N is refused.
  await tab.getByRole('switch', { name: 'Round total over N' }).click();
  await tab.getByRole('textbox', { name: 'N', exact: true }).fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter N for "Round total over N"');
  await tab.getByRole('textbox', { name: 'N', exact: true }).fill('40');
  await tab.getByRole('switch', { name: 'Duplicate number' }).click();
  await tab.getByRole('radio', { name: 'By label' }).click();
  await tab.getByRole('switch', { name: 'Drawing a card' }).click();
  await tab.getByRole('radio', { name: 'Bust on Wild' }).click();
  await tab.getByRole('radio', { name: 'Until you stay' }).click();
  await tab.getByRole('switch', { name: 'Unique numbers bonus' }).click();
  await tab.getByRole('radio', { name: 'Rounds' }).click();
  await tab.getByRole('textbox', { name: 'Rounds', exact: true }).fill('4');
  await tab.getByRole('radio', { name: 'Lowest' }).click();
  await manual.click();
  await expect(manual).toHaveAttribute('aria-checked', 'true');
  await expectLayoutClean(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  // Reopen: every setting came back.
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await page.getByRole('radio', { name: 'Rules · On' }).click();
  await expect(useRules).toHaveAttribute('aria-checked', 'true');
  await expect(manual).toHaveAttribute('aria-checked', 'true');
  await expect(tab.getByRole('textbox', { name: 'N', exact: true })).toHaveValue('40');
  await expect(tab.getByRole('radio', { name: 'By label' })).toHaveAttribute('aria-checked', 'true');
  await expect(tab.getByRole('radio', { name: 'Bust on Wild' })).toHaveAttribute('aria-checked', 'true');
  await expect(tab.getByRole('radio', { name: 'Until you stay' })).toHaveAttribute('aria-checked', 'true');
  await expect(tab.getByRole('textbox', { name: 'Rounds', exact: true })).toHaveValue('4');
  await expect(tab.getByRole('radio', { name: 'Lowest' })).toHaveAttribute('aria-checked', 'true');
  // Turning manual actions back off is saved too.
  await manual.click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await page.getByRole('radio', { name: 'Rules · On' }).click();
  await expect(manual).toHaveAttribute('aria-checked', 'false');
});

test('a deleted bust card blocks Save until another is picked; Duplicate keeps the rules', async ({ page }) => {
  await openApp(page, `#/decks/${NUMBERS.id}/edit`, { decks: [NUMBERS] });
  await page.getByRole('radio', { name: 'Rules' }).click();
  const tab = page.getByTestId('rules-tab');
  await tab.getByRole('switch', { name: 'Use rules' }).click();
  await tab.getByRole('switch', { name: 'Drawing a card' }).click();
  await tab.getByRole('radio', { name: 'Bust on Wild' }).click();
  await page.getByRole('radio', { name: 'Cards', exact: true }).click();
  await page.getByRole('button', { name: 'More for card Wild' }).click();
  await page.getByRole('dialog', { name: 'Card Wild' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick the card that busts');
  await page.getByRole('radio', { name: 'Rules · On' }).click();
  await tab.getByRole('radio', { name: 'Bust on 0' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Decks' })).toBeVisible();
  await page.goto(`./#/decks/${NUMBERS.id}/edit`);
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByLabel('Name')).toHaveValue(`Copy of ${NUMBERS.name}`);
  await page.getByRole('radio', { name: 'Rules · On' }).click();
  await expect(tab.getByRole('radio', { name: 'Bust on 0' })).toHaveAttribute('aria-checked', 'true');
});
