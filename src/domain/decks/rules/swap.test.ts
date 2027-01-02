import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { NOTE, rulesTable, shields, startRules, usable, type RulesAction, type RulesState } from './engine';
import { AUTO, autos } from './testing';
import { DEFAULT_RULES, normalizeDeck, stepTargetsOffered, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';

/** Swap between any two players (FR-22 AC-2, AC-6, AC-7, 2026-12-31). Synthetic generic cards only. */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const act = (id: string, a: Partial<ActionSpec> & Pick<ActionSpec, 'effect'>): CardType => ({
  id,
  label: id,
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { when: 'now', target: 'any', ...a } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  act('swap', { effect: 'swap' }),
  act('swapout', { effect: 'swap', targetOut: true }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
  act('kick', { effect: 'putOut', when: 'keep', target: 'other' }),
  act('hop5', { effect: 'skip', target: 'next', asNumber: 5 }),
  // A combo: swap, then put out the first player picked in the swap.
  {
    id: 'swapkick',
    label: 'SK',
    color: 'purple',
    count: 1,
    kind: 'action',
    action: { effect: 'swap', when: 'now', target: 'any', then: [{ effect: 'putOut', target: 'same1' }] } as ActionSpec,
  },
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c', 'd'];
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, status: Partial<RulesState['status']> = {}) {
  const ctx = { types: TYPES, rules: R(rules) };
  let s = startRules(TYPES, SEATS, 'a', 5);
  s = {
    ...s,
    deck: deck.map(c),
    hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) },
    status: { ...s.status, ...status } as RulesState['status'],
  };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => rulesTable(x, a, ctx), st);
  return { s, go };
}
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const hold = (player: string): RulesAction => ({ type: 'choose', by: 'a', player });
const tap = (t: RulesState, from: string, label: string): RulesAction => ({ type: 'choose', by: 'a', card: t.hands[from]!.find((x) => x.label === label)?.id ?? AUTO });
const labels = (t: RulesState, id: string) => t.hands[id]!.map((x) => x.label);
/** Pick `p1`, tap `l1`, pick `p2`, tap `l2`. */
function swap(m: ReturnType<typeof table>, t: RulesState, p1: string, l1: string, p2: string, l2?: string) {
  t = m.go(t, hold(p1));
  t = m.go(t, tap(t, p1, l1), hold(p2));
  return l2 ? m.go(t, tap(t, p2, l2)) : t;
}

describe('Swap between any two players', () => {
  it('between the drawer and another player', () => {
    const m = table(['swap'], {}, { a: ['n1'], b: ['n2'] });
    const t = swap(m, m.go(m.s, draw('a')), 'a', '1', 'b', '2');
    expect(labels(t, 'a')).toEqual(['2']);
    expect(labels(t, 'b')).toEqual(['1']);
    expect(t.pending).toBeNull();
    expect(t.active).toBe('b');
  });
  it('between two other players; the drawer keeps their hand', () => {
    const m = table(['swap'], {}, { a: ['n9'], b: ['n2', 'n3'], c: ['n4'] });
    let t = m.go(m.s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['a', 'b', 'c'] });
    t = m.go(t, hold('b'));
    expect(t.pending).toMatchObject({ kind: 'take', from: 'b' });
    t = m.go(t, tap(t, 'b', '3'));
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['a', 'c'], swap: { first: { from: 'b' } } });
    t = m.go(t, hold('c'));
    t = m.go(t, tap(t, 'c', '4'));
    expect(labels(t, 'a')).toEqual(['9']);
    expect(labels(t, 'b')).toEqual(['2', '4']);
    expect(labels(t, 'c')).toEqual(['3']);
  });
  it('never the same player twice', () => {
    const m = table(['swap'], {}, { a: ['n1'], b: ['n2', 'n3'] });
    let t = m.go(m.s, draw('a'), hold('b'));
    t = m.go(t, tap(t, 'b', '2'));
    expect(m.go(t, hold('b'))).toBe(t);
    // An empty hand isn't a second player while a two-card swap is possible: only a, with one card (both automatic).
    expect(autos(t)).toEqual(['card:a:1']);
    expect(labels(t, 'a')).toEqual(['2']);
    expect(labels(t, 'b')).toEqual(['3', '1']);
  });
  it('out players: only where the card may target them; bust players never', () => {
    const hands = { a: ['n1'], b: ['n2'], c: ['n3'] };
    const off = table(['swapout'], { outTargets: 'off' }, hands, { b: 'stayed', c: 'bust' });
    // Only a has cards and can be picked: a one-way move to d (in, empty).
    expect(autos(off.go(off.s, draw('a')))).toEqual(['card:a:1', 'player:d']);
    const on = table(['swapout'], { outTargets: 'perCard' }, hands, { b: 'stayed', c: 'bust' });
    expect(on.go(on.s, draw('a')).pending).toMatchObject({ allowed: ['a', 'b'], swap: {} });
    const all = table(['swap'], { outTargets: 'all' }, hands, { b: 'putOut', c: 'bust' });
    expect(all.go(all.s, draw('a')).pending).toMatchObject({ allowed: ['a', 'b'] });
    // Negatives count on a bust doesn't open Swap to bust players.
    const neg = table(['swap'], { negOnBust: true }, hands, { c: 'bust' });
    expect(neg.go(neg.s, draw('a')).pending).toMatchObject({ allowed: ['a', 'b'] });
  });
  it('Shields follow Shields can be stolen, on both sides', () => {
    const on = table(['swap'], {}, { a: ['n1'], b: ['shield'] });
    let t = swap(on, on.go(on.s, draw('a')), 'b', 'shield', 'a', '1');
    expect(shields(t, IX, 'a')).toBe(1);
    expect(labels(t, 'b')).toEqual(['1']);
    const off = table(['swap'], { stealShields: false }, { a: ['n1', 'shield'], b: ['shield', 'n2'] });
    t = off.go(off.s, draw('a'), hold('a'));
    expect(off.go(t, tap(t, 'a', 'shield'))).toBe(t);
    t = off.go(t, tap(t, 'a', '1'), hold('b'));
    expect(off.go(t, tap(t, 'b', 'shield'))).toBe(t);
    t = off.go(t, tap(t, 'b', '2'));
    expect(labels(t, 'a')).toEqual(['shield', '2']);
  });
  it('one-way when no two-card swap is possible: a card moves to an empty hand', () => {
    const m = table(['swap'], {}, { c: ['n5', 'n6'] });
    let t = m.go(m.s, draw('a'));
    // Only c has cards: picked automatically, straight to c's cards.
    expect(t.pending).toMatchObject({ kind: 'take', from: 'c', swap: { oneWay: true } });
    t = m.go(t, hold('c'));
    t = m.go(t, tap(t, 'c', '6'));
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['a', 'b', 'd'] });
    t = m.go(t, hold('d'));
    expect(labels(t, 'c')).toEqual(['5']);
    expect(labels(t, 'd')).toEqual(['6']);
    expect(t.pending).toBeNull();
  });
  it('no possible move: no cards anywhere, or no one to receive', () => {
    const none = table(['swap', 'n1']);
    const t = none.go(none.s, draw('a'));
    expect(t.notes).toContain(NOTE.noTarget);
    expect(t.pending).toBeNull();
    // Only a is in and holds cards; the others are bust: no receiver.
    const alone = table(['swap'], {}, { a: ['n1'] }, { b: 'bust', c: 'bust', d: 'bust' });
    expect(alone.go(alone.s, draw('a')).notes).toContain(NOTE.noTarget);
  });
  it('moved cards count at once: either player can bust', () => {
    // b gets a 7 while holding a 7.
    const m = table(['swap'], {}, { a: ['n7', 'n1'], b: ['n7', 'n2'], c: ['n2'] });
    let t = swap(m, m.go(m.s, draw('a')), 'b', '2', 'a', '7');
    expect(t.status.b).toBe('bust');
    expect(t.status.a).toBe('in');
    // Both at once: b and c each receive the other's duplicate.
    const m3 = table(['swap'], {}, { b: ['n4', 'n8'], c: ['n4', 'n8'] });
    t = swap(m3, m3.go(m3.s, draw('a')), 'b', '4', 'c', '8');
    // b now holds 8, 8: bust; c holds 4, 4: bust too.
    expect(t.status.b).toBe('bust');
    expect(t.status.c).toBe('bust');
  });
  it('number-valued and kept cards follow the moving rules', () => {
    const m = table(['swap', 'n1', 'n2', 'n3'], {}, { a: ['n5', 'n1'], b: ['hop5'] });
    const hop = m.s.hands.b![0]!;
    let t = { ...m.s, spent: [hop.id] };
    // The used Hop (5) moves as a number: a busts on the duplicate 5; its skip doesn't trigger.
    t = swap(m, m.go(t, draw('a')), 'b', 'hop5', 'a', '1');
    expect(t.status.a).toBe('bust');
    expect(t.skipNext).toEqual({ a: false, b: false, c: false, d: false });
    // The unused kept Kick moves unused.
    const m2 = table(['swap', 'n1', 'n2', 'n3'], {}, { a: ['n9'], b: ['kick'] });
    const k2 = m2.s.hands.b![0]!;
    t = swap(m2, m2.go(m2.s, draw('a')), 'b', 'kick', 'a', '9');
    expect(labels(t, 'a')).toEqual(['kick']);
    expect(usable(t, IX, k2)).toBe(true);
  });
  it('in a combo: Same as step 1 after a Swap is the first player picked', () => {
    expect(stepTargetsOffered('swap', 1)).toEqual(['any']);
    const m = table(['swapkick'], {}, { a: ['n1'], b: ['n2'], c: ['n3'] });
    const t = swap(m, m.go(m.s, draw('a')), 'c', '3', 'b', '2');
    expect(labels(t, 'c')).toEqual(['2']);
    expect(t.status.c).toBe('putOut');
    expect(t.status.b).toBe('in');
  });
  it('Undo reverses the whole swap as one step', () => {
    const m = table(['swap'], {}, { b: ['n2'], c: ['n3'] });
    const drawn = m.go(m.s, draw('a'));
    const t = swap(m, drawn, 'b', '2', 'c', '3');
    const u = m.go(t, { type: 'undo' });
    expect(labels(u, 'b')).toEqual(['2']);
    expect(labels(u, 'c')).toEqual(['3']);
    expect(u.deck.map((x) => x.label)).toEqual(['swap']);
    expect(u.pending).toBeNull();
  });
  it('migration: Swap cards drop their saved Target (decks and restored backups read the same way)', () => {
    const deck = normalizeDeck({
      cards: [
        { id: 's1', label: 'S', color: 'red', count: 2, kind: 'action', action: { effect: 'swap', when: 'now', target: 'next' } },
        { id: 's2', label: 'T', color: 'red', count: 1, kind: 'action', action: { effect: 'swap', when: 'keep', target: 'other', targetOut: true } },
      ],
      rules: null,
    });
    expect(deck.cards[0]).toMatchObject({ count: 2, action: { effect: 'swap', when: 'now', target: 'any' } });
    expect(deck.cards[1]!.action).toEqual({ effect: 'swap', when: 'keep', target: 'any', targetOut: true });
  });
});
