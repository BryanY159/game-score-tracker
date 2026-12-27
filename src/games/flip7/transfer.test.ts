import { describe, expect, it } from 'vitest';
import { canTransfer, nextAfterTransfer, transferHands } from './transfer';
import { blankRaw, hasFlip7, rulesOf, type Flip7Raw } from './scoring';
import { isPending, pendingChoices } from './brutalChoice';

type Cards = Extract<Flip7Raw, { mode: 'cards' }>;
const c = (extra: Partial<Cards> = {}): Flip7Raw => ({ mode: 'cards', cards: [], mods: [], x2: false, bust: false, ...extra });
const ids = ['a', 'b', 'c', 'd'];
const empty = blankRaw('cards');

describe('Transfer a hand (FR-8 AC-18)', () => {
  it('moves A\u2019s hand into an empty B and clears A', () => {
    const hand = c({ cards: [3, 7, 12], mods: [4], x2: true });
    const r = transferHands({ a: hand, b: empty, c: empty, d: empty }, 'a', 'b')!;
    expect(r.b).toEqual(hand);
    expect(r.a).toEqual(empty);
  });
  it('swaps two hands as they are', () => {
    const ha = c({ cards: [5], giftCard: true });
    const hb = c({ cards: [9], lucky13: true, divideBy2: true, minus: [4] });
    const r = transferHands({ a: ha, b: hb }, 'a', 'b')!;
    expect([r.a, r.b]).toEqual([hb, ha]);
  });
  it('pulls B\u2019s hand into an empty A', () => {
    const hb = c({ cards: [0, 2] });
    const r = transferHands({ a: empty, b: hb }, 'a', 'b')!;
    expect([r.a, r.b]).toEqual([hb, empty]);
  });
  it('does nothing when neither has a hand', () => {
    expect(canTransfer({ a: empty, b: empty }, 'a', 'b')).toBe(false);
    expect(transferHands({ a: empty, b: empty }, 'a', 'b')).toBeNull();
  });
  it('Bust and a Flip 7 move with the hand; in Brutal the pending choice follows it', () => {
    const bust = c({ cards: [6], bust: true, minus: [6] });
    const flip = c({ cards: [1, 2, 3, 4, 5, 6, 7] });
    const r = transferHands({ a: bust, b: flip }, 'a', 'b')!;
    expect(r.b!.bust).toBe(true);
    expect(hasFlip7(r.a!)).toBe(true);
    const brutal = rulesOf({ edition: 'vengeance', brutal: true });
    expect(pendingChoices(['a', 'b'], r, brutal)).toEqual(['a']);
  });
  it('an old round\u2019s saved Brutal choice is cleared when its Flip 7 moves, so it\u2019s chosen again', () => {
    const brutal = rulesOf({ edition: 'vengeance', brutal: true });
    const saved = c({ cards: [1, 2, 3, 4, 5, 6, 7], flip7Choice: { type: 'penalty', targetPlayerId: 'b' } });
    const r = transferHands({ a: saved, b: empty }, 'a', 'b')!;
    expect(r.b!.flip7Choice).toBeUndefined();
    expect(isPending(r.b!, brutal)).toBe(true);
  });
  it('Undo is the hands from before (a transfer is reversible)', () => {
    const before = { a: c({ cards: [4] }), b: c({ cards: [8] }), c: empty, d: empty };
    const after = transferHands(before, 'a', 'b')!;
    expect(transferHands(after, 'a', 'b')).toEqual(before);
  });
});

describe('who is selected after a transfer', () => {
  it('the next player after A with no hand, wrapping around', () => {
    const raws = { a: empty, b: c({ cards: [3] }), c: c({ cards: [2] }), d: empty };
    expect(nextAfterTransfer(ids, raws, 'a')).toBe('d');
    expect(nextAfterTransfer(ids, raws, 'c')).toBe('d');
    expect(nextAfterTransfer(ids, { ...raws, d: c({ cards: [1] }) }, 'c')).toBe('a'); // wraps to A itself
    expect(nextAfterTransfer(ids, { a: c({ cards: [5] }), b: empty, c: c(), d: empty }, 'd')).toBe('b');
  });
  it('everyone has a hand: A stays selected', () => {
    const all = Object.fromEntries(ids.map((id) => [id, c({ cards: [5] })]));
    expect(nextAfterTransfer(ids, all, 'b')).toBe('b');
  });
});
