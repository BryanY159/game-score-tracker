import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { pickForCards, pill } from './helpers/flip7';
import { NOW } from './fixtures/matches';
import { FOUR } from './fixtures/players';
import { FLIP7_CARDS, FLIP7_FLIPMAS_DONE, FLIP7_MID, FLIP7_TIE } from './fixtures/flip7';
import { FLIP7 } from '../src/games/flip7/tokens';

const total = (page: Page, name: string) => page.getByLabel(`${name} total`);
const cards = (page: Page, name: string) => page.getByRole('group', { name: `${name}'s cards` });
const tap = async (page: Page, name: string, ns: number[]) => {
  for (const n of ns) await cards(page, name).getByRole('button', { name: `Card ${n}`, exact: true }).click();
};

test('a full game on the card selector: bust, toggling a card, Flip 7 (FR-8)', async ({ page }) => {
  await openApp(page, '#/', { players: FOUR });
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: /Flip 7/ }).click();
  for (const n of ['Alex', 'Sam']) await page.getByRole('button', { name: n, exact: true }).click();
  await expect(page.getByText('Score entry')).toHaveCount(0); // no entry-mode choice (FR-3 AC-3)
  for (const n of ['Alex', 'Sam']) await page.getByRole('textbox', { name: `${n} target` }).fill('60');
  await page.getByRole('button', { name: 'Start game' }).click();

  // Round 1: the card selector is showing, and it's the only way to enter (FR-8 AC-7).
  await expect(page.getByText('Round 1', { exact: true })).toBeVisible();
  await tap(page, 'Alex', [3, 10, 12]);
  const confirm = page.getByRole('button', { name: 'Confirm round' });
  await expect(confirm).toBeDisabled();
  await cards(page, 'Alex').getByRole('button', { name: 'Next player' }).click();
  await cards(page, 'Sam').getByRole('button', { name: 'Bust' }).click(); // Sam busts
  await confirm.click();
  await expect(total(page, 'Alex')).toHaveText('25');
  await expect(total(page, 'Sam')).toHaveText('0');

  // Round 2.
  await expect(page.getByText('Round 2', { exact: true })).toBeVisible();
  for (const n of [0, 1, 2, 3, 4, 5, 6]) await page.getByRole('button', { name: `Card ${n}`, exact: true }).click();
  // 7 different numbers: a Flip 7, detected automatically: 21 + 15 (AC-2).
  await expect(pill(page, 'Alex')).toContainText('+36');
  await page.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Next player' }).click();

  await page.getByRole('button', { name: 'Card 5', exact: true }).click();
  await page.getByRole('button', { name: 'Card 9', exact: true }).click();
  await page.getByRole('button', { name: 'Card 5', exact: true }).click(); // a second tap unselects
  await expect(page.getByLabel('Round sum')).toHaveText('(9) =9');
  await page.getByRole('button', { name: 'Card 5', exact: true }).click();
  await page.getByRole('button', { name: '+10' }).click();
  await page.getByRole('button', { name: '×2' }).click();
  // ×2 doubles number cards only: (5 + 9) × 2 + 10.
  await expect(page.getByLabel('Round sum')).toHaveText('2×(9+5) + 10 =38');
  await expect(pill(page, 'Sam')).toContainText('+38');
  await confirm.click();

  await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const saved = await page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('matchPlayers').objectStore('matchPlayers').getAll();
    const mps: { finalScore: number; details: Record<string, unknown> }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    return mps.map((m) => [m.finalScore, m.details]).sort((a, b) => (b[0] as number) - (a[0] as number));
  });
  expect(saved).toEqual([
    [61, { flip7Count: 1, busts: 0, roundsTo200: null }],
    [38, { flip7Count: 0, busts: 1, roundsTo200: null }],
  ]);
});

test('an old typed draft shows as "Typed 23" on the card selector, and tapping a card re-enters it (FR-8 AC-7, AC-9)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
  await pickForCards(page, 'Riley');
  await expect(cards(page, 'Riley')).toBeVisible();
  await expect(cards(page, 'Riley').getByLabel('Round sum')).toHaveText('Typed 23');
  await tap(page, 'Riley', [9]);
  await expect(pill(page, 'Riley')).toHaveText('+9');
});

test('a bust on the card selector comes only from the Bust button', async ({ page }) => {
  await openApp(page, '#/', { players: FOUR });
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: /Flip 7/ }).click();
  for (const n of ['Alex', 'Sam']) await page.getByRole('button', { name: n, exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Card 8', exact: true }).click();
  await page.getByRole('button', { name: 'Card 8', exact: true }).click(); // just unselects, no prompt
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Card 8', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Card 8', exact: true }).click();
  await page.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Bust', exact: true }).click(); // only the Bust button busts
  await expect(pill(page, 'Alex')).toContainText('Bust');
  await expect(page.getByRole('group', { name: "Sam's cards" })).toBeVisible(); // moved on
});

test('the card colors match the Flip 7 tokens (spec §6)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
  const hex = (rgb: string) => '#' + rgb.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  // The 0 has the special striped style instead (§6), checked in flip7Cards.spec.
  for (let n = 1; n <= 12; n++) {
    const css = await page.getByRole('button', { name: `Card ${n}`, exact: true }).evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderTopColor];
    });
    expect(css.map(hex)).toEqual([FLIP7.numerals[n], FLIP7.numberCard, FLIP7.numberCardBorder]);
  }
  const mod = await page.getByRole('button', { name: '+4' }).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(mod.map(hex)).toEqual([FLIP7.modifierNumeral, FLIP7.modifierCard]);
  const bust = await page.getByRole('group', { name: /cards$/ }).getByRole('button', { name: 'Bust' }).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(hex(bust)).toBe(FLIP7.bust);
});

test('games saved before the change still load and play (FR-8 AC-9)', async ({ page }) => {
  // Old games carry entryMode settings and number-mode or cards-mode rounds.
  await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
  await expect(total(page, 'Jordan')).toHaveText('185'); // 127 banked + this round's 58 (FR-8 AC-17)
  await expect(pill(page, 'Riley')).toContainText('+23');
  await page.getByRole('button', { name: 'Confirm round' }).click();
  await expect(page.getByText('Round 7', { exact: true })).toBeVisible();
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS);
  await expect(pill(page, 'Alex')).toContainText('+26'); // a cards-mode draft: 3+7+12+4
});

test('tie: play another round, everyone plays, running totals, Alex wins (FR-11 AC-4)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_TIE.matches[0]!.id}/results`, FLIP7_TIE);
  const tie = page.getByRole('dialog', { name: "It's a tie" });
  await expect(tie.getByRole('button').nth(1)).toHaveText('Play another round');
  await tie.getByRole('button', { name: 'Play another round' }).click();
  await expect(page.getByText('Tie-break round: everyone plays one more round.')).toBeVisible();
  await expect(page.getByText('Round 3', { exact: true })).toBeVisible();
  await tap(page, 'Alex', [8, 12]);
  await cards(page, 'Alex').getByRole('button', { name: 'Next player' }).click();
  await cards(page, 'Sam').getByRole('button', { name: 'Bust' }).click();
  await tap(page, 'Jordan', [8, 10, 12]);
  await page.getByRole('button', { name: 'Confirm round' }).click();
  await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();
  await expect(page.getByText('+32 past target · 232 points')).toBeVisible();
});

test('editing an old typed round: "Typed 35", Re-enter with cards (FR-5 AC-4, FR-8 AC-8)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
  await expect(total(page, 'Sam')).toHaveText('176');
  await page.getByRole('button', { name: 'Rounds', exact: true }).click();
  await page.getByRole('button', { name: 'Round 1', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit round 1' });
  await sheet.getByRole('button', { name: /^Sam/ }).click();
  const typed = sheet.getByRole('group', { name: "Sam's typed score" });
  await expect(typed).toContainText('Typed 35');
  await expect(typed.getByRole('button', { name: 'Keep' })).toHaveAttribute('aria-pressed', 'true');
  await typed.getByRole('button', { name: 'Re-enter with cards' }).click();
  await expect(sheet.getByRole('group', { name: "Sam's cards" })).toBeVisible();
  await expect(sheet.getByLabel('Round sum')).toHaveText('No cards yet');
  await sheet.getByRole('button', { name: 'Card 12', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save round' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(total(page, 'Sam')).toHaveText('153'); // 35 → 12
});

test('every card toggles: a second tap unselects, the score goes back, and selected cards show the ring and ✓ (FR-8 AC-2)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS);
  await pickForCards(page, 'Alex');
  const group = page.getByRole('group', { name: "Alex's cards" });
  const sumText = page.getByLabel('Round sum');
  await expect(sumText).toHaveText('(3+7+12) + 4 =26');
  const badge = (name: string) => group.getByRole('button', { name, exact: true }).locator('span[aria-hidden="true"]');
  const ringed = (name: string) => group.getByRole('button', { name, exact: true }).evaluate((el) => getComputedStyle(el).boxShadow !== 'none');

  // Number card: on, then off again.
  const card = group.getByRole('button', { name: 'Card 9', exact: true });
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(sumText).toHaveText('(3+7+12+9) + 4 =35');
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(sumText).toHaveText('(3+7+12) + 4 =26');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // Modifiers: on shows the ring and ✓; a second tap takes it off and the score goes back.
  for (const m of ['+2', '+10', '×2']) {
    const b = group.getByRole('button', { name: m, exact: true });
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(badge(m)).toBeVisible();
    expect(await ringed(m)).toBe(true);
  }
  await expect(sumText).toHaveText('2×(3+7+12) + 4 + 2 + 10 =60');
  for (const m of ['+2', '+10', '×2']) await group.getByRole('button', { name: m, exact: true }).click();
  for (const m of ['+2', '+10', '×2']) {
    await expect(group.getByRole('button', { name: m, exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(badge(m)).toHaveCount(0);
    expect(await ringed(m)).toBe(false);
  }
  await expect(sumText).toHaveText('(3+7+12) + 4 =26');
  // The +4 from the fixture: off, then on.
  await group.getByRole('button', { name: '+4', exact: true }).click();
  await expect(sumText).toHaveText('(3+7+12) =22');
  await group.getByRole('button', { name: '+4', exact: true }).click();
  await expect(sumText).toHaveText('(3+7+12) + 4 =26');

  // Unselecting the 7th card removes the Flip 7 bonus.
  for (const n of [0, 1, 2, 4]) await group.getByRole('button', { name: `Card ${n}`, exact: true }).click();
  await expect(sumText).toHaveText('(3+7+12+0+1+2+4) + 4 + 15 =48');
  await group.getByRole('button', { name: 'Card 4', exact: true }).click();
  await expect(sumText).toHaveText('(3+7+12+0+1+2) + 4 =29');
});

// 12 Days of Flipmas (FR-3 AC-5, FR-8 AC-10).
let clock = NOW;
const newFlip7 = async (page: Page) => {
  // Each new game starts a minute after the last (the test clock is frozen otherwise).
  clock += 60_000;
  await page.clock.setFixedTime(clock);
  await page.goto('./#/');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: /Flip 7/ }).click();
  await expect(page.getByRole('heading', { name: 'Flip 7 setup' })).toBeVisible();
};
const edition = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'Edition' }).getByRole('radio', { name });
const startWith = async (page: Page) => {
  for (const n of ['Alex', 'Sam']) await page.getByRole('button', { name: n, exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('group', { name: "Alex's cards" })).toBeVisible();
};

test('Edition: Classic has no Gift Card; Flipmas has one that toggles; the default follows the last game', async ({ page }) => {
  await openApp(page, '#/', { players: FOUR });
  // First time: Classic.
  await newFlip7(page);
  await expect(edition(page, 'Classic')).toHaveAttribute('aria-checked', 'true');
  await startWith(page);
  await expect(page.getByRole('button', { name: /Gift Card/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();

  // Last game was Classic, so Classic again; pick Flipmas.
  await newFlip7(page);
  await expect(edition(page, 'Classic')).toHaveAttribute('aria-checked', 'true');
  await edition(page, '12 Days of Flipmas').click();
  await startWith(page);
  const group = page.getByRole('group', { name: "Alex's cards" });
  const gift = group.getByRole('button', { name: 'Gift Card +10' });
  await expect(gift).toBeVisible();
  await group.getByRole('button', { name: 'Card 5', exact: true }).click();
  await group.getByRole('button', { name: '+10', exact: true }).click(); // stacks with the regular +10
  await gift.click();
  await expect(gift).toHaveAttribute('aria-pressed', 'true');
  await expect(gift.locator('span[aria-hidden="true"]')).toBeVisible(); // the ✓ badge
  await expect(page.getByLabel('Round sum')).toHaveText('(5) + 10 + Gift 10 =25');
  await gift.click();
  await expect(gift).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('Round sum')).toHaveText('(5) + 10 =15');
  await gift.click();
  // Saved as its own flag, apart from the modifiers.
  const raw = await page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('rounds').objectStore('rounds').getAll();
    const rounds: { entries: { raw: Record<string, unknown> }[] }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    return rounds[0]!.entries[0]!.raw;
  });
  expect(raw).toMatchObject({ mods: [10], giftCard: true });
  await page.getByRole('button', { name: 'Back' }).click();

  // Last game was Flipmas: the default follows it.
  await newFlip7(page);
  await expect(edition(page, '12 Days of Flipmas')).toHaveAttribute('aria-checked', 'true');
});

test('an old Flip 7 game without an edition plays as Classic', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS); // saved before editions
  await expect(page.getByRole('group', { name: /cards$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gift Card/ })).toHaveCount(0);
});

test('a Flipmas game shows its tag in Results and History', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_FLIPMAS_DONE.matches[0]!.id}/results`, FLIP7_FLIPMAS_DONE);
  await expect(page.getByLabel('12 Days of Flipmas edition')).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.goto('./#/history');
  await page.getByRole('main').getByRole('listitem').first().getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Flip 7' })).toBeVisible();
  await expect(page.getByLabel('12 Days of Flipmas edition')).toBeVisible();
});

test('a Classic game has no Flipmas tag', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_MID.matches[0]!.id}`, FLIP7_MID);
  await expect(page.getByLabel('12 Days of Flipmas edition')).toHaveCount(0);
});

test('live "more to win": badges switch to the status, the strip shows, the leader switches, it disappears (FR-8 AC-12, AC-14)', async ({ page }) => {
  const { FLIP7_NEAR } = await import('./fixtures/flip7');
  const { ALEX, JORDAN, SAM } = await import('./fixtures/players');
  await openApp(page, `#/play/${FLIP7_NEAR.matches[0]!.id}`, FLIP7_NEAR);
  const badge = (id: string) => page.locator(`#flip7-row-${id} [data-badge]`);
  const strip = page.getByRole('status').filter({ hasText: /more to beat|Leading|Winning/ });
  const card = (n: number) => page.getByRole('button', { name: `Card ${n}`, exact: true });
  const pick = (name: string) => pickForCards(page, name);

  // Nobody is projected over 200 yet: rank badges (Alex 180 leads), no strip.
  await expect(badge(ALEX.id)).toHaveText('1st');
  await expect(badge(JORDAN.id)).toHaveText('3rd');
  await expect(strip).toHaveCount(0);

  // Alex 180 + 10 + 11 = 201: the badges turn into the status, and the strip appears.
  await pick('Alex');
  await card(10).click();
  await card(11).click();
  await expect(badge(ALEX.id)).toHaveText('Leading');
  await expect(badge(ALEX.id)).toHaveAttribute('data-badge', 'status');
  await expect(badge(SAM.id)).toHaveText('Needs 32');
  await expect(badge(JORDAN.id)).toHaveText('Needs 42');
  await expect(strip).toHaveText('Leading');

  // Jordan's cards count the number down; the strip has the full sentence.
  await pick('Jordan');
  await expect(strip).toHaveText('42 more to beat Alex · 41 more ties');
  await card(12).click();
  await expect(badge(JORDAN.id)).toHaveText('30 more');
  await expect(strip).toHaveText('30 more to beat Alex · 29 more ties');

  // Unselect Alex's 10: Alex 191, nobody over 200, back to rank badges and no strip.
  await pick('Alex');
  await card(10).click();
  await expect(badge(JORDAN.id)).toHaveAttribute('data-badge', 'rank');
  await expect(strip).toHaveCount(0);
  await card(10).click(); // back to 201

  // Jordan passes Alex (160 + 12 + 11 + 10 + 9 = 202): the leader switches.
  await pick('Jordan');
  for (const n of [11, 10, 9]) await card(n).click();
  await expect(badge(JORDAN.id)).toHaveText('Leading');
  await expect(badge(ALEX.id)).toHaveText('2 more');
  await expect(strip).toHaveText('Leading');
  // Information only: Confirm round still waits for everyone, nothing is blocked.
  await expect(page.getByRole('button', { name: 'Confirm round' })).toBeDisabled();
});

test('card order: 0→12 or 12→0, remembered after a reload; selected cards stay selected (FR-8 AC-13)', async ({ page }) => {
  await openApp(page, `#/play/${FLIP7_CARDS.matches[0]!.id}`, FLIP7_CARDS);
  await pickForCards(page, 'Alex');
  const group = page.getByRole('group', { name: "Alex's cards" });
  const order = () => group.getByRole('button', { name: /^Card \d+$/ }).evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  const toggle = group.getByRole('button', { name: /^Cards (0 to 12|12 to 0)\./ });
  await expect(toggle).toHaveAccessibleName('Cards 0 to 12. Tap to show 12 to 0.');
  expect((await order())[0]).toBe('Card 0');
  await toggle.click();
  await expect(toggle).toHaveAccessibleName('Cards 12 to 0. Tap to show 0 to 12.');
  expect(await order()).toEqual(Array.from({ length: 13 }, (_, i) => `Card ${12 - i}`));
  // Alex's 3, 7 and 12 are still selected, and the sum is unchanged.
  for (const n of [3, 7, 12]) await expect(group.getByRole('button', { name: `Card ${n}`, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Round sum')).toHaveText('(3+7+12) + 4 =26');
  // The modifiers and the other buttons stay where they were.
  await expect(group.getByRole('button', { name: '+2', exact: true })).toBeVisible();
  await page.reload();
  await pickForCards(page, 'Alex');
  expect((await order())[0]).toBe('Card 12');
  await toggle.click();
  expect((await order())[0]).toBe('Card 0');
});
