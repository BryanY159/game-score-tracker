import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import { layoutsFor } from '../src/domain/decks/seating';
import { seatTable } from './fixtures/table';
import { rulesDeck, rulesSession } from './fixtures/rulesTable';

/**
 * 2026-12-31 bug: on small screens an area holding a Shield flickered until the Shield was used.
 * Each area's header is sampled every frame for about 1 s: its layout (stacked or not, its size)
 * may settle once, but must never keep changing. Long names, 1 and 2+ Shields, every layout, 375×667.
 */
test.use({ viewport: { width: 375, height: 667 }, launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });
const LONG = ['Maximiliana', 'Bartholomew', 'Christopher', 'Evangelina'];

async function changes(page: Page): Promise<Record<string, number>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, number>>((done) => {
        const seen: Record<string, string> = {};
        const count: Record<string, number> = {};
        const t0 = performance.now();
        const tick = () => {
          document.querySelectorAll<HTMLElement>('[data-area]').forEach((a) => {
            const name = a.dataset.area!;
            const head = a.querySelector<HTMLElement>('[data-rotation] > div')!;
            const info = a.querySelector<HTMLElement>('[data-info]');
            const r = head.getBoundingClientRect();
            const key = `${!!a.querySelector('[data-stacked]')}|${Math.round(r.width)}x${Math.round(r.height)}|${info ? Math.round(info.getBoundingClientRect().height) : 0}|${a.querySelectorAll('[data-deck-card]').length}`;
            if (seen[name] !== undefined && seen[name] !== key) count[name] = (count[name] ?? 0) + 1;
            seen[name] = key;
          });
          if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
          else done(count);
        };
        requestAnimationFrame(tick);
      }),
  );
}

for (const n of [2, 3, 4])
  for (const layout of layoutsFor(n))
    for (const shieldsHeld of [1, 2])
      test(`${n} players, ${layout}, ${shieldsHeld} Shield${shieldsHeld > 1 ? 's' : ''}: the headers hold still`, async ({ page }) => {
        const d = rulesDeck({ bustOver: 40 });
        await openApp(page, '#/decks', { decks: [d] });
        // Ann draws a Shield (or two, a round apart), and a modifier note; every area shows Undo or a note.
        const order = shieldsHeld === 1 ? ['sh', 'n2', 'n3', 'x2', 'n4', 'n5', 'n6'] : ['sh', 'n2', 'n3', 'sh', 'n4', 'n5', 'x2'];
        const s = rulesSession(n, d, {
          layout,
          order,
          actions: (ids) => [...ids, ids[0]!].map((id): RulesAction => ({ type: 'draw', by: id })),
        });
        s.players = s.players.map((p, i) => ({ ...p, name: LONG[i]! }));
        await seatTable(page, s);
        await page.waitForTimeout(300);
        const c = await changes(page);
        // Settling once is fine; flipping back and forth isn't.
        for (const [name, k] of Object.entries(c)) expect(k, `${name} changed ${k} times in 1 s`).toBeLessThanOrEqual(1);
      });
