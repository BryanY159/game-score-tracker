import { describe, expect, it } from 'vitest';
import { blankRaw, flip7Entry, flip7Score, hasFlip7, isEntered, rawOf, toggleGiftCard, toggleMod, toggleNumber, toggleX2, editionOf, GIFT_CARD, type Flip7Raw } from './scoring';
import { flip7Details } from './stats';
import { roundsResult } from '../rounds';
import type { MatchEvent, Round } from '../../domain/types';

type Cards = Extract<Flip7Raw, { mode: 'cards' }>;
const cards = (c: number[], mods: number[] = [], x2 = false, bust = false): Cards => ({ mode: 'cards', cards: c, mods, x2, bust });
const num = (value: number | null, flip7 = false, bust = false): Flip7Raw => ({ mode: 'number', value, flip7, bust });

describe('Flip 7 Number mode (FR-8 AC-1)', () => {
  it('scores the typed value, 0 on Bust, +15 with Flip 7!', () => {
    expect(flip7Score(num(23))).toBe(23);
    expect(flip7Score(num(23, false, true))).toBe(0);
    expect(flip7Score(num(43, true))).toBe(58);
    expect(hasFlip7(num(43, true))).toBe(true);
  });
  it('knows when a player has entered something', () => {
    expect(isEntered(blankRaw('number'))).toBe(false);
    expect(isEntered(num(0))).toBe(true);
    expect(isEntered(num(null, false, true))).toBe(true);
  });
});

describe('Flip 7 Cards mode (FR-8 AC-2)', () => {
  it('adds number cards and modifiers', () => {
    expect(flip7Score(cards([3, 7, 12], [4]))).toBe(26);
  });
  it('×2 doubles number cards only, not modifiers (spec C-7)', () => {
    expect(flip7Score(cards([3, 7, 12], [4, 10], true))).toBe(2 * 22 + 14);
  });
  it('7 different numbers is a Flip 7, detected automatically: +15', () => {
    const r = cards([0, 1, 2, 3, 4, 5, 6]);
    expect(hasFlip7(r)).toBe(true);
    expect(flip7Score(r)).toBe(21 + 15);
    expect(flip7Score(cards([0, 1, 2, 3, 4, 5, 6], [2], true))).toBe(42 + 2 + 15);
  });
  it('tapping a number card toggles it: a second tap removes it and the score goes back', () => {
    const start = cards([5], [4]);
    const on = toggleNumber(start, 8);
    expect(on).toEqual(cards([5, 8], [4]));
    expect(flip7Score(on)).toBe(17);
    const off = toggleNumber(on, 8);
    expect(off).toEqual(start);
    expect(flip7Score(off)).toBe(flip7Score(start));
    expect(toggleNumber(cards([5, 8]), 5)).toEqual(cards([8])); // no "Bust?": a repeat just unselects
  });
  it('unselecting the 7th card removes the Flip 7 bonus', () => {
    const seven = cards([0, 1, 2, 3, 4, 5, 6]);
    expect(flip7Score(seven)).toBe(21 + 15);
    const six = toggleNumber(seven, 6);
    expect(hasFlip7(six)).toBe(false);
    expect(flip7Score(six)).toBe(15);
    expect(flip7Entry('a', six).flags).toEqual([]);
  });
  it('no new cards after a Flip 7 or a bust (removing one still works after a Flip 7)', () => {
    const seven = cards([0, 1, 2, 3, 4, 5, 6]);
    expect(toggleNumber(seven, 9)).toBe(seven);
    const bust = cards([3], [], false, true);
    expect(toggleNumber(bust, 9)).toBe(bust);
    expect(toggleNumber(bust, 3)).toBe(bust);
    expect(toggleMod(bust, 4)).toBe(bust);
  });
  it('modifiers and ×2 toggle, and the score goes back', () => {
    const start = cards([3, 7]);
    expect(toggleMod(start, 4)).toMatchObject({ mods: [4] });
    expect(toggleMod(toggleMod(start, 4), 4)).toEqual(start);
    expect(flip7Score(toggleX2(start))).toBe(20);
    expect(toggleX2(toggleX2(start))).toEqual(start);
  });
  it('a bust scores 0 and is flagged', () => {
    expect(flip7Entry('a', cards([3, 7], [], false, true))).toMatchObject({ score: 0, flags: ['bust'] });
    expect(flip7Entry('a', cards([0, 1, 2, 3, 4, 5, 6])).flags).toEqual(['flip7']);
  });
});


const round = (n: number, scores: Record<string, number | 'bust' | 'flip7'>): Round => ({
  id: `r${n}`,
  createdAt: n,
  updatedAt: n,
  deletedAt: null,
  matchId: 'm',
  number: n,
  dealerPlayerId: null,
  confirmed: true,
  entries: Object.entries(scores).map(([playerId, v]) =>
    v === 'bust'
      ? flip7Entry(playerId, num(null, false, true))
      : v === 'flip7'
        ? flip7Entry(playerId, num(45, true))
        : flip7Entry(playerId, num(v)),
  ),
});

describe('Flip 7 tie: play another round (FR-11 AC-4)', () => {
  const seats = ['alex', 'sam', 'jordan'].map((playerId) => ({ playerId, target: 200 }));
  // After the last round: Alex 212, Sam 212 (+12 each), Jordan 185.
  const rounds = [round(1, { alex: 112, sam: 112, jordan: 85 }), round(2, { alex: 100, sam: 100, jordan: 100 })];
  const extra = (afterRounds: number): MatchEvent => ({ type: 'extraRound', afterRounds, at: 0 });

  it('a tie on margin and total stays unresolved', () => {
    const r = roundsResult(seats, rounds, []);
    expect(r.over).toBe(true);
    expect(r.ranking.unresolvedTie).toEqual(['alex', 'sam']);
  });

  it('choosing "Play another round" reopens the game for everyone', () => {
    const r = roundsResult(seats, rounds, [extra(2)]);
    expect(r).toMatchObject({ over: false, extraRound: true });
  });

  it('the extra round adds to running totals; Jordan can pass Sam; Alex wins', () => {
    // Alex scores 20, Sam busts, Jordan scores 30.
    const r = roundsResult(seats, [...rounds, round(3, { alex: 20, sam: 'bust', jordan: 30 })], [extra(2)]);
    expect(r.over).toBe(true);
    expect(r.ranking.rows.map((x) => [x.playerId, x.total, x.margin, x.place, x.isWinner])).toEqual([
      ['alex', 232, 32, 1, true],
      ['jordan', 215, 15, 2, false],
      ['sam', 212, 12, 3, false],
    ]);
  });

  it('a player who was not tied can win the extra round', () => {
    const r = roundsResult(seats, [...rounds, round(3, { alex: 0, sam: 0, jordan: 60 })], [extra(2)]);
    expect(r.ranking.rows[0]).toMatchObject({ playerId: 'jordan', total: 245, isWinner: true });
  });

  it('if it is still tied, the tie comes back, as many times as needed', () => {
    const r = roundsResult(seats, [...rounds, round(3, { alex: 10, sam: 10, jordan: 0 })], [extra(2)]);
    expect(r.over).toBe(true);
    expect(r.ranking.unresolvedTie).toEqual(['alex', 'sam']);
    const again = roundsResult(seats, [...rounds, round(3, { alex: 10, sam: 10, jordan: 0 })], [extra(2), extra(3)]);
    expect(again.extraRound).toBe(true);
  });
});

describe('saved Flip 7 details (FR-8 AC-5)', () => {
  it('counts Flip 7s and busts, and the round each 200-target player reached 200', () => {
    const d = flip7Details(
      [
        { playerId: 'a', target: 200 },
        { playerId: 'b', target: 250 },
      ],
      [round(1, { a: 'flip7', b: 'bust' }), round(2, { a: 100, b: 'flip7' }), round(3, { a: 50, b: 200 })],
    );
    expect(d.a).toEqual({ flip7Count: 1, busts: 0, roundsTo200: 3 });
    // Handicap target: not counted for "fewest rounds to 200" (A-4).
    expect(d.b).toEqual({ flip7Count: 1, busts: 1, roundsTo200: null });
  });
});

describe('games saved before the card-selector change (FR-8 AC-9, M13)', () => {
  it('number-mode and cards-mode raw entries still read and score the same', () => {
    const typed = { playerId: 'a', score: 58, raw: { mode: 'number', value: 43, bust: false, flip7: true }, flags: ['flip7'] };
    const carded = { playerId: 'b', score: 26, raw: { mode: 'cards', cards: [3, 7, 12], mods: [4], x2: false, bust: false }, flags: [] };
    // Whatever entry mode the game was set to, each entry keeps its own.
    for (const mode of ['number', 'cards'] as const) {
      expect(flip7Score(rawOf(typed, mode))).toBe(58);
      expect(flip7Score(rawOf(carded, mode))).toBe(26);
    }
    expect(flip7Entry('a', rawOf(typed, 'cards'))).toEqual(typed);
    expect(flip7Entry('b', rawOf(carded, 'number'))).toEqual(carded);
  });

  it('an entry with no raw (or an unknown one) reads as blank, not as an error', () => {
    expect(isEntered(rawOf(undefined, 'cards'))).toBe(false);
    expect(isEntered(rawOf({ playerId: 'x', score: 0, raw: { weird: true }, flags: [] }, 'cards'))).toBe(false);
  });
});

describe('12 Days of Flipmas: Gift Card (FR-8 AC-10)', () => {
  it('adds a flat 10 after ×2, like the other modifiers', () => {
    // (3 + 7) × 2 = 20, then +10 from the Gift Card.
    const r = toggleGiftCard(cards([3, 7], [], true));
    expect(r.giftCard).toBe(true);
    expect(flip7Score(r)).toBe(20 + GIFT_CARD);
  });
  it('stacks with the regular +10 modifier', () => {
    const r = toggleGiftCard(cards([3, 7], [10]));
    expect(flip7Score(r)).toBe(10 + 10 + 10);
    expect(r.mods).toEqual([10]); // kept apart from the modifiers
  });
  it('toggling it off removes the 10', () => {
    const start = cards([5], [4]);
    const on = toggleGiftCard(start);
    expect(flip7Score(on)).toBe(19);
    const off = toggleGiftCard(on);
    expect(flip7Score(off)).toBe(9);
    expect(off.giftCard).toBe(false);
  });
  it('counts as an entry on its own, does nothing after a bust, and is saved in the raw entry', () => {
    expect(isEntered(toggleGiftCard(cards([])))).toBe(true);
    const bust = cards([3], [], false, true);
    expect(toggleGiftCard(bust)).toBe(bust);
    expect(flip7Entry('a', toggleGiftCard(cards([3]))).raw).toMatchObject({ giftCard: true });
  });
  it('a round saved without the flag scores as before', () => {
    expect(flip7Score(cards([3, 7], [4]))).toBe(14);
  });
});

describe('edition (FR-3 AC-5)', () => {
  it('an old game with no edition is Classic', () => {
    expect(editionOf({})).toBe('classic');
    expect(editionOf(undefined)).toBe('classic');
    expect(editionOf({ entryMode: 'cards' })).toBe('classic');
    expect(editionOf({ edition: 'flipmas' })).toBe('flipmas');
  });
});

describe('no keypad (2026-12-26): old typed rounds keep scoring beside card rounds', () => {
  it('totals for a game mixing typed and card-entered rounds are unchanged', async () => {
    const { roundTotals } = await import('../rounds');
    const { flip7Entries, rulesOf } = await import('./scoring');
    const typed = (value: number | null, extra: Partial<Extract<Flip7Raw, { mode: 'number' }>> = {}): Flip7Raw => ({ mode: 'number', value, bust: false, flip7: false, ...extra });
    const cards = (c: number[], extra: Partial<Extract<Flip7Raw, { mode: 'cards' }>> = {}): Flip7Raw => ({ mode: 'cards', cards: c, mods: [], x2: false, bust: false, ...extra });
    const round = (n: number, entries: { playerId: string; raw: Flip7Raw }[], rules = rulesOf({})): Round => ({
      id: `r${n}`,
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
      matchId: 'm',
      number: n,
      dealerPlayerId: null,
      confirmed: true,
      entries: flip7Entries(entries, rules),
    });
    const rounds = [
      round(1, [
        { playerId: 'a', raw: typed(31) },
        { playerId: 'b', raw: typed(20, { flip7: true }) },
      ]),
      round(2, [
        { playerId: 'a', raw: cards([3, 7, 12], { mods: [4], x2: true }) },
        { playerId: 'b', raw: typed(null, { bust: true }) },
      ]),
      round(3, [
        { playerId: 'a', raw: cards([5], { bust: true }) },
        { playerId: 'b', raw: cards([0, 1, 2, 3, 4, 5, 6]) },
      ]),
    ];
    // a: 31 + 48 + 0; b: 35 + 0 + 36.
    expect(roundTotals(['a', 'b'], rounds)).toEqual({ a: 79, b: 71 });
    // A typed round still reads back as typed (it stays out of card stats).
    expect(rawOf(rounds[0]!.entries[0], 'cards').mode).toBe('number');
  });
});
