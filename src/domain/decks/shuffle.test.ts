import { describe, expect, it } from 'vitest';
import { nextSeed, seeded, shuffle } from './shuffle';

describe('seeded shuffle (FR-21)', () => {
  const items = Array.from({ length: 52 }, (_, i) => i);
  it('the same seed gives the same order; another seed another', () => {
    expect(shuffle(items, seeded(42))).toEqual(shuffle(items, seeded(42)));
    expect(shuffle(items, seeded(42))).not.toEqual(shuffle(items, seeded(43)));
  });
  it('is a permutation and leaves the input alone', () => {
    const copy = [...items];
    const out = shuffle(items, seeded(7));
    expect(items).toEqual(copy);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(out).not.toEqual(items);
  });
  it('values in [0, 1) and a chainable next seed', () => {
    const r = seeded(1);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(nextSeed(seeded(5))).toBe(nextSeed(seeded(5)));
  });
  it('empty and single-card decks', () => {
    expect(shuffle([], seeded(1))).toEqual([]);
    expect(shuffle(['a'], seeded(1))).toEqual(['a']);
  });
});
