import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { roundResult, rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules, type Modifier } from './model';
import { regretOn } from './regret';
import { indexTypes } from './scoring';
import { takeAll } from './testing';

/** 2027-01-02: the regret tracker. Synthetic cards only. */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const mod = (id: string, m: Modifier): CardType => ({ id, label: id, color: 'gold', count: 1, kind: 'modifier', mod: m });
const act = (id: string, a: Partial<ActionSpec> & Pick<ActionSpec, 'effect'>): CardType => ({
  id,
  label: id,
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { when: 'now', target: 'other', ...a } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  mod('plus4', { op: 'plus', n: 4 }),
  mod('times2', { op: 'times', n: 2 }),
  mod('minus3', { op: 'plus', n: -3 }),
  mod('minus3away', { op: 'plus', n: -3, goesTo: 'other' }),
  mod('half', { op: 'times', n: 0.5 }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
  act('skipnext', { effect: 'skip', target: 'next' }),
  act('d1keep', { effect: 'drawN', n: 1, target: 'other', when: 'keep' }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, seats = SEATS) {
  const ctx = { types: TYPES, rules: { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, ...rules } };
  let s = startRules(TYPES, seats, seats[0]!, 7);
  s = { ...s, deck: deck.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const stay = (by: string): RulesAction => ({ type: 'stay', by });
const verdict = (s: RulesState, id: string) => s.verdicts?.[id];

/** a stays holding `hand`; b draws `card`: a's verdict. */
function after(hand: string[], card: string, rules: Partial<DeckRules> = {}) {
  const { s, go } = table([card, 'n9', 'n8'], rules, { a: hand });
  const t0 = go(s, stay('a'));
  expect(verdict(t0, 'a')).toBeUndefined();
  const t = go(t0, draw('b'));
  return { t, v: verdict(t, 'a') };
}

describe('the regret tracker: the setting', () => {
  it('is on by default when the deck busts on duplicates, otherwise off; the toggle wins', () => {
    expect(regretOn({ bustDuplicate: 'points' })).toBe(true);
    expect(regretOn({ bustDuplicate: 'label' })).toBe(true);
    expect(regretOn({ bustDuplicate: null })).toBe(false);
    expect(regretOn({ bustDuplicate: 'points', regret: false })).toBe(false);
    expect(regretOn({ bustDuplicate: null, regret: true })).toBe(true);
  });
  it('off: nothing is noted', () => {
    const { t } = after(['n5'], 'n3', { regret: false });
    expect(t.watch ?? {}).toEqual({});
    expect(t.verdicts ?? {}).toEqual({});
  });
});

describe('the regret tracker: verdicts', () => {
  it('stay notes the top card without showing it', () => {
    const { s, go } = table(['n3', 'n9'], {}, { a: ['n5'] });
    const t = go(s, stay('a'));
    expect(t.watch?.a).toEqual({ card: s.deck[0]!.id, round: 1 });
    expect(t.verdicts ?? {}).toEqual({});
  });
  it('Regret: a Number that wouldn’t bust, with the points missed', () => {
    const { v } = after(['n5'], 'n3');
    expect(v).toMatchObject({ kind: 'regret', missed: 3 });
    expect(v!.card.label).toBe('3');
  });
  it('Regret: a 0 that adds a new unique number, missing the bonus', () => {
    const { v } = after(['n1', 'n2'], 'n0', { bonus: { n: 3, x: 15 } });
    expect(v).toMatchObject({ kind: 'regret', missed: 15, bonus: true });
  });
  it('Regret: a positive modifier (+N and ×N)', () => {
    expect(after(['n5'], 'plus4').v).toMatchObject({ kind: 'regret', missed: 4 });
    expect(after(['n5'], 'times2').v).toMatchObject({ kind: 'regret', missed: 5 });
  });
  it('Regret: any Shield', () => {
    expect(after(['n5'], 'shield').v).toMatchObject({ kind: 'regret' });
    expect(after(['n5', 'shield'], 'shield').v).toMatchObject({ kind: 'regret' });
  });
  it('Regret: a negative modifier that could go to another player', () => {
    expect(after(['n5'], 'minus3away').v).toMatchObject({ kind: 'regret' });
    expect(after(['n5'], 'minus3away').v?.missed).toBeUndefined();
  });
  it('Good call: a duplicate with no Shield', () => {
    expect(after(['n5'], 'n5').v).toMatchObject({ kind: 'good' });
  });
  it('a Shield saving a duplicate: Regret (no bust), no points missed', () => {
    const { v } = after(['n5', 'shield'], 'n5');
    expect(v).toMatchObject({ kind: 'regret' });
    expect(v!.missed).toBeUndefined();
  });
  it('Good call: over the bust total, or the bust card type', () => {
    expect(after(['n9'], 'n8', { bustDuplicate: null, bustOver: 15, regret: true }).v).toMatchObject({ kind: 'good' });
    expect(after(['n1'], 'skipnext', { bustType: 'skipnext' }).v).toMatchObject({ kind: 'good' });
  });
  it('Good call: a negative modifier that would stick to them (+N and ×N)', () => {
    expect(after(['n5'], 'minus3').v).toMatchObject({ kind: 'good' });
    expect(after(['n5'], 'half').v).toMatchObject({ kind: 'good' });
  });
  it('no verdict: other action cards; the note is used up', () => {
    const { t, v } = after(['n5'], 'skipnext');
    expect(v).toBeUndefined();
    expect(t.watch?.a).toBeUndefined();
  });
  it('an empty deck gives no verdict, even though a reshuffle brings cards back', () => {
    const { s, go } = table([], {}, { a: ['n5'] });
    const t = go({ ...s, discard: [c('n3')] }, stay('a'), draw('b'));
    expect(t.watch ?? {}).toEqual({});
    expect(verdict(t, 'a')).toBeUndefined();
  });
  it('the card drawn in any way counts: a forced draw on another player', () => {
    // b stays on n3; c uses a kept Draw 1 on a, who taps to take n3: b gets the verdict.
    const { s, go } = table(['n1', 'n3', 'n4'], {}, { b: ['n7'], c: ['d1keep'] });
    let t = go(s, draw('a'), stay('b'));
    expect(t.watch?.b).toBeDefined();
    const kept = t.hands.c![0]!.id;
    t = go(t, { type: 'use', by: 'c', card: kept }, { type: 'choose', by: 'c', player: 'a' });
    expect(t.hands.a!.map((x) => x.label)).toEqual(['1', '3']);
    expect(verdict(t, 'b')).toMatchObject({ kind: 'regret', missed: 3 });
  });
  it('several players stayed on the same card: each gets their own verdict', () => {
    const { s, go } = table(['n5', 'n9'], {}, { a: ['n5'], b: ['n2'] });
    const t = go(s, stay('a'), stay('b'), draw('c'));
    expect(verdict(t, 'a')).toMatchObject({ kind: 'good' });
    expect(verdict(t, 'b')).toMatchObject({ kind: 'regret', missed: 5 });
  });
  it('Undo of the draw that revealed a verdict removes it, and the card is noted again', () => {
    const { s, go } = table(['n3', 'n9'], {}, { a: ['n5'] });
    const stayed = go(s, stay('a'));
    const t = go(stayed, draw('b'));
    expect(verdict(t, 'a')).toBeDefined();
    const u = go(t, { type: 'undo' });
    expect(verdict(u, 'a')).toBeUndefined();
    expect(u.watch).toEqual(stayed.watch);
  });
});

describe('the regret tracker: across rounds', () => {
  // Two players. a stays; b draws (a's verdict); b stays last: the round ends on everyone out.
  const round1 = () => {
    const { s, go, ctx } = table(['n3', 'n4', 'n6', 'n9'], {}, { a: ['n5'], b: ['n8'] }, ['a', 'b']);
    const t = go(s, stay('a'), draw('b'), stay('b'));
    return { t, go, ctx };
  };
  it('last to stay: the verdict shows on the first draw of the next round, marked Last round', () => {
    const { t: t1, go } = round1();
    expect(t1.roundEnd).toBe('allOut');
    expect(verdict(t1, 'a')).toMatchObject({ kind: 'regret', missed: 3, round: 1 });
    expect(t1.watch?.b).toBeDefined();
    let t = go(t1, { type: 'endRound' }, { type: 'nextRound' });
    expect(t.round).toBe(2);
    // Both still show between rounds; the waiting note is still the top card.
    expect(verdict(t, 'a')).toBeDefined();
    expect(t.watch?.b).toBeDefined();
    // The next round's starter (after the last to go out, b) is a.
    expect(t.active).toBe('a');
    t = go(t, draw('a'));
    // a's first draw of the next round clears a's verdict; it reveals b's, marked Last round.
    expect(verdict(t, 'a')).toBeUndefined();
    expect(verdict(t, 'b')).toMatchObject({ kind: 'regret', last: true, round: 2, missed: 4 });
    // b's stays until b's first draw of this round.
    t = go(t, draw('b'));
    expect(verdict(t, 'b')).toBeUndefined();
  });
  it('a Last round verdict revealed by that player’s own first draw stays until their next draw', () => {
    const { s, go } = table(['n3', 'n4', 'n6', 'n9', 'n1'], {}, { a: ['n5'], b: ['n8'] }, ['a', 'b']);
    // b stays last; the Starts chip picks b for round 2: b's own draw reveals it.
    let t = go(s, stay('a'), draw('b'), stay('b'), { type: 'setStarter', id: 'b' }, { type: 'endRound' }, { type: 'nextRound' });
    expect(t.active).toBe('b');
    t = go(t, draw('b'));
    expect(verdict(t, 'b')).toMatchObject({ last: true });
    t = go(t, draw('a'), draw('b'));
    expect(verdict(t, 'b')).toBeUndefined();
  });
  it('a noted card still waiting from an earlier round clears at the start of that player’s first turn', () => {
    const { t: t1, go } = round1();
    let t = go(t1, { type: 'endRound' }, { type: 'nextRound' });
    // Not the top card any more (only possible from outside the rules; the guard still holds).
    t = { ...t, watch: { b: { card: 'gone#0', round: 1 } } };
    t = go(t, draw('a'));
    expect(t.active).toBe('b');
    expect(t.watch?.b).toBeUndefined();
  });
  it('stats: each round saves its verdicts per player', () => {
    const { t: t1, go, ctx } = round1();
    const r1 = roundResult(t1, ctx, 'allOut');
    expect(r1.players.a!.regret).toEqual({ good: 0, regret: 1, missed: 3, bonuses: 0 });
    expect(r1.players.b!.regret).toBeUndefined();
    let t = go(t1, { type: 'endRound' });
    expect(t.rounds[0]!.players.a!.regret).toEqual({ good: 0, regret: 1, missed: 3, bonuses: 0 });
    t = go(t, { type: 'nextRound' }, draw('a'));
    // A Last round verdict counts in the round it shows in.
    expect(t.tally?.b).toEqual({ good: 0, regret: 1, missed: 4, bonuses: 0 });
    expect(t.tally?.a).toBeUndefined();
  });
});

describe('the regret tracker: a Last round verdict is judged on the hand they stayed with', () => {
  it('a duplicate of a card from the round before is a Good call, though their hand is now empty', () => {
    const { s, go } = table(['n3', 'n8', 'n9'], {}, { a: ['n5'], b: ['n8'] }, ['a', 'b']);
    let t = go(s, stay('a'), draw('b'), stay('b'), { type: 'endRound' }, { type: 'nextRound' });
    expect(t.hands.b).toEqual([]);
    t = go(t, draw('a'));
    expect(verdict(t, 'b')).toMatchObject({ kind: 'good', last: true });
  });
});
