import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { CHAIN_CAP, NOTE, projected, roundResult, rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import {
  DEFAULT_RULES,
  normalizeAction,
  normalizeType,
  stepsOf,
  stepTargetsOffered,
  stepEffects,
  timesLabel,
  timesOfLabel,
  typeProblem,
  type ActionSpec,
  type DeckRules,
  type Modifier,
  type Step,
} from './model';
import { handScore, indexTypes, roundAway } from './scoring';
import { takeAll, autos } from './testing';

/**
 * 2026-12-31 (M30): the wider ×N range with rounding at the end, combo action cards (up to 3
 * steps), and the Bonus points effect (FR-22 AC-2, AC-5 to AC-7). Synthetic generic cards only.
 */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const mod = (id: string, m: Modifier): CardType => ({ id, label: id, color: 'gold', count: 1, kind: 'modifier', mod: m });
const act = (id: string, a: Partial<ActionSpec> & Pick<ActionSpec, 'effect'>, then?: Step[]): CardType => ({
  id,
  label: id,
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { when: 'now', target: 'other', ...a, ...(then ? { then } : {}) } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  mod('x.5', { op: 'times', n: 0.5 }),
  mod('x0', { op: 'times', n: 0 }),
  mod('x-1', { op: 'times', n: -1 }),
  mod('x5', { op: 'times', n: 5 }),
  mod('x-5', { op: 'times', n: -5 }),
  mod('x1.5', { op: 'times', n: 1.5 }),
  mod('x.25', { op: 'times', n: 0.25 }),
  mod('p3', { op: 'plus', n: 3 }),
  // Draw 2, then put that player out.
  act('d2out', { effect: 'drawN', n: 2 }, [{ effect: 'putOut', target: 'same1' }]),
  // +10 bonus to yourself, then put yourself out.
  act('b10out', { effect: 'bonus', n: 10, target: 'self' }, [{ effect: 'putOut', target: 'same1' }]),
  // Skip a player, draw 1 on the next player, then the first player draws 2.
  act('three', { effect: 'skip' }, [
    { effect: 'drawN', n: 1, target: 'next' },
    { effect: 'drawN', n: 2, target: 'same1' },
  ]),
  // Draw 1 on someone, then a bonus on the same player as step 1, then on the same player as step 2.
  act('same2', { effect: 'drawN', n: 1 }, [
    { effect: 'bonus', n: 4, target: 'next' },
    { effect: 'bonus', n: 6, target: 'same2' },
  ]),
  // Draw 2 on someone, then give that card: the last step's Give this card.
  act('d1give', { effect: 'drawN', n: 1 }, [{ effect: 'give', target: 'same1' }]),
  // Kept: skip and put out, used later.
  act('keepcombo', { effect: 'skip', when: 'keep' }, [{ effect: 'putOut', target: 'same1' }]),
  act('again2', { effect: 'drawAgain', target: 'self' }, [{ effect: 'bonus', n: 2, target: 'self' }]),
  act('bonus10', { effect: 'bonus', n: 10, target: 'any' }),
  act('minus7', { effect: 'bonus', n: -7, target: 'self' }),
  act('bonusout', { effect: 'bonus', n: 5, target: 'other', targetOut: true }),
  act('skipany', { effect: 'skip', target: 'any' }),
  act('asnum', { effect: 'bonus', n: 1, target: 'self', asNumber: 6 }, [{ effect: 'skip', target: 'next' }]),
  act('drawagain', { effect: 'drawAgain', target: 'self' }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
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
  // Forced draws are taken by tapping (2027-01-02); these tests take them all at once.
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const labels = (h: Card[]) => h.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const pickP = (by: string, player: string): RulesAction => ({ type: 'choose', by, player });
const hand = (ids: string[]) => ids.map(c);

describe('×N from −5 to 5, rounded once at the end (AC-5)', () => {
  const score = (h: string[], r: Partial<DeckRules> = {}, bonus = 0) => handScore(IX, hand(h), R(r), bonus);
  it('the boundaries −5, 0 and 5, and decimals', () => {
    expect(score(['n4', 'x5']).score).toBe(20);
    expect(score(['n4', 'x-5']).score).toBe(-20);
    expect(score(['n4', 'x0']).score).toBe(0);
    expect(score(['n7', 'x.5']).score).toBe(4); // 3.5 → 4
    expect(score(['n3', 'x.25']).score).toBe(1); // 0.75 → 1
    expect(score(['n5', 'x1.5']).score).toBe(8); // 7.5 → 8
  });
  it('halves round away from zero, negatives too', () => {
    expect(roundAway(3.5)).toBe(4);
    expect(roundAway(-3.5)).toBe(-4);
    expect(roundAway(2.4)).toBe(2);
    expect(roundAway(-2.4)).toBe(-2);
    expect(Object.is(roundAway(-0.4), -0)).toBe(false);
    expect(score(['n7', 'x.5', 'x-1']).score).toBe(-4); // −3.5 → −4
  });
  it('several × cards multiply together, under both scopes, rounded only once', () => {
    // 7 × 0.5 × 0.5 = 1.75 → 2 (rounding each step would give 4 × 0.5 = 2 anyway; 9 shows it).
    expect(score(['n9', 'x.5', 'x.5']).score).toBe(2); // 2.25 → 2, not round(4.5)=5 × 0.5 → 3
    expect(score(['n9', 'x.5', 'x.5']).times).toBe(0.25);
    // Number cards only: 5 × 1.5 + 3 = 10.5 → 11. Whole total: (5 + 3) × 1.5 = 12.
    expect(score(['n5', 'x1.5', 'p3']).score).toBe(11);
    expect(score(['n5', 'x1.5', 'p3'], { scope: 'total' }).score).toBe(12);
    expect(score(['n5', 'x-1', 'p3'], { scope: 'total' }).score).toBe(-8);
  });
  it('the projected total on the table and the round result use the same rounding', () => {
    const { s, go } = table(['x.5', 'n7'], {}, { a: [] });
    const t = go(s, draw('a'), { type: 'stay', by: 'b' }, { type: 'stay', by: 'c' }, draw('a'), { type: 'stay', by: 'a' });
    expect(projected(t, IX, R(), 'a')).toBe(4);
    expect(roundResult(t, { types: TYPES, rules: R() }, 'allOut').players.a!.score).toBe(4);
  });
  it('validation: −5 to 5, up to 2 decimals; default labels from the value', () => {
    const t = (n: number) => typeProblem({ id: 'x', label: 'x', color: 'red', count: 1, kind: 'modifier', mod: { op: 'times', n } });
    for (const n of [-5, -1, 0, 0.25, 0.5, 1.5, 5]) expect(t(n)).toBeNull();
    for (const n of [-5.25, 5.01, 0.125, NaN]) expect(t(n)).toMatch(/×N is −5 to 5/);
    expect(timesLabel(0.5)).toBe('×0.5');
    expect(timesLabel(-1)).toBe('×−1');
    expect(timesOfLabel('×0.5')).toBe(0.5);
    expect(timesOfLabel('×−1')).toBe(-1);
    expect(normalizeType({ id: 'h', label: '×0.5', color: 'red', count: 1, kind: 'modifier' }).mod).toEqual({ op: 'times', n: 0.5 });
  });
});

describe('combo cards: the model (AC-2)', () => {
  it('existing action cards are 1-step cards, unchanged', () => {
    const old: ActionSpec = { effect: 'drawN', n: 3, when: 'keep', target: 'next' };
    expect(stepsOf(old)).toEqual([{ effect: 'drawN', n: 3, target: 'next' }]);
    expect(normalizeAction(old)).toEqual(old);
    const t = normalizeType({ id: 's', label: 'S', color: 'red', count: 1, kind: 'action', action: { effect: 'swap', when: 'now', target: 'other', targetOut: true } });
    // Swap's saved Target is dropped (2026-12-31); nothing else changes.
    expect(t.action).toEqual({ effect: 'swap', when: 'now', target: 'any', targetOut: true });
    expect(t.action!.then).toBeUndefined();
  });
  it('Same as step 1 from step 2, Same as step 2 from step 3; Shield never in a combo; Give only last', () => {
    expect(stepTargetsOffered('putOut', 0)).not.toContain('same1');
    expect(stepTargetsOffered('putOut', 1)).toContain('same1');
    expect(stepTargetsOffered('putOut', 1)).not.toContain('same2');
    expect(stepTargetsOffered('putOut', 2)).toEqual(expect.arrayContaining(['same1', 'same2']));
    expect(stepEffects(0, 1)).toContain('shield');
    expect(stepEffects(0, 2)).not.toContain('shield');
    expect(stepEffects(0, 2)).not.toContain('give');
    expect(stepEffects(1, 2)).toContain('give');
    const p = (a: ActionSpec) => typeProblem({ id: 'x', label: 'x', color: 'red', count: 1, kind: 'action', action: a });
    expect(p({ effect: 'give', when: 'now', target: 'other', then: [{ effect: 'skip', target: 'same1' }] })).toBe('Give this card must be the last step');
    expect(p({ effect: 'skip', when: 'now', target: 'other', then: [{ effect: 'shield', target: 'self' }] })).toBe("A Shield can't be a combo step");
    expect(p({ effect: 'bonus', n: 100, when: 'now', target: 'self' })).toBe('Bonus points are −99 to 99');
    expect(
      p({
        effect: 'skip',
        when: 'now',
        target: 'other',
        then: [
          { effect: 'skip', target: 'same1' },
          { effect: 'skip', target: 'same1' },
          { effect: 'skip', target: 'same1' },
        ],
      }),
    ).toBe('Up to 3 steps');
    // An invalid Same target (Same as step 2 on step 2) falls back.
    expect(normalizeAction({ effect: 'skip', when: 'now', target: 'other', then: [{ effect: 'skip', target: 'same2' }] }).then![0]!.target).toBe('other');
  });
});

describe('combo cards: playing them (AC-6, AC-7)', () => {
  it('2 steps: draw 2, then put that player out; one Undo reverses both', () => {
    const { s, go } = table(['d2out', 'n1', 'n2', 'n9']);
    let t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'target', effect: 'drawN', allowed: ['b', 'c'] });
    t = go(t, pickP('a', 'b'));
    expect(labels(t.hands.b!)).toEqual(['1', '2']);
    expect(t.status.b).toBe('putOut');
    expect(t.discard.map((x) => x.label)).toEqual(['d2out']);
    expect(t.active).toBe('c');
    const back = go(t, { type: 'undo' });
    expect(back.hands.b).toEqual([]);
    expect(back.status.b).toBe('in');
    expect(back.deck).toHaveLength(4);
  });
  it('2 steps: +10 bonus to yourself, then put yourself out', () => {
    const { s, go, ctx } = table(['b10out'], {}, { a: ['n5'] });
    const t = go(s, draw('a'));
    expect(t.points!.a).toBe(10);
    expect(t.status.a).toBe('putOut');
    expect(t.resolved.map((r) => [r.effect, r.to, r.i ?? 0])).toEqual([
      ['bonus', 'a', 0],
      ['putOut', 'a', 1],
    ]);
    expect(projected(t, IX, ctx.rules, 'a')).toBe(15);
  });
  it('3 steps with Next player and Same as step 1', () => {
    const { s, go } = table(['three', 'n1', 'n2', 'n3']);
    let t = go(s, draw('a'));
    t = go(t, pickP('a', 'c'));
    // c is skipped; the next player after a (b) draws 1; then c draws 2.
    expect(t.skipNext.c).toBe(true);
    expect(labels(t.hands.b!)).toEqual(['1']);
    expect(labels(t.hands.c!)).toEqual(['2', '3']);
  });
  it('Same as step 2 follows step 2, not step 1', () => {
    const { s, go } = table(['same2', 'n1']);
    let t = go(s, draw('a'));
    t = go(t, pickP('a', 'c'));
    expect(labels(t.hands.c!)).toEqual(['1']);
    expect(t.points).toMatchObject({ b: 10, c: 0 });
  });
  it('a step that busts its player skips the later steps on that same player; other steps still run', () => {
    const { s, go } = table(['three', 'n4', 'n5', 'n9'], {}, { c: ['n9'] });
    let t = go(s, draw('a'));
    t = go(t, pickP('a', 'c'));
    // b draws 4; then c draws 5 and busts on the 9 duplicate?: c draws 5 (fine), then 9 (dup): bust stops the draws.
    expect(labels(t.hands.b!)).toEqual(['4']);
    expect(t.status.c).toBe('bust');
    const { s: s2, go: go2 } = table(['d2out', 'n9', 'n1'], {}, { b: ['n9'] });
    let u = go2(s2, draw('a'));
    u = go2(u, pickP('a', 'b'));
    // b busts on the first draw: the second draw stops (rule 2) and "put that player out" is skipped.
    expect(u.status.b).toBe('bust');
    expect(u.hands.b).toHaveLength(2);
    expect(u.notes).not.toContain(NOTE.noTarget);
    expect(u.discard.map((x) => x.label)).toEqual(['d2out']);
  });
  it('a step with no valid target is skipped with the usual note; the next step runs', () => {
    // b and c are out: skip on another player falls back to a (rule 4); put out on the same player puts a out.
    const { s, go } = table(['keepcombo'], {}, {}, { b: 'stayed', c: 'stayed' });
    let t = go(s, draw('a'));
    t = go(t, { type: 'use', by: 'a', card: t.hands.a![0]!.id });
    expect(t.skipNext.a).toBe(true);
    expect(t.status.a).toBe('putOut');
    // Same as step 1 with no one picked in step 1 has no target.
    const { s: s2, go: go2 } = table(['d1give', 'n1'], {}, {}, { b: 'stayed', c: 'stayed' });
    const u = go2({ ...s2, status: { a: 'in', b: 'stayed', c: 'stayed' } }, draw('a'));
    // Draw 1 falls back to a; then Give this card to a (the drawer, not another player): no target.
    expect(u.notes).toContain(NOTE.noTarget);
    expect(u.discard.map((x) => x.label)).toContain('d1give');
  });
  it('an action drawn during a step resolves at once, then the remaining steps continue', () => {
    const { s, go } = table(['d2out', 'drawagain', 'n1', 'n2'], {}, {});
    let t = go(s, draw('a'));
    t = go(t, pickP('a', 'b'));
    // b's first draw is Draw again (it resolves on b: b draws one more), then the second draw; then b is put out.
    expect(labels(t.hands.b!)).toEqual(['1', '2']);
    expect(t.status.b).toBe('putOut');
    expect(t.discard.map((x) => x.label).sort()).toEqual(['d2out', 'drawagain']);
  });
  it('Keep holds the whole card; Use runs every step in order', () => {
    const { s, go } = table(['keepcombo', 'n1', 'n2']);
    let t = go(s, draw('a'));
    expect(labels(t.hands.a!)).toEqual(['keepcombo']);
    t = go(t, draw('b'), draw('c'));
    t = go(t, { type: 'use', by: 'a', card: t.hands.a![0]!.id });
    expect(t.pending).toMatchObject({ kind: 'target', effect: 'skip' });
    t = go(t, pickP('a', 'b'));
    expect(t.skipNext.b).toBe(true);
    expect(t.status.b).toBe('putOut');
    expect(t.last?.kind).toBe('use');
    expect(go(t, { type: 'undo' }).hands.a!.map((x) => x.label)).toEqual(['keepcombo']);
  });
  it('a combo counts as one action toward the chain cap', () => {
    // Ten Draw again cards in a row, each a 2-step combo: the 11th is discarded by the cap.
    const deck = [...Array.from({ length: CHAIN_CAP + 1 }, () => 'again2'), 'n1'];
    const { s, go } = table(deck);
    const t = go(s, draw('a'));
    expect(t.notes).toContain(NOTE.chainLimit);
    // Each of the 10 that resolved gave +2.
    expect(t.points!.a).toBe(2 * CHAIN_CAP);
  });
  it('where the card goes: the discard pile; to the target with Give this card last; kept as a number', () => {
    const { s, go } = table(['d1give', 'n1']);
    let t = go(s, draw('a'));
    t = go(t, pickP('a', 'c'));
    expect(labels(t.hands.c!)).toEqual(['1', 'd1give']);
    expect(t.discard).toEqual([]);
    const { s: s2, go: go2 } = table(['asnum'], {}, {});
    const u = go2(s2, draw('a'));
    expect(labels(u.hands.a!)).toEqual(['asnum']);
    expect(u.spent).toContain(u.hands.a![0]!.id);
    // Step 2 skipped b, so the turn passes straight to c.
    expect(u.active).toBe('c');
  });
});

describe('Bonus points (AC-5, AC-7)', () => {
  it('positive and negative, added after multipliers, never multiplied', () => {
    const { s, go, ctx } = table(['bonus10', 'minus7'], {}, { a: ['n5', 'x.5'], b: ['n4', 'x5'] });
    let t = go(s, draw('a'), pickP('a', 'b'));
    expect(t.points!.b).toBe(10);
    // b: 4 × 5 = 20, then +10 after: 30.
    expect(projected(t, IX, ctx.rules, 'b')).toBe(30);
    t = go({ ...t, active: 'a' }, draw('a'));
    // a: 5 × 0.5 = 2.5 → 3, then −7: −4.
    expect(projected(t, IX, ctx.rules, 'a')).toBe(-4);
    const res = roundResult(t, ctx, 'allOut');
    expect(res.players.a).toMatchObject({ score: -4, points: -7 });
    expect(res.players.b).toMatchObject({ score: 30, points: 10 });
  });
  it('under the whole total scope too', () => {
    const { s, go, ctx } = table(['bonus10'], { scope: 'total' }, { b: ['n4', 'p3', 'x5'] });
    const t = go(s, draw('a'), pickP('a', 'b'));
    expect(projected(t, IX, ctx.rules, 'b')).toBe(45);
  });
  it('out players: only with the setting on; never bust players', () => {
    const off = table(['bonusout'], {}, {}, { b: 'stayed', c: 'bust' });
    // Off: b is out, c is bust: no one else, so the drawer (rule 4).
    expect(off.go(off.s, draw('a')).points!.a).toBe(5);
    const all = table(['bonusout'], { outTargets: 'all' }, {}, { b: 'stayed', c: 'bust' });
    expect(autos(all.go(all.s, draw('a')))).toEqual(['player:b']);
    expect(all.go(all.s, draw('a'), pickP('a', 'b')).points!.b).toBe(5);
    const per = table(['bonusout'], { outTargets: 'perCard' }, {}, { b: 'stayed', c: 'bust' });
    expect(per.go(per.s, draw('a'), pickP('a', 'b')).points!.b).toBe(5);
    const perOff = table(['bonus10'], { outTargets: 'perCard' }, {}, { b: 'stayed', c: 'bust' });
    const t = perOff.go(perOff.s, draw('a'));
    // bonus10 targets anyone, but out players only with its own toggle: just a, picked automatically.
    expect(autos(t)).toEqual(['player:a']);
    expect(t.points!.a).toBe(10);
  });
  it('lost on a later bust: the bust rule scores the rest', () => {
    const { s, go, ctx } = table(['bonus10', 'n5'], { bustKeepPct: 50 }, { b: ['n5', 'n3'] });
    let t = go(s, draw('a'), pickP('a', 'b'));
    t = go(t, draw('b'));
    expect(t.status.b).toBe('bust');
    // 5 + 3 + 5 = 13, kept 50% → 6; the +10 is lost.
    expect(roundResult(t, ctx, 'allOut').players.b!.score).toBe(6);
  });
});
