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
