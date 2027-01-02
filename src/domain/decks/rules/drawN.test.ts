import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { NOTE, rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';
import { takeAll } from './testing';

/**
 * 2026-12-31 bug: "Make a player draw N" drew only one card. The target draws all N, one at a time,
 * out of turn, stopping early only on a bust, the bonus, or no cards at all. Synthetic cards only.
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
  act('skipnext', { effect: 'skip', target: 'next' }),
  act('d3keep', { effect: 'drawN', n: 3, target: 'other', when: 'keep' }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, discard: string[] = []) {
  const ctx = { types: TYPES, rules: { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, ...rules } };
  let s = startRules(TYPES, SEATS, 'a', 7);
  s = { ...s, deck: deck.map(c), discard: discard.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  // Forced draws are taken by tapping (2027-01-02); these tests take them all at once.
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const pick = (by: string, player: string): RulesAction => ({ type: 'choose', by, player });
const NUMS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];

describe('Make a player draw N deals all N cards', () => {
  for (const turns of ['one', 'untilStay'] as const)
    for (const n of [1, 2, 3, 4, 5]) {
      it(`N=${n}, another player, ${turns}: the target gets all ${n}; the turn passes by the Turns rule`, () => {
        const { s, go } = table([`d${n}other`, ...NUMS], { turns });
        const t = go(s, draw('a'), pick('a', 'b'));
        expect(labels(t, 'b')).toEqual(NUMS.slice(0, n).map((x) => x.slice(1)));
        expect(t.status.b).toBe('in');
        // Out of turn: the drawer's turn ends by the Turns rule, not by the forced draws.
        expect(t.active).toBe(turns === 'one' ? 'b' : 'a');
      });
      it(`N=${n}, yourself, ${turns}: you get all ${n}`, () => {
        const { s, go } = table([`d${n}self`, ...NUMS], { turns });
        const t = go(s, draw('a'));
        expect(labels(t, 'a')).toEqual(NUMS.slice(0, n).map((x) => x.slice(1)));
        expect(t.active).toBe(turns === 'one' ? 'b' : 'a');
      });
    }
  it('a kept Draw 3, used later, deals all 3', () => {
    const { s, go } = table(['d3keep', 'n7', ...NUMS], { turns: 'untilStay' });
    let t = go(s, draw('a'));
    t = go(t, { type: 'use', by: 'a', card: t.hands.a!.find((x) => x.label === 'd3keep')!.id }, pick('a', 'c'));
    expect(labels(t, 'c')).toEqual(['7', '1', '2']);
  });
  it('an action among the forced draws resolves at once; the remaining draws continue', () => {
    const { s, go } = table(['d3other', 'n1', 'skipnext', 'n2', 'n3'], {});
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['1', '2']);
    expect(t.skipNext.c).toBe(true);
    // The Draw 3 card goes to the discard pile once its draws are done.
    expect(t.discard.map((x) => x.label)).toEqual(['skipnext', 'd3other']);
  });
  it('a reshuffle mid-draw: the discard pile comes back in and the draws continue; the Draw N card is not in it', () => {
    // The bug: the Draw 3 card was discarded before its draws, so the reshuffle brought it back as
    // one of the target's own draws, which then stopped the deal on a new target prompt.
    const { s, ctx } = table(['d3other', 'n1'], {}, {}, ['n4', 'n5']);
    // Taken one tap at a time (2027-01-02): the second tap reshuffles, and says so.
    const raw = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, y) => rulesTable(x, y, ctx), st);
    const two = raw(s, draw('a'), pick('a', 'b'), { type: 'tapDraw', by: 'b' }, { type: 'tapDraw', by: 'b' });
    expect(two.notes).toContain(NOTE.reshuffled);
    const t = takeAll(two, ctx);
    expect(labels(t, 'b').sort()).toEqual(['1', '4', '5']);
    expect(t.pending).toBeNull();
    expect(t.discard.map((x) => x.label)).toEqual(['d3other']);
  });
  it('stops early: a bust, the bonus, or no cards anywhere', () => {
    const bust = table(['d3other', 'n7', 'n2'], {}, { b: ['n7'] });
    let t = bust.go(bust.s, draw('a'), pick('a', 'b'));
    expect(t.status.b).toBe('bust');
    expect(t.deck.map((x) => x.label)).toEqual(['2']);
    const bonus = table(['d3other', 'n1', 'n2', 'n3'], { bonus: { n: 2, x: 5 } });
    t = bonus.go(bonus.s, draw('a'), pick('a', 'b'));
    expect(t.roundEnd).toBe('bonus');
    expect(labels(t, 'b')).toEqual(['1', '2']);
    expect(t.discard.map((x) => x.label)).toEqual(['d3other']);
    const none = table(['d3other', 'n1'], {});
    t = none.go(none.s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['1']);
    expect(t.pending).toBeNull();
    expect(t.discard.map((x) => x.label)).toEqual(['d3other']);
  });
});
