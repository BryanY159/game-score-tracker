import { describe, expect, it } from 'vitest';
import { projectRound, projectedTotals } from './projection';
import { ranks } from './badges';
import { rulesOf, roundScores, type Flip7Raw } from './scoring';
import { roundTotals } from '../rounds';
import { flip7Entries } from './scoring';
import type { Round } from '../../domain/types';

/** FR-8 AC-17: projected total = banked total + this round as entered now. */
type Cards = Extract<Flip7Raw, { mode: 'cards' }>;
const cards = (extra: Partial<Cards> = {}): Flip7Raw => ({ mode: 'cards', cards: [], mods: [], x2: false, bust: false, ...extra });
const project = (settings: Record<string, unknown>, banked: Record<string, number>, raws: Record<string, Flip7Raw>) => {
  const ids = Object.keys(raws);
  const points = roundScores(ids.map((id) => ({ playerId: id, raw: raws[id]! })), rulesOf(settings));
  return projectedTotals(banked, points, ids);
};

describe('projected totals', () => {
  it('Classic: number cards, a modifier and ×2; nothing entered adds nothing', () => {
    expect(project({}, { a: 38, b: 50 }, { a: cards({ cards: [3, 7, 12], mods: [4], x2: true }), b: cards() })).toEqual({ a: 86, b: 50 });
  });
  it('Classic: a Flip 7 adds its bonus, a bust adds 0', () => {
    expect(project({}, { a: 10, b: 20 }, { a: cards({ cards: [0, 1, 2, 3, 4, 5, 6] }), b: cards({ cards: [5], bust: true }) })).toEqual({ a: 46, b: 20 });
  });
  it('Flipmas: the Gift Card counts', () => {
    expect(project({ edition: 'flipmas' }, { a: 100 }, { a: cards({ cards: [2, 5], mods: [6], giftCard: true }) })).toEqual({ a: 123 });
  });
  it('Vengeance: ÷2, minus cards and the Zero', () => {
    // (13 + 9) ÷ 2 = 11, − 4 = 7.
    expect(project({ edition: 'vengeance' }, { a: 138 }, { a: cards({ cards: [13, 9], divideBy2: true, minus: [4] }) })).toEqual({ a: 145 });
    // The Zero makes the numbers 0, and standard Vengeance doesn't go below 0 for the round.
    expect(project({ edition: 'vengeance' }, { a: 138 }, { a: cards({ cards: [13, 0, 9], divideBy2: true, minus: [4] }) })).toEqual({ a: 138 });
  });
  it('Brutal: a received −15 lowers the target; totals go negative; a busted player keeps their minus cards', () => {
    const r = project(
      { edition: 'vengeance', brutal: true },
      { a: 50, b: 5, c: 20 },
      {
        a: cards({ cards: [1, 2, 3, 4, 5, 6, 7], flip7Choice: { type: 'penalty', targetPlayerId: 'b' } }),
        b: cards({ cards: [3] }),
        c: cards({ cards: [8], bust: true, minus: [6] }),
      },
    );
    expect(r).toEqual({ a: 78, b: -7, c: 14 });
  });
});

describe('standings use projected totals', () => {
  it('ranks re-order mid-round', () => {
    const banked = { a: 100, b: 90 };
    const proj = project({}, banked, { a: cards(), b: cards({ cards: [12] }) });
    const rows = (t: Record<string, number>) => Object.keys(t).map((id) => ({ playerId: id, total: t[id]!, target: 200 }));
    expect(ranks(rows(banked))).toEqual({ a: 1, b: 2 });
    expect(ranks(rows(proj))).toEqual({ a: 2, b: 1 });
  });
  it('"more to win" is worked out from the same projected value', () => {
    const banked = { a: 190, b: 180 };
    const raws = { a: cards({ cards: [12] }), b: cards({ cards: [5] }) };
    const proj = project({}, banked, raws);
    expect(proj).toEqual({ a: 202, b: 185 });
    const p = projectRound(Object.keys(raws).map((id) => ({ playerId: id, name: id, total: banked[id as 'a']!, target: 200, raw: raws[id as 'a']! })))!;
    expect(p.leaderId).toBe('a');
    // b needs 202 − 185 + 1 more round points to pass a's projected 202.
    expect(p.standings.b).toMatchObject({ kind: 'chasing', win: 18 });
  });
  it('Confirm round makes the projected total the banked total', () => {
    const rules = rulesOf({ edition: 'vengeance', brutal: true });
    const raws = [
      { playerId: 'a', raw: cards({ cards: [1, 2, 3, 4, 5, 6, 7], flip7Choice: { type: 'penalty', targetPlayerId: 'b' } }) },
      { playerId: 'b', raw: cards({ cards: [3], minus: [2] }) },
    ];
    const banked = { a: 40, b: 10 };
    const proj = projectedTotals(banked, roundScores(raws, rules), ['a', 'b']);
    const round = (n: number, entries: Round['entries']): Round => ({ id: `r${n}`, createdAt: 0, updatedAt: 0, deletedAt: null, matchId: 'm', number: n, dealerPlayerId: null, confirmed: true, entries });
    const before = round(1, [
      { playerId: 'a', score: 40 },
      { playerId: 'b', score: 10 },
    ] as Round['entries']);
    expect(roundTotals(['a', 'b'], [before, round(2, flip7Entries(raws, rules))])).toEqual(proj);
  });
});
