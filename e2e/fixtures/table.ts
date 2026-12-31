import type { Locator, Page } from '@playwright/test';
import { tableLayout, type LayoutId } from '../../src/domain/decks/seating';
import { startTable, table, type TableAction } from '../../src/domain/decks/table';
import { SESSION_KEY, type TablePlayer, type TableSession } from '../../src/domain/decks/tableSession';
import type { CardType } from '../../src/domain/decks/types';
import { PRESET_PREFIX, STANDARD_52 } from '../../src/domain/decks/presets';

/** Synthetic table players (CLAUDE.md): guests that exist only in the test. */
export const SEATED: TablePlayer[] = [
  { id: 'p-ann', name: 'Ann', emoji: '🦊', color: 'blue' },
  { id: 'p-bo', name: 'Bo', emoji: '🐢', color: 'red' },
  { id: 'p-cy', name: 'Christopher', emoji: '🦉', color: 'green' },
  { id: 'p-dee', name: 'Dee', emoji: '🐙', color: 'gold' },
];

/** A table session as the app keeps it in sessionStorage, built with the real engine and a fixed seed. */
export function tableSession(n: number, opts: { landscape?: boolean; phase?: 'seats' | 'play'; actions?: (ids: string[]) => TableAction[]; types?: CardType[]; deckId?: string; layout?: LayoutId } = {}): TableSession {
  const players = SEATED.slice(0, n);
  const ids = players.map((p) => p.id);
  const layout = tableLayout(n, opts.landscape ?? false, opts.layout);
  const rotations = Object.fromEntries(layout.slots.map((s) => [ids[s.seat]!, s.facing]));
  const state = (opts.actions?.(ids) ?? []).reduce(table, startTable(opts.types ?? STANDARD_52.cards, ids, ids[0]!, 42));
  return { v: 1, deckId: opts.deckId ?? PRESET_PREFIX + STANDARD_52.key, players, rotations, ...(opts.layout ? { layout: opts.layout } : {}), phase: opts.phase ?? 'play', state };
}

/** Puts a table in this tab's session copy and reloads onto it (FR-21 AC-18). */
export async function seatTable(page: Page, s: TableSession) {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto(`./#/decks/${s.deckId}/table`);
  await page.reload();
  await page.getByRole('heading', { name: s.phase === 'seats' ? 'Seats' : 'Table' }).waitFor();
  // Two frames: the areas size themselves, then their hands fit to that size.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Each player draws `rounds` times, starting with the first. */
export const draws = (rounds: number) => (ids: string[]) => Array.from({ length: rounds * ids.length }, (_, i): TableAction => ({ type: 'draw', by: ids[i % ids.length]! }));

/** A point on empty space in the area (not a card or button), found in the page so rotation doesn't matter. */
export async function emptyPoint(a: Locator) {
  const p = await a.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let fy = 0.9; fy > 0.1; fy -= 0.05)
      for (let fx = 0.9; fx > 0.1; fx -= 0.05) {
        const x = r.left + r.width * fx;
        const y = r.top + r.height * fy;
        const hit = document.elementFromPoint(x, y);
        if (hit && el.contains(hit) && !hit.closest('button, [data-deck-card], svg')) return { x, y };
      }
    return null;
  });
  if (!p) throw new Error('no empty space in the area');
  return p;
}

/** The app's iPad-landscape test (useLandscape), for building a session that matches the viewport. */
export const isLandscape = (page: Page) => {
  const v = page.viewportSize();
  return !!v && v.width >= 1024 && v.width > v.height;
};
