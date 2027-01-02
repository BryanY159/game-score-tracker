import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';

/**
 * 2027-01-02: tap to take forced cards. Make a player draw N and Draw again wait for the drawing
 * player to tap for each card; actions drawn along the way resolve before the next tap; a bust, the
 * bonus or no cards stop early; Undo reverses the whole action. Synthetic cards only.
 */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const act = (id: string, a: Partial<ActionSpec> & Pick<ActionSpec, 'effect'>): CardType => ({
  id,
  label: id,
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { when: 'now', target: 'other', ...a } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  ...[1, 2, 3, 4, 5].flatMap((n) => [act(`d${n}other`, { effect: 'drawN', n, target: 'other' }), act(`d${n}self`, { effect: 'drawN', n, target: 'self' })]),
  act('again', { effect: 'drawAgain', target: 'self' }),
  act('skipnext', { effect: 'skip', target: 'next' }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
  // A combo: draw 1 (chosen player), then skip them.
  act('d1skip', { effect: 'drawN', n: 1, then: [{ effect: 'skip', target: 'same1' }] }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, discard: string[] = []) {
  const ctx = { types: TYPES, rules: { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, ...rules } };
  let s = startRules(TYPES, SEATS, 'a', 7);
  s = { ...s, deck: deck.map(c), discard: discard.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => rulesTable(x, a, ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const tap = (by: string): RulesAction => ({ type: 'tapDraw', by });
const pick = (by: string, player: string): RulesAction => ({ type: 'choose', by, player });
const NUMS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];

describe('tap to take: Make a player draw N', () => {
  for (const turns of ['one', 'untilStay'] as const)
    for (const n of [1, 2, 3, 4, 5]) {
      it(`N=${n} on another player, ${turns}: nothing until they tap, one card per tap, then the turn passes by the Turns rule`, () => {
        const { s, go } = table([`d${n}other`, ...NUMS], { turns });
        let t = go(s, draw('a'), pick('a', 'b'));
        for (let i = 0; i < n; i++) {
          expect(t.pending).toMatchObject({ kind: 'draws', by: 'a', who: 'b', left: n - i, effect: 'drawN' });
          expect(labels(t, 'b')).toEqual(NUMS.slice(0, i).map((x) => x.slice(1)));
          // Only the drawing player's tap counts; nothing else happens meanwhile.
          expect(go(t, tap('a'))).toBe(t);
          expect(go(t, draw('a'))).toBe(t);
          expect(go(t, { type: 'stay', by: 'a' })).toBe(t);
          t = go(t, tap('b'));
        }
        expect(t.pending).toBeNull();
        expect(labels(t, 'b')).toEqual(NUMS.slice(0, n).map((x) => x.slice(1)));
        expect(t.active).toBe(turns === 'one' ? 'b' : 'a');
      });
    }
  it('on yourself: you tap for each', () => {
    const { s, go } = table(['d3self', ...NUMS]);
    let t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'a', left: 3 });
    t = go(t, tap('a'), tap('a'));
    expect(t.pending).toMatchObject({ left: 1 });
    t = go(t, tap('a'));
    expect(labels(t, 'a')).toEqual(['1', '2', '3']);
    expect(t.active).toBe('b');
  });
  it('an action drawn along the way resolves before the next tap', () => {
    // b taps: a Skip on the next player (c) resolves at once; b's next tap takes a 2.
    const { s, go } = table(['d2other', 'skipnext', 'n2', 'n3']);
    let t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.skipNext.c).toBe(true);
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'b', left: 1 });
    t = go(t, tap('b'));
    expect(labels(t, 'b')).toEqual(['2']);
  });
  it('an action that needs a choice mid-draw waits on it, then the taps go on', () => {
    // b's first tap takes a Draw 1 on another player: b picks c, c taps; then b's second tap.
    const { s, go } = table(['d2other', 'd1other', 'n4', 'n5']);
    let t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.pending).toMatchObject({ kind: 'target', by: 'b', effect: 'drawN' });
    t = go(t, pick('b', 'c'));
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'c', left: 1 });
    t = go(t, tap('c'));
    expect(labels(t, 'c')).toEqual(['4']);
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'b', left: 1 });
    t = go(t, tap('b'));
    expect(labels(t, 'b')).toEqual(['5']);
    expect(t.pending).toBeNull();
  });
  it('a bust stops the draws early', () => {
    const { s, go } = table(['d3other', 'n4', 'n5'], {}, { b: ['n4'] });
    const t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.status.b).toBe('bust');
    expect(t.pending).toBeNull();
    expect(t.deck.map((x) => x.label)).toEqual(['5']);
  });
  it('a Shield saves a bust and the draws go on', () => {
    const { s, go } = table(['d2other', 'n4', 'n5'], {}, { b: ['n4', 'shield'] });
    let t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.status.b).toBe('in');
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'b', left: 1 });
    t = go(t, tap('b'));
    expect(labels(t, 'b')).toEqual(['4', '5']);
  });
  it('the unique numbers bonus stops them, and ends the round', () => {
    const { s, go } = table(['d3other', 'n3', 'n4'], { bonus: { n: 3, x: 10 } }, { b: ['n1', 'n2'] });
    const t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.roundEnd).toBe('bonus');
    expect(t.pending).toBeNull();
  });
  it('no cards in the deck or the discard pile: the draws stop without a tap', () => {
    const { s, go } = table(['d3other', 'n1']);
    let t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    // The deck is empty and the Draw 3 card isn't in the discard pile yet (it's spent at the end).
    expect(t.pending).toBeNull();
    expect(labels(t, 'b')).toEqual(['1']);
    t = go(t, draw('b'));
    expect(t).toBeDefined();
  });
  it('the deck runs out (with that rule on): the round ends instead of waiting', () => {
    const { s, go } = table(['d2other', 'n1'], { endDeckOut: true });
    const t = go(s, draw('a'), pick('a', 'b'), tap('b'));
    expect(t.roundEnd).toBe('deckOut');
    expect(t.pending).toBeNull();
  });
  it('Undo reverses the whole action: the Draw N card and every card taken', () => {
    const { s, go } = table(['d3other', ...NUMS]);
    const start = go(s);
    let t = go(s, draw('a'), pick('a', 'b'), tap('b'), tap('b'));
    expect(t.last?.kind).toBe('draw');
    t = go(t, { type: 'undo' });
    expect(t.hands).toEqual(start.hands);
    expect(t.deck.map((x) => x.id)).toEqual(start.deck.map((x) => x.id));
    expect(t.pending).toBeNull();
    expect(t.active).toBe('a');
  });
  it('inside a combo: the step’s draws wait for taps, then the next step runs', () => {
    const { s, go } = table(['d1skip', 'n7']);
    let t = go(s, draw('a'), pick('a', 'c'));
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'c', left: 1 });
    expect(t.skipNext.c).toBe(false);
    t = go(t, tap('c'));
    expect(labels(t, 'c')).toEqual(['7']);
    expect(t.skipNext.c).toBe(true);
  });
});

describe('tap to take: Draw again', () => {
  for (const turns of ['one', 'untilStay'] as const)
    it(`waits for the drawer’s tap, then the turn passes by the Turns rule (${turns})`, () => {
      const { s, go } = table(['again', 'n5', 'n6'], { turns });
      let t = go(s, draw('a'));
      expect(t.pending).toMatchObject({ kind: 'draws', by: 'a', who: 'a', left: 1, effect: 'drawAgain' });
      expect(t.active).toBe('a');
      t = go(t, tap('a'));
      expect(labels(t, 'a')).toEqual(['5']);
      expect(t.active).toBe(turns === 'one' ? 'b' : 'a');
    });
  it('Deal to… (a manual action) still deals at once', () => {
    const { s, go } = table(['n1', 'n2', 'n3'], { allowManual: true });
    const t = go(s, { type: 'deal', by: 'a', n: 2, to: 'b' });
    expect(labels(t, 'b')).toEqual(['1', '2']);
    expect(t.pending).toBeNull();
  });
});
