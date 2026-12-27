import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { expectLayoutClean } from './helpers/noWrap';
import { clippedRings } from './helpers/rings';
import { pickForCards, pill, playerPill } from './helpers/flip7';
import { CHOICE_EIGHT, CHOICE_THREE, FLIP7_CARDS, FLIP7_EIGHT, FLIP7_MID, PAST_BRUTAL, PROJ_TWO } from './fixtures/flip7';

/** FR-8 AC-18 Transfer a hand; FR-19 totals that don't change don't count up; selection rings aren't clipped. */

const cards = (page: Page, name: string) => page.getByRole('group', { name: `${name}'s cards` });
const transferSheet = (page: Page, name: string) => page.getByRole('dialog', { name: `Transfer ${name}'s hand` });
const target = (page: Page, from: string, to: RegExp) => transferSheet(page, from).getByRole('button', { name: to });

test('Transfer on the scoring screen: move, Undo, swap, pull, dimmed; the next player without cards is selected', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS);
  await pickForCards(page, 'Alex');
  await cards(page, 'Alex').getByRole('button', { name: 'Transfer hand' }).click();
  const sheet = transferSheet(page, 'Alex');
  await expect(sheet).toBeVisible();
  // Every other player, in seat order, with their round score.
  expect(await sheet.getByRole('group', { name: 'Transfer to' }).getByRole('button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))).toEqual(['Sam, no cards', 'Jordan, no cards', 'Riley, no cards']);
  // Move into an empty hand.
  await target(page, 'Alex', /^Sam/).click();
  await expect(sheet).toHaveCount(0);
  await expect(pill(page, 'Sam')).toHaveText('+26');
  await expect(pill(page, 'Alex')).toHaveText('–');
  await expect(cards(page, 'Jordan')).toBeVisible(); // next after Alex without cards
  // Undo reverses it in one step.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pill(page, 'Alex')).toHaveText('+26');
  await expect(pill(page, 'Sam')).toHaveText('–');
  await expect(cards(page, 'Alex')).toBeVisible();
  // Swap: both have hands.
  await pickForCards(page, 'Sam');
  await cards(page, 'Sam').getByRole('button', { name: 'Card 5', exact: true }).click();
  await pickForCards(page, 'Alex');
  await cards(page, 'Alex').getByRole('button', { name: 'Transfer hand' }).click();
  await expect(target(page, 'Alex', /^Sam/)).toHaveAccessibleName('Sam, +5');
  await target(page, 'Alex', /^Sam/).click();
  await expect(pill(page, 'Alex')).toHaveText('+5');
  await expect(pill(page, 'Sam')).toHaveText('+26');
  // Neither has cards: dimmed, does nothing.
  await pickForCards(page, 'Jordan');
  await cards(page, 'Jordan').getByRole('button', { name: 'Transfer hand' }).click();
  await expect(target(page, 'Jordan', /^Riley/)).toBeDisabled();
  // Pull a hand into the empty selected player.
  await target(page, 'Jordan', /^Alex/).click();
  await expect(pill(page, 'Jordan')).toHaveText('+5');
  await expect(pill(page, 'Alex')).toHaveText('–');
  await expect(cards(page, 'Riley')).toBeVisible();
  // Tapping outside closes.
  await cards(page, 'Riley').getByRole('button', { name: 'Transfer hand' }).click();
  await page.mouse.click(10, 10);
  await expect(transferSheet(page, 'Riley')).toHaveCount(0);
});

test('Brutal: the "Flip 7 · choose" badge follows the hand', async ({ page }) => {
  await openApp(page, `#/play/${CHOICE_THREE.matches[0]!.id}`, CHOICE_THREE);
  await pickForCards(page, 'Alex');
  await cards(page, 'Alex').getByRole('button', { name: 'Transfer hand' }).click();
  await target(page, 'Alex', /^Jordan/).click(); // a swap: Jordan's +5 comes to Alex
  await expect(playerPill(page, 'Jordan').locator('[data-badge]')).toHaveText('Flip 7 · choose');
  await expect(playerPill(page, 'Alex').locator('[data-badge]')).not.toHaveText('Flip 7 · choose');
  await expect(pill(page, 'Alex')).toHaveText('+5');
  await expect(cards(page, 'Alex')).toBeVisible(); // everyone has cards: Alex stays selected
});

test('Transfer in the Rounds editor: a moved Brutal Flip 7 loses its saved choice and is chosen again at Save', async ({ page }) => {
  await openApp(page, `#/play/${PAST_BRUTAL.matches[0]!.id}`, PAST_BRUTAL);
  await expect(page.getByLabel('Sam total')).toHaveText('16'); // typed 31, −15 from Alex
  await page.getByRole('button', { name: 'Rounds', exact: true }).click();
  await page.getByRole('button', { name: 'Round 1', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit round 1' });
  await editor.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Transfer hand' }).click();
  await target(page, 'Alex', /^Sam/).click(); // swap with Sam's typed 31
  await expect(editor.getByRole('group', { name: "Alex's typed score" })).toBeVisible(); // everyone has a hand: Alex stays
  await editor.getByRole('button', { name: 'Save round' }).click();
  const choice = page.getByRole('dialog', { name: 'Sam flipped 7!' });
  await expect(choice).toBeVisible();
  await choice.getByRole('button', { name: '+15 Sam', exact: true }).click();
  await choice.getByRole('button', { name: '+15 to Sam · save round' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Alex total')).toHaveText('31');
  await expect(page.getByLabel('Sam total')).toHaveText('25'); // (1+…+7) ÷2 − 4 + 15
});

test.describe('totals through Confirm round and Undo (motion on)', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('a total that doesn\u2019t change never dips or counts back up', async ({ page }) => {
    await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
    const names = ['Alex', 'Sam', 'Jordan', 'Riley'];
    await expect(page.getByLabel('Jordan total')).toHaveText('185');
    const start = await Promise.all(names.map((n) => page.getByLabel(`${n} total`).textContent()));
    // Record every text each total shows.
    await page.evaluate((ns) => {
      const w = window as unknown as { seen: Record<string, string[]> };
      w.seen = Object.fromEntries(ns.map((n) => [n, []]));
      const sample = () => {
        for (const n of ns) {
          const t = document.querySelector(`[aria-label="${n} total"]`)?.textContent ?? '?';
          const list = w.seen[n]!;
          if (list.at(-1) !== t) list.push(t);
        }
        requestAnimationFrame(sample);
      };
      sample();
    }, names);
    await page.getByRole('button', { name: 'Confirm round' }).click();
    await expect(page.getByText('Round 7', { exact: true })).toBeVisible();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Round 6', { exact: true })).toBeVisible();
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => (window as unknown as { seen: Record<string, string[]> }).seen);
    expect(seen).toEqual(Object.fromEntries(names.map((n, i) => [n, [start[i]]])));
    // A real change still counts (and lands on the new value).
    await pickForCards(page, 'Riley');
    await cards(page, 'Riley').getByRole('button', { name: 'Card 12', exact: true }).click();
    await expect(page.getByLabel('Riley total')).toHaveText('153'); // 141 + 12
  });
});

// Selection rings: fully visible on the scoring screen (top pill selected) and on the choice sheet.
for (const vp of [{ width: 375, height: 667 }, { width: 390, height: 844 }, { width: 1180, height: 820 }])
  test.describe(`rings at ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: vp });
    test('the top pill\u2019s ring (2, 3 and 8 players), the choice sheet\u2019s first option, the Rounds editor', async ({ page }) => {
      for (const seed of [PROJ_TWO, CHOICE_THREE, FLIP7_EIGHT]) {
        await openApp(page, `#/play/${seed.matches[0]!.id}`, seed);
        await pickForCards(page, 'Alex');
        await expect(playerPill(page, 'Alex')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('[data-testid="flip7-list"], main[aria-label="Scoreboard"]').first().evaluate((l) => l.scrollTo(0, 0));
        expect(await clippedRings(page)).toEqual([]);
      }
      await openApp(page, `#/play/${CHOICE_EIGHT.matches[0]!.id}`, CHOICE_EIGHT);
      await page.getByRole('button', { name: 'Confirm round' }).click();
      const sheet = page.getByRole('dialog', { name: 'Alex flipped 7!' });
      await sheet.getByRole('button', { name: '+15 Alex', exact: true }).click();
      expect(await clippedRings(page)).toEqual([]);
      await sheet.getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 1', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Edit round 1' })).toBeVisible();
      expect(await clippedRings(page)).toEqual([]);
      await expectLayoutClean(page);
    });
  });
