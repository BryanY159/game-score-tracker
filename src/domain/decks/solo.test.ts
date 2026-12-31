import { describe, expect, it } from 'vitest';
import { recent, solo, startSolo } from './solo';
import type { CardType } from './types';

const types: CardType[] = [
  { id: 'a', label: 'A', color: 'red', count: 2 },
  { id: 'b', label: 'B', color: 'blue', count: 1 },
  { id: 'z', label: 'Z', color: 'teal', count: 0 },
];
const ids = (cs: { id: string }[]) => cs.map((c) => c.id);

describe('solo play (FR-21 AC-6)', () => {
  it('starts shuffled from the deck, count-0 types left out, the same for the same seed', () => {
    const s = startSolo(types, 9);
    expect(ids(s.deck).sort()).toEqual(['a#0', 'a#1', 'b#0']);
    expect(s.pile).toEqual([]);
    expect(startSolo(types, 9)).toEqual(s);
  });
  it('flip moves the top card onto the pile; an empty deck flips nothing', () => {
    let s = startSolo(types, 1);
    const top = s.deck[0]!;
    s = solo(s, { type: 'flip' }, types);
    expect(s.pile).toEqual([top]);
    s = solo(solo(s, { type: 'flip' }, types), { type: 'flip' }, types);
    expect(s.deck).toEqual([]);
    expect(solo(s, { type: 'flip' }, types)).toBe(s);
  });
  it('Undo returns the last flipped card to the top, so the next flip is the same card', () => {
    let s = solo(solo(startSolo(types, 2), { type: 'flip' }, types), { type: 'flip' }, types);
    const last = s.pile[1]!;
    s = solo(s, { type: 'undo' }, types);
    expect(s.deck[0]).toEqual(last);
    expect(s.pile.length).toBe(1);
    expect(solo(s, { type: 'flip' }, types).pile[1]).toEqual(last);
    const fresh = startSolo(types, 2);
    expect(solo(fresh, { type: 'undo' }, types)).toBe(fresh);
  });
  it('Shuffle in returns the pile to the deck and shuffles; Reset reshuffles the full deck', () => {
    let s = solo(solo(startSolo(types, 3), { type: 'flip' }, types), { type: 'flip' }, types);
    const inned = solo(s, { type: 'shuffleIn' }, types);
    expect(inned.pile).toEqual([]);
    expect(ids(inned.deck).sort()).toEqual(['a#0', 'a#1', 'b#0']);
    s = solo(inned, { type: 'flip' }, types);
    const reset = solo(s, { type: 'reset' }, types);
    expect(reset.pile).toEqual([]);
    expect(reset.deck.length).toBe(3);
  });
  it('the strip shows the last 8 flips, newest first', () => {
    const many: CardType[] = [{ id: 'n', label: '1', color: 'red', count: 10 }];
    let s = startSolo(many, 4);
    for (let i = 0; i < 10; i++) s = solo(s, { type: 'flip' }, many);
    const strip = recent(s);
    expect(strip.length).toBe(8);
    expect(strip[0]).toEqual(s.pile[9]);
    expect(strip[7]).toEqual(s.pile[2]);
  });
});
