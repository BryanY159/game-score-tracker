import { expect, type Page } from '@playwright/test';
import { openApp } from './app';
import { holdOn } from './hold';
import { installFlickerWatch, watched } from './flicker';
import { emptyPoint, seatTable } from '../fixtures/table';
import { LONG_NAMES, rng, stressDeck, stressSession, type Rng } from '../fixtures/stress';
import type { LayoutId } from '../../src/domain/decks/seating';
import type { RulesState } from '../../src/domain/decks/rules/engine';
import { SESSION_KEY } from '../../src/domain/decks/tableSession';

/**
 * The flicker hunt's player (2027-01-02): plays a seeded random rules game through the UI, one
 * step at a time, watching every area after each step (helpers/flicker.ts). A failure names the
 * seed and step.
 */
const MAX_STEPS = 160;

const state = (page: Page) => page.evaluate((k) => (JSON.parse(sessionStorage.getItem(k)!) as { rules: RulesState }).rules, SESSION_KEY);
const nameOf = (id: string) => LONG_NAMES.find((p) => p.id === id)!.name;
const area = (page: Page, id: string) => page.locator(`[data-area="${nameOf(id)}"]`);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function tapArea(page: Page, id: string) {
  const p = await emptyPoint(area(page, id));
  await page.mouse.click(p.x, p.y);
}
async function holdArea(page: Page, id: string) {
  const p = await emptyPoint(area(page, id));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

/** One step a player at the table could take now, chosen with `r`; a label for the report. */
async function step(page: Page, s: RulesState, r: Rng): Promise<string | 'done'> {
  if (s.scored) {
    if (s.gameOver) return 'done';
    await page.getByRole('button', { name: 'Next round' }).first().click();
    return 'next round';
  }
  if (s.roundEnd) {
    await page.getByRole('button', { name: 'End round' }).first().click();
    return 'end round';
  }
  if (s.bonusChoice) {
    const b = s.bonusChoice;
    await area(page, b.by)
      .getByRole('button', { name: `Take +${b.x}` })
      .click({ timeout: 8000 });
    return `${nameOf(b.by)} takes the bonus`;
  }
  const p = s.pending;
  if (p?.kind === 'target') {
    const to = r.pick(p.allowed);
    await holdOn(page.getByRole('button', { name: new RegExp(`^${esc(nameOf(to))}: `) }).first());
    return `${nameOf(p.by)} picks ${nameOf(to)}`;
  }
  if (p?.kind === 'take') {
    const cards = area(page, p.from).locator('[data-deck-card][role="button"]:not([aria-disabled="true"])');
    await cards.first().waitFor({ timeout: 8000 });
    const n = await cards.count();
    await cards.nth(r.int(0, n - 1)).click();
    return `${nameOf(p.by)} takes a card from ${nameOf(p.from)}`;
  }
  if (p?.kind === 'draws') {
    await area(page, p.who).locator('[data-tap-draw]').waitFor({ timeout: 8000 });
    await page.waitForTimeout(520);
    await tapArea(page, p.who);
    return `${nameOf(p.who)} taps to take (${p.left} left)`;
  }
  const who = s.active;
  if (!who) return 'done';
  await page.waitForTimeout(520); // the 500 ms gate between draws
  // A lifted card (the step before): Use it. Lifting and using are two actions, watched one at a time.
  const use = area(page, who).getByRole('button', { name: 'Use' });
  if (await use.isVisible()) {
    await use.click();
    return `${nameOf(who)} uses a kept card`;
  }
  const kept = area(page, who).locator('[data-deck-card][role="button"]');
  if ((await kept.count()) && r.chance(0.2)) {
    await kept.nth(r.int(0, (await kept.count()) - 1)).click();
    return `${nameOf(who)} taps a card`;
  }
  if (!s.aon[who] && r.chance(0.25)) {
    await holdArea(page, who);
    return `${nameOf(who)} stays`;
  }
  await tapArea(page, who);
  return `${nameOf(who)} draws`;
}

/** Plays the seeded game to its end (or `maxSteps`), failing on flicker or a table that stops responding. */
export async function play(page: Page, seed: number, n: number, layout: LayoutId, maxSteps = MAX_STEPS) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installFlickerWatch(page);
  const r = rng(seed);
  const d = stressDeck(r);
  await openApp(page, '#/decks', { decks: [d] });
  await seatTable(page, stressSession(d, n, layout, seed));
  let same = 0;
  let before = JSON.stringify(await state(page));
  for (let i = 1; i <= maxSteps; i++) {
    const s = JSON.parse(before) as RulesState;
    let label = '';
    const problem = await watched(page, async () => {
      label = await step(page, s, r);
    });
    if (label === 'done') return;
    expect(problem, `seed ${seed}, step ${i} (${label}): ${problem}`).toBeNull();
    const now = JSON.stringify(await state(page));
    same = now === before ? same + 1 : 0;
    expect(same, `seed ${seed}, step ${i} (${label}): the table stopped responding`).toBeLessThan(4);
    before = now;
  }
}
