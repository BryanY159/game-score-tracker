import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { roundResult, rulesTable, startRules, targetsFor, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, modifierSpec, normalizeType, outEligibleType, targetsOut, type ActionSpec, type DeckRules, type Modifier } from './model';
import { handScore, indexTypes } from './scoring';
import { takeAll, AUTO, autos } from './testing';

/**
 * 2026-12-31: modifiers that go to other players (Goes to) and cards that can target players who
 * are out (FR-22 AC-2, AC-3, AC-5 to AC-7). Synthetic generic cards only.
 */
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
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  mod('p8self', { op: 'plus', n: 8 }),
  mod('p8any', { op: 'plus', n: 8, goesTo: 'any' }),
  mod('m5other', { op: 'plus', n: -5, goesTo: 'other' }),
  mod('x2next', { op: 'times', n: 2, goesTo: 'next' }),
  mod('x2other', { op: 'times', n: 2, goesTo: 'other' }),
  mod('p3out', { op: 'plus', n: 3, goesTo: 'other', targetOut: true }),
  act('swap', { effect: 'swap' }),
  act('swapout', { effect: 'swap', targetOut: true }),
  act('steal', { effect: 'steal' }),
  act('give', { effect: 'give' }),
  act('draw2', { effect: 'drawN', n: 2 }),
  act('disc', { effect: 'discard', target: 'any' }),
  act('clear', { effect: 'discardAll', target: 'any' }),
  act('out', { effect: 'putOut' }),
  act('skip', { effect: 'skip' }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, status: Partial<RulesState['status']> = {}) {
  const ctx = { types: TYPES, rules: R(rules) };
  let s = startRules(TYPES, SEATS, 'a', 7);
  s = {
    ...s,
    deck: deck.map(c),
    hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) },
    status: { ...s.status, ...status } as RulesState['status'],
  };
  // Forced draws are taken by tapping (2027-01-02); these tests take them all at once.
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const pick = (by: string, player: string): RulesAction => ({ type: 'choose', by, player });
const take = (s: RulesState, by: string, from: string, label: string): RulesAction => ({ type: 'choose', by, card: s.hands[from]!.find((x) => x.label === label)?.id ?? AUTO });

describe('modifiers: Goes to (FR-22 AC-2)', () => {
  it('Drawer (the default): into the drawer’s hand, as before', () => {
    const { s, go } = table(['p8self'], {}, { a: ['n3'] });
    const t = go(s, draw('a'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['3', 'p8self']);
  });
  it('Choose any player: waits on a pick, the drawer included; the card lands in the chosen hand', () => {
    const { s, go } = table(['p8any'], {}, { b: ['n3'] });
    let t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'target', place: true, allowed: ['a', 'b', 'c'] });
    expect(t.active).toBe('a');
    t = go(t, pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['3', 'p8any']);
    expect(t.active).toBe('b');
  });
  it('Choose another player: never the drawer', () => {
    const { s, go } = table(['m5other'], {});
    expect(go(s, draw('a')).pending).toMatchObject({ allowed: ['b', 'c'] });
  });
  it('Next player: placed at once, shown in the Resolving slot', () => {
    const { s, go } = table(['x2next'], {});
    const t = go(s, draw('a'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'b')).toEqual(['x2next']);
    expect(t.resolved).toMatchObject([{ by: 'a', to: 'b', place: true }]);
  });
  it('counts in the recipient’s round total: +N, then ×N, in both scopes', () => {
    const numbers = table(['m5other'], {}, { b: ['n9'] });
    let t = numbers.go(numbers.s, draw('a'), pick('a', 'b'));
    expect(handScore(IX, t.hands.b!, numbers.ctx.rules).score).toBe(4);
    const x = table(['x2other'], { scope: 'total' }, { b: ['n4', 'p8self'] });
    t = x.go(x.s, draw('a'), pick('a', 'b'));
    expect(handScore(IX, t.hands.b!, x.ctx.rules).score).toBe((4 + 8) * 2);
    const y = table(['x2other'], { scope: 'numbers' }, { b: ['n4', 'p8self'] });
    t = y.go(y.s, draw('a'), pick('a', 'b'));
    expect(handScore(IX, t.hands.b!, y.ctx.rules).score).toBe(4 * 2 + 8);
  });
  it('bust players can never receive one; with no valid recipient it goes to the drawer', () => {
    const { s, go } = table(['m5other'], {}, {}, { b: 'bust' });
    expect(autos(go(s, draw('a')))).toEqual(['player:c']);
    const none = table(['m5other'], {}, {}, { b: 'bust', c: 'stayed' });
    const t = none.go(none.s, draw('a'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['m5other']);
  });
  it('a modifier can bust the receiver by "over N"', () => {
    const { s, go } = table(['x2other'], { bustOver: 15 }, { b: ['n9'] });
    expect(go(s, draw('a'), pick('a', 'b')).status.b).toBe('bust');
  });
  it('Undo reverses the placement', () => {
    const { s, go } = table(['p8any'], {}, {});
    const t = go(s, draw('a'), pick('a', 'c'), { type: 'undo' });
    expect(t.hands.c).toEqual([]);
    expect(t.deck.map((x) => x.label)).toEqual(['p8any']);
  });
  it('normalizes: Drawer is stored as no Goes to; targetOut only with a recipient', () => {
    expect(normalizeType(mod('z', { op: 'plus', n: 1, goesTo: 'self', targetOut: true })).mod).toEqual({ op: 'plus', n: 1 });
    expect(normalizeType(mod('z', { op: 'plus', n: 1, goesTo: 'next', targetOut: true })).mod).toEqual({ op: 'plus', n: 1, goesTo: 'next', targetOut: true });
    expect(modifierSpec({ op: 'plus', n: 1 })).toBeNull();
  });
});

describe('Cards can target out players (FR-22 AC-3)', () => {
  it('Off (the default): a stayed player is not a target', () => {
    const { s, go } = table(['swap'], {}, { b: ['n3'], c: ['n4'] }, { b: 'stayed' });
    // Only c (in, with a card): a one-way move of c's only card, each step automatic (2027-01-02).
    expect(autos(go(s, draw('a')))[0]).toBe('card:c:4');
  });
  it('All eligible cards: stayed and put-out players can be picked; bust players never', () => {
    const { s, go } = table(['swap'], { outTargets: 'all' }, { b: ['n3'], c: ['n4'] }, { b: 'stayed', c: 'putOut' });
    expect(go(s, draw('a')).pending).toMatchObject({ allowed: ['b', 'c'] });
    const bust = table(['swap'], { outTargets: 'all' }, { b: ['n3'], c: ['n4'] }, { b: 'bust' });
    expect(autos(bust.go(bust.s, draw('a')))[0]).toBe('card:c:4');
  });
  it('Per card: only cards with the toggle on', () => {
    const on = table(['swapout'], { outTargets: 'perCard' }, { b: ['n3'], c: ['n4'] }, { b: 'stayed' });
    expect(on.go(on.s, draw('a')).pending).toMatchObject({ allowed: ['b', 'c'] });
    const off = table(['swap'], { outTargets: 'perCard' }, { b: ['n3'], c: ['n4'] }, { b: 'stayed' });
    expect(autos(off.go(off.s, draw('a')))[0]).toBe('card:c:4');
    expect(targetsOut({ outTargets: 'perCard' }, { effect: 'drawN', targetOut: true })).toBe(true);
    expect(targetsOut({ outTargets: 'perCard' }, { effect: 'drawN' })).toBe(false);
  });
  it('never Put out, Skip, or effects with no target choice; Next player still skips out players', () => {
    for (const e of ['putOut', 'skip', 'shield', 'drawAgain', 'allOrNothing'] as const) expect(targetsOut({ outTargets: 'all' }, { effect: e })).toBe(false);
    expect(outEligibleType(act('x', { effect: 'putOut' }))).toBe(false);
    expect(outEligibleType(act('x', { effect: 'discardAll' }))).toBe(true);
    expect(outEligibleType(mod('x', { op: 'plus', n: 1 }))).toBe(false);
    expect(outEligibleType(mod('x', { op: 'plus', n: 1, goesTo: 'any' }))).toBe(true);
    const { s, go } = table(['out'], { outTargets: 'all' }, {}, { b: 'stayed' });
    expect(autos(go(s, draw('a')))).toEqual(['player:c']);
    const next = table(['x2next'], { outTargets: 'all' }, {}, { b: 'stayed' });
    expect(labels(next.go(next.s, draw('a')), 'c')).toEqual(['x2next']);
  });
  it('a swap into a stayed player that makes a duplicate busts them; they score by the bust rule', () => {
    const { s, go, ctx } = table(['swap', 'n1'], { outTargets: 'all' }, { a: ['n5', 'n2'], b: ['n5', 'n9'] }, { b: 'stayed' });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '9'), pick('a', 'a'));
    t = go(t, take(t, 'a', 'a', '5'));
    expect(t.status.b).toBe('bust');
    expect(t.bust.b).toMatchObject({ kind: 'duplicate' });
    expect(roundResult(t, ctx, 'allOut').players.b!.score).toBe(0);
    // Undo reverses the whole swap, the bust included.
    const u = go(t, { type: 'undo' });
    expect(u.status.b).toBe('stayed');
    expect(labels(u, 'b')).toEqual(['5', '9']);
  });
  it('a Shield saves an out player as usual', () => {
    const { s, go } = table(['swap'], { outTargets: 'all' }, { a: ['n5', 'n2'], b: ['n5', 'shield', 'n9'] }, { b: 'stayed' });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '9'), pick('a', 'a'));
    t = go(t, take(t, 'a', 'a', '5'));
    expect(t.status.b).toBe('stayed');
    expect(labels(t, 'b')).toEqual(['5']);
  });
  it('a modifier on a stayed player changes their round score (banked at the round’s end)', () => {
    const { s, go, ctx } = table(['p3out'], { outTargets: 'perCard' }, { b: ['n9'] }, { b: 'stayed' });
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['9', 'p3out']);
    expect(roundResult(t, ctx, 'allOut').players.b!.score).toBe(12);
  });
  it('Draw N on an out player deals them cards; they stay out with no turns back; a bust stops the draws', () => {
    const { s, go } = table(['draw2', 'n4', 'n6', 'n1'], { outTargets: 'all' }, { b: ['n9'] }, { b: 'stayed' });
    let t = go(s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['9', '4', '6']);
    expect(t.status.b).toBe('stayed');
    expect(t.active).toBe('c');
    const b = table(['draw2', 'n9', 'n6'], { outTargets: 'all' }, { b: ['n9'] }, { b: 'putOut' });
    t = b.go(b.s, draw('a'), pick('a', 'b'));
    expect(t.status.b).toBe('bust');
    expect(t.deck.map((x) => x.label)).toEqual(['6']);
  });
  it('the unique numbers bonus reached by an out player: they get it, and the round ends', () => {
    const { s, go, ctx } = table(['draw2', 'n4', 'n6'], { outTargets: 'all', bonus: { n: 3, x: 15 } }, { b: ['n9'] }, { b: 'stayed' });
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(t.roundEnd).toBe('bonus');
    expect(roundResult(t, ctx, 'bonus').players.b!.score).toBe(9 + 4 + 6 + 15);
  });
  it('Steal, Discard, Discard all and Give reach an out player', () => {
    const st = table(['steal'], { outTargets: 'all' }, { b: ['n4'] }, { b: 'stayed' });
    let t = st.go(st.s, draw('a'), pick('a', 'b'));
    t = st.go(t, take(t, 'a', 'b', '4'));
    expect(labels(t, 'a')).toEqual(['4']);
    const d = table(['disc'], { outTargets: 'all' }, { b: ['n4', 'n7'] }, { b: 'stayed' });
    t = d.go(d.s, draw('a'), pick('a', 'b'));
    t = d.go(t, take(t, 'a', 'b', '7'));
    expect(labels(t, 'b')).toEqual(['4']);
    const cl = table(['clear'], { outTargets: 'all' }, { b: ['n4', 'n7'] }, { b: 'putOut' });
    t = cl.go(cl.s, draw('a'), pick('a', 'b'));
    expect(t.hands.b).toEqual([]);
    const g = table(['give'], { outTargets: 'all' }, {}, { b: 'stayed' });
    t = g.go(g.s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['give']);
  });
  it('rule 4 counts out players as valid when the setting applies: "Another player" no longer falls back', () => {
    const { s } = table([], { outTargets: 'all' }, {}, { b: 'stayed', c: 'putOut' });
    expect(targetsFor(s, 'a', { effect: 'give', when: 'now', target: 'other' }, R({ outTargets: 'all' }), IX)).toEqual({ choose: ['b', 'c'] });
    expect(targetsFor(s, 'a', { effect: 'give', when: 'now', target: 'other' }, R(), IX)).toEqual({ one: 'a' });
  });
});
