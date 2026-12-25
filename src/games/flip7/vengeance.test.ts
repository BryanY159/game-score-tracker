import { describe, expect, it } from 'vitest';
import { editionOf, flip7Entries, flip7Score, hasFlip7, rulesOf, roundScores, toggleLucky13, toggleMinus, toggleNumber, type CardsRaw, type Flip7Raw } from './scoring';

const STANDARD = { edition: 'vengeance', brutal: false } as const;
const BRUTAL = { edition: 'vengeance', brutal: true } as const;
const cards = (c: number[], extra: Partial<CardsRaw> = {}): CardsRaw => ({ mode: 'cards', cards: c, mods: [], x2: false, bust: false, ...extra });

describe('With a Vengeance scoring (FR-8 AC-15)', () => {
  it('runs in order: 48 → ÷2 = 24 → −4 = 20 → Flip 7 +15 = 35', () => {
    // 7 different cards: 1+3+5+7+9+10+13 = 48.
    const r = cards([1, 3, 5, 7, 9, 10, 13], { divideBy2: true, minus: [4] });
    expect(hasFlip7(r)).toBe(true);
    expect(flip7Score(r, STANDARD)).toBe(35);
  });

  it('the Zero without a Flip 7 makes the number total 0; with a Flip 7 it scores normally', () => {
    expect(flip7Score(cards([0, 12, 9]), STANDARD)).toBe(0);
    expect(flip7Score(cards([0, 12, 9], { minus: [2] }), BRUTAL)).toBe(-2);
    const seven = cards([0, 1, 2, 3, 4, 5, 6]); // the Zero is one of the 7
    expect(hasFlip7(seven)).toBe(true);
    expect(flip7Score(seven, STANDARD)).toBe(21 + 15);
  });

  it('13 + Lucky 13 = 26, and both count toward a Flip 7', () => {
    expect(flip7Score(cards([13], { lucky13: true }), STANDARD)).toBe(26);
    const r = cards([13, 1, 2, 3, 4, 5], { lucky13: true });
    expect(hasFlip7(r)).toBe(true);
    expect(flip7Score(r, STANDARD)).toBe(13 + 13 + 15 + 15);
    // Lucky 13 toggles, and the seventh card is the last that can be added.
    expect(toggleLucky13(cards([13, 1, 2, 3, 4, 5])).lucky13).toBe(true);
    expect(toggleNumber(r, 9)).toBe(r);
  });

  it('÷2 rounds down', () => {
    expect(flip7Score(cards([4, 5, 6], { divideBy2: true }), STANDARD)).toBe(7); // 15 / 2 = 7.5
  });

  it('the round floors at 0 in standard; Brutal rounds can be negative', () => {
    const r = cards([3, 4], { minus: [10] });
    expect(flip7Score(r, STANDARD)).toBe(0);
    expect(flip7Score(r, BRUTAL)).toBe(-3);
    // A typed negative score: allowed in Brutal only.
    const typed: Flip7Raw = { mode: 'number', value: -8, bust: false, flip7: false };
    expect(flip7Score(typed, STANDARD)).toBe(0);
    expect(flip7Score(typed, BRUTAL)).toBe(-8);
  });

  it('a busted player scores 0, but in Brutal their minus cards still count', () => {
    const bust = toggleMinus(toggleMinus(cards([5], { bust: true }), 6), 2);
    expect(bust.minus).toEqual([6, 2]);
    expect(flip7Score(bust, STANDARD)).toBe(0);
    expect(flip7Score(bust, BRUTAL)).toBe(-8);
  });

  it('Brutal Flip 7: +15 to yourself, or −15 to another player (busted or not)', () => {
    const seven = cards([1, 2, 3, 4, 5, 6, 7]); // 28
    const sam = cards([8], { bust: true, minus: [2] });
    const bonus = roundScores([{ playerId: 'Alex', raw: { ...seven, flip7Choice: { type: 'bonus' } } }, { playerId: 'Sam', raw: sam }], BRUTAL);
    expect(bonus).toEqual({ Alex: 43, Sam: -2 });
    const penalty = roundScores([{ playerId: 'Alex', raw: { ...seven, flip7Choice: { type: 'penalty', targetPlayerId: 'Sam' } } }, { playerId: 'Sam', raw: sam }], BRUTAL);
    expect(penalty).toEqual({ Alex: 28, Sam: -17 });
    // Saved with the round-level score; standard Vengeance always takes +15.
    expect(flip7Entries([{ playerId: 'Alex', raw: { ...seven, flip7Choice: { type: 'penalty', targetPlayerId: 'Sam' } } }, { playerId: 'Sam', raw: sam }], STANDARD).map((e) => e.score)).toEqual([43, 0]);
  });

  it('old games load unchanged: no edition is Classic, and Classic scoring ignores Vengeance fields', () => {
    expect(rulesOf({})).toEqual({ edition: 'classic', brutal: false });
    expect(rulesOf({ edition: 'flipmas', brutal: true })).toEqual({ edition: 'flipmas', brutal: false });
    expect(rulesOf({ edition: 'vengeance', brutal: true })).toEqual({ edition: 'vengeance', brutal: true });
    expect(editionOf({ entryMode: 'cards' })).toBe('classic');
    expect(flip7Score(cards([3, 7, 12], { mods: [4] }))).toBe(26);
  });
});
