import { describe, expect, it } from 'vitest';
import { cardValue, handOrderOf, labelNumber, sortHand, typeIdOf } from './handOrder';
import type { Card, CardType } from './types';

const ty = (id: string, label: string, extra: Partial<CardType> & { kind?: 'number' | 'modifier' | 'action'; points?: number } = {}) => ({
  id,
  label,
  color: 'red' as const,
  count: 1,
  ...extra,
});
const card = (typeId: string, k: number, label: string): Card => ({ id: `${typeId}#${k}`, label, color: 'red' });
const labels = (cs: Card[]) => cs.map((c) => c.label);

describe('hand order (FR-21 AC-20)', () => {
  it('reads the number in a label', () => {
    expect(labelNumber('−3')).toBe(-3);
    expect(labelNumber('-3')).toBe(-3);
    expect(labelNumber('+4')).toBe(4);
    expect(labelNumber('×2')).toBe(2);
    expect(labelNumber('10♥')).toBe(10);
    expect(labelNumber('0')).toBe(0);
    expect(labelNumber('A♠')).toBeNull();
    expect(labelNumber('½')).toBeNull();
  });
  it('points win over the label', () => {
    expect(cardValue({ label: 'K', points: 13 })).toBe(13);
    expect(cardValue({ label: '7', points: 0 })).toBe(0);
    expect(cardValue({ label: '7' })).toBe(7);
  });
  it('a card id names its type, even when the type id has a "#"', () => {
    expect(typeIdOf({ id: 'a#b#3', label: 'x', color: 'red' })).toBe('a#b');
  });
  const types = [ty('n5', '5'), ty('m3', '−3'), ty('p4', '+4'), ty('x2', '×2'), ty('w', 'Wild'), ty('a', 'A'), ty('z', '0')];
  const hand = [card('n5', 0, '5'), card('w', 0, 'Wild'), card('m3', 0, '−3'), card('p4', 0, '+4'), card('a', 0, 'A'), card('x2', 0, '×2'), card('z', 0, '0'), card('n5', 1, '5')];
  it('Draw order leaves the hand as drawn', () => {
    expect(sortHand(hand, types, 'draw')).toEqual(hand);
  });
  it('high to low; labels with no number last, alphabetically', () => {
    expect(labels(sortHand(hand, types, 'high'))).toEqual(['5', '5', '+4', '×2', '0', '−3', 'A', 'Wild']);
  });
  it('low to high; labels with no number still last', () => {
    expect(labels(sortHand(hand, types, 'low'))).toEqual(['−3', '0', '×2', '+4', '5', '5', 'A', 'Wild']);
  });
  it('ties keep draw order (stable)', () => {
    const h = sortHand(hand, types, 'high');
    expect(h.filter((c) => c.label === '5').map((c) => c.id)).toEqual(['n5#0', 'n5#1']);
    const swapped = [hand[7]!, ...hand.slice(0, 7)];
    expect(
      sortHand(swapped, types, 'low')
        .filter((c) => c.label === '5')
        .map((c) => c.id),
    ).toEqual(['n5#1', 'n5#0']);
  });
  describe('value orders group by kind (numbers, modifiers, actions)', () => {
    const kinds = [
      ty('n5', '5', { kind: 'number', points: 5 }),
      ty('n1', '1', { kind: 'number', points: 1 }),
      ty('n9', '9', { kind: 'number', points: 9 }),
      ty('p8', '+8', { kind: 'modifier', mod: { op: 'plus', n: 8 } } as Partial<CardType>),
      ty('x2', '×2', { kind: 'modifier', mod: { op: 'times', n: 2 } } as Partial<CardType>),
      ty('s', 'Skip', { kind: 'action', action: { effect: 'skip', when: 'now', target: 'other' } } as Partial<CardType>),
      ty('d', 'D2', { kind: 'action', action: { effect: 'drawN', n: 2, when: 'now', target: 'other' } } as Partial<CardType>),
      ty('h', 'Hop', { kind: 'action', action: { effect: 'skip', when: 'now', target: 'other', asNumber: 6 } } as Partial<CardType>),
    ];
    const h = [
      card('s', 0, 'Skip'),
      card('p8', 0, '+8'),
      card('n5', 0, '5'),
      card('d', 0, 'D2'),
      card('x2', 0, '×2'),
      card('h', 0, 'Hop'),
      card('n9', 0, '9'),
      card('n1', 0, '1'),
    ];
    it('low to high: a +8 sorts with the modifiers, not as an 8; a number-valued action sorts as its number', () => {
      expect(labels(sortHand(h, kinds, 'low'))).toEqual(['1', '5', 'Hop', '9', '×2', '+8', 'Skip', 'D2']);
    });
    it('high to low: the same groups, values reversed; actions stay in draw order', () => {
      expect(labels(sortHand(h, kinds, 'high'))).toEqual(['9', 'Hop', '5', '1', '+8', '×2', 'Skip', 'D2']);
    });
    it('a deck without kinds is all numbers', () => {
      expect(labels(sortHand(hand, types, 'low'))).toEqual(['−3', '0', '×2', '+4', '5', '5', 'A', 'Wild']);
    });
  });
  it('does not change the hand it is given', () => {
    const copy = [...hand];
    sortHand(hand, types, 'high');
    expect(hand).toEqual(copy);
  });
  it('an older deck, or an unknown value, is Draw order; the retired Grouped is Low to high', () => {
    expect(handOrderOf({})).toBe('draw');
    expect(handOrderOf({ handOrder: 'sideways' })).toBe('draw');
    expect(handOrderOf({ handOrder: 'grouped' })).toBe('low');
    expect(handOrderOf({ handOrder: 'high' })).toBe('high');
  });
});
