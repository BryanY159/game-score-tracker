import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { nextStarter, startTable, table as plain, type TableAction, type TableState } from '../table';
import { nextStarterOf, rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';

/**
 * 2026-12-31: the next round starts with the player after the last one to go out (FR-21 AC-10),
 * or after whoever acted last when the round ended another way; the Starts chip can change it
 * (AC-16). Synthetic cards only.
 */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  { id: 'out', label: 'Out', color: 'red', count: 1, kind: 'action', action: { effect: 'putOut', when: 'now', target: 'other' } as ActionSpec },
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
function rules(seats: string[], deck: string[], r: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}) {
  const ctx = { types: TYPES, rules: { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, ...r } };
  let s = startRules(TYPES, seats, seats[0]!, 7);
  s = { ...s, deck: deck.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => rulesTable(x, a, ctx), st);
  return { s, go };
}
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const stay = (by: string): RulesAction => ({ type: 'stay', by });
const end: RulesAction[] = [{ type: 'endRound' }, { type: 'nextRound' }];

describe('next-round starter with rules (FR-21 AC-10)', () => {
  it('after a last stay: the player after them (2 players: no more back and forth)', () => {
    const { s, go } = rules(['a', 'b'], ['n1', 'n2', 'n3', 'n4']);
    // a starts; b stays first, a stays last: round 2 starts with b.
    let t = go(s, draw('a'), stay('b'), stay('a'));
    expect(t.roundEnd).toBe('allOut');
    expect(nextStarterOf(t)).toBe('b');
    t = go(t, ...end);
    expect(t).toMatchObject({ starter: 'b', active: 'b' });
    // Round 2: a stays last again, so b starts round 3 too (the old rotation would have gone back to a).
    t = go(t, stay('b'), stay('a'), ...end);
    expect(t.starter).toBe('b');
  });
  it('after a last bust, in 3 players', () => {
    const { s, go } = rules(['a', 'b', 'c'], ['n5', 'n1', 'n2', 'n5'], {}, { a: [] });
    // a draws 5, b stays, c stays; a draws 1, 2, then another 5 and busts last.
    const t = go(s, draw('a'), stay('b'), stay('c'), draw('a'), draw('a'), draw('a'));
    expect(t.status.a).toBe('bust');
    expect(t.roundEnd).toBe('allOut');
    expect(nextStarterOf(t)).toBe('b');
  });
  it('after a last put out, in 4 players', () => {
    const { s, go } = rules(['a', 'b', 'c', 'd'], ['out'], {}, {});
    // b, c and d are already out; a draws Put out with no one else in: it falls back to a (rule 4).
    const t = go({ ...s, status: { a: 'in', b: 'stayed', c: 'stayed', d: 'stayed' }, lastOut: 'd' }, draw('a'));
    expect(t.status.a).toBe('putOut');
    expect(t.roundEnd).toBe('allOut');
    expect(nextStarterOf(t)).toBe('b');
  });
  it('after a bonus ending: the player after whoever acted last', () => {
    const { s, go } = rules(['a', 'b', 'c'], ['n1', 'n2', 'n3', 'n4', 'n5'], { bonus: { n: 2, x: 5 } });
    const t = go(s, draw('a'), draw('b'), draw('c'), draw('a'), draw('b'));
    expect(t.roundEnd).toBe('bonus');
    // a reached the bonus on their second draw.
    expect(t.lastBy).toBe('a');
    expect(nextStarterOf(t)).toBe('b');
  });
  it('after a deck-out ending: the player after whoever acted last', () => {
    const { s, go } = rules(['a', 'b', 'c', 'd'], ['n1', 'n2', 'n3'], { endDeckOut: true });
    const t = go(s, draw('a'), draw('b'), draw('c'));
    expect(t.roundEnd).toBe('deckOut');
    expect(nextStarterOf(t)).toBe('d');
  });
  it('the Starts chip picks someone else, for the next round only; Undo end round restores it', () => {
    const { s, go } = rules(['a', 'b', 'c'], ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']);
    let t = go(s, stay('a'), stay('b'), stay('c'));
    expect(nextStarterOf(t)).toBe('a');
    expect(go(t, { type: 'setStarter', id: 'z' })).toBe(t);
    t = go(t, { type: 'setStarter', id: 'c' });
    expect(nextStarterOf(t)).toBe('c');
    const scored = go(t, { type: 'endRound' });
    expect(go(scored, { type: 'undo' }).starterPick).toBe('c');
    t = go(scored, { type: 'nextRound' });
    expect(t.starter).toBe('c');
    expect(t.starterPick).toBeNull();
    // Round 2 ends with b staying last: the default is back (after b: c), not the old pick.
    t = go(t, stay('c'), stay('a'), stay('b'));
    expect(nextStarterOf(t)).toBe('c');
    // The chip does nothing mid-round.
    const mid = go(s, draw('a'));
    expect(go(mid, { type: 'setStarter', id: 'c' })).toBe(mid);
  });
});

describe('next-round starter without rules (FR-21 AC-10)', () => {
  const run = (s: TableState, ...as: TableAction[]) => as.reduce(plain, s);
  for (const seats of [
    ['a', 'b'],
    ['a', 'b', 'c'],
    ['a', 'b', 'c', 'd'],
  ]) {
    it(`${seats.length} players: the player after the last one out`, () => {
      let t = startTable(TYPES, seats, 'a', 3);
      // Everyone goes out in turn, so the last seat goes out last.
      for (let n = 0; n < seats.length; n++) t = run(t, { type: 'goOut', by: t.active! });
      expect(t.active).toBeNull();
      expect(t.lastOut).toBe(seats.at(-1));
      expect(nextStarter(t)).toBe('a');
      t = run(t, { type: 'endRound' });
      expect(t.starter).toBe('a');
      // Round 2: the first seat goes out last this time, so round 3 starts with the second seat.
      t = run(t, ...seats.slice(1).map((to): TableAction => ({ type: 'putOut', by: 'a', to })), { type: 'goOut', by: 'a' }, { type: 'endRound' });
      expect(t.starter).toBe('b');
    });
  }
  it('a put out counts; the chip changes it; Undo end round restores the pick', () => {
    let t = startTable(TYPES, ['a', 'b', 'c'], 'a', 3);
    t = run(t, { type: 'goOut', by: 'a' }, { type: 'putOut', by: 'b', to: 'c' }, { type: 'goOut', by: 'b' });
    expect(nextStarter(t)).toBe('c');
    t = run(t, { type: 'setStarter', id: 'b' });
    expect(nextStarter(t)).toBe('b');
    const e = run(t, { type: 'endRound' });
    expect(e.starter).toBe('b');
    expect(run(e, { type: 'undo' }).starterPick).toBe('b');
  });
});
