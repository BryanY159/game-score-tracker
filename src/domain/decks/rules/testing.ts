import { rulesTable, type RulesCtx, type RulesState } from './engine';

/**
 * Tests only (2027-01-02): take every waiting tap-to-take card, as the drawing player tapping.
 * For tests about what forced draws do; tapDraw.test.ts covers taking them one tap at a time.
 */
export function takeAll(s: RulesState, ctx: RulesCtx): RulesState {
  let t = s;
  for (let i = 0; i < 100 && t.pending?.kind === 'draws'; i++) t = rulesTable(t, { type: 'tapDraw', by: t.pending.who }, ctx);
  return t;
}

/**
 * Tests only (2027-01-02, auto-resolve): the card id a test means to tap, or a placeholder when it
 * has already moved because the choice made itself (only one valid card). Tapping the placeholder
 * changes nothing; the test's end state still says which card moved.
 */
export const AUTO = '(picked automatically)';

/**
 * Tests only (auto-resolve): the choices that made themselves in the last action, in order:
 * "player:c" (the only valid player), "card:b:7" (the only valid card, from b), "fallback:a", "none:".
 */
export function autos(s: RulesState): string[] {
  return s.resolved.filter((r) => r.auto).map((r) => (r.auto === 'card' ? `card:${r.to}:${r.took!.label}` : `${r.auto}:${r.to ?? ''}`));
}
