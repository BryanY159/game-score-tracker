import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { bustRound, roundResult, rulesTable, shields, startRules, usable, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';
import { takeAll, autos } from './testing';

/**
 * 2026-12-31 (M31): the unique numbers bonus as a choice (FR-22 AC-3, AC-5, AC-7), and moving
 * number-valued and kept action cards (AC-6 rule 6). Synthetic generic cards only.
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
  act('d2', { effect: 'drawN', n: 2 }),
  act('steal', { effect: 'steal' }),
  act('swap', { effect: 'swap' }),
  act('give', { effect: 'give' }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
  // Kept, unused: put a player out later.
  act('kick', { effect: 'putOut', when: 'keep' }),
  // Kept, and counts as 6.
  act('kick6', { effect: 'putOut', when: 'keep', asNumber: 6 }),
  // Resolve now, counts as 5 afterwards.
  act('hop5', { effect: 'skip', target: 'next', asNumber: 5 }),
  { id: 'm5', label: '−5', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -5 } },
  { id: 'm3', label: '−3', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -3 } },
  { id: 'p4', label: '+4', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 4 } },
  { id: 'x2', label: '×2', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } },
  act('b-7', { effect: 'bonus', n: -7, target: 'self' }),
  act('b6', { effect: 'bonus', n: 6, target: 'self' }),
  act('aon', { effect: 'allOrNothing', target: 'self' }),
  // Placed modifiers (Goes to: Choose another player).
  { id: 'g3', label: '−3', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -3, goesTo: 'other' } },
  { id: 'g4', label: '+4', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 4, goesTo: 'other' } },
  { id: 'gx', label: '×2', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'times', n: 2, goesTo: 'other' } },
  act('o-6', { effect: 'bonus', n: -6, target: 'other' }),
  act('o6', { effect: 'bonus', n: 6, target: 'other' }),
  act('kick1', { effect: 'putOut', target: 'other' }),
  // A combo: put out, then −4 on the same player.
  {
    id: 'cmb',
    label: 'Combo',
    color: 'purple',
    count: 1,
    kind: 'action',
    action: { effect: 'drawN', n: 1, when: 'now', target: 'other', then: [{ effect: 'bonus', n: -4, target: 'same1' }] } as ActionSpec,
  },
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, status: Partial<RulesState['status']> = {}, extra: Partial<RulesState> = {}) {
  const ctx = { types: TYPES, rules: R(rules) };
  let s = startRules(TYPES, SEATS, 'a', 5);
  s = {
    ...s,
    deck: deck.map(c),
    hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) },
    status: { ...s.status, ...status } as RulesState['status'],
    ...extra,
  };
  // Forced draws are taken by tapping (2027-01-02); these tests take them all at once.
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const labels = (h: Card[]) => h.map((x) => x.label);
const CHOICE = { bonus: { n: 3, x: 10 }, bonusTo: 'choice' as const };

describe('the unique numbers bonus as a choice (AC-3, AC-5)', () => {
  it('Yourself (the default) is unchanged: +X and the round ends', () => {
    const { s, go } = table(['n3'], { bonus: { n: 3, x: 10 } }, { a: ['n1', 'n2'] });
    const t = go(s, draw('a'));
    expect(t.roundEnd).toBe('bonus');
    expect(t.bonus.a).toBe(10);
    expect(t.bonusChoice ?? null).toBeNull();
  });
  it('Your choice waits on the player, then Take +X ends the round', () => {
    const { s, go, ctx } = table(['n3', 'n9'], CHOICE, { a: ['n1', 'n2'] });
    let t = go(s, draw('a'));
    expect(t.bonusChoice).toEqual({ by: 'a', x: 10 });
    expect(t.roundEnd).toBeNull();
    // Nothing else happens meanwhile, and only a chooses.
    expect(go(t, draw('b'))).toBe(t);
    expect(go(t, { type: 'bonusChoice', by: 'b' })).toBe(t);
    t = go(t, { type: 'bonusChoice', by: 'a' });
    expect(t.roundEnd).toBe('bonus');
    expect(roundResult(t, ctx, 'bonus').players.a!.score).toBe(16);
  });
  it('Give −X to a stayed, a put-out or a busted player; scores and totals go below 0', () => {
    for (const [st, keep] of [
      ['stayed', 0],
      ['putOut', 0],
      ['bust', 50],
    ] as const) {
      const { s, go, ctx } = table(['n3'], { ...CHOICE, bustKeepPct: keep }, { a: ['n1', 'n2'], b: ['n4'] }, { b: st });
      let t = go(s, draw('a'));
      expect(go(t, { type: 'bonusChoice', by: 'a', to: 'a' })).toBe(t);
      t = go(t, { type: 'bonusChoice', by: 'a', to: 'b' });
      expect(t.roundEnd).toBe('bonus');
      const res = roundResult(t, ctx, 'bonus');
      // b: 4 (a bust keeps 50%: 2), then −10.
      expect(res.players.b).toMatchObject({ score: (st === 'bust' ? 2 : 4) - 10, minus: 10, minusFrom: 'a' });
      expect(res.players.a!.score).toBe(6);
      t = go(t, { type: 'endRound' });
      expect(t.banked.b).toBeLessThan(0);
    }
  });
  it('a bonus reached in a forced draw on another player: that player chooses', () => {
    const { s, go } = table(['d2', 'n3', 'n9'], CHOICE, { b: ['n1', 'n2'] });
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    // b's first forced draw (3) reaches the bonus: the rest of the draws stop; b chooses.
    expect(labels(t.hands.b!)).toEqual(['1', '2', '3']);
    expect(t.bonusChoice).toEqual({ by: 'b', x: 10 });
    expect(t.discard.map((x) => x.label)).toEqual(['d2']);
    expect(go(t, { type: 'bonusChoice', by: 'a' })).toBe(t);
    t = go(t, { type: 'bonusChoice', by: 'b', to: 'c' });
    expect(t.minus).toEqual({ c: 10 });
  });
  it('Undo reverses the choice and the round ending; a second Undo the draw', () => {
    const { s, go } = table(['n3'], CHOICE, { a: ['n1', 'n2'] });
    const waiting = go(s, draw('a'));
    const chosen = go(waiting, { type: 'bonusChoice', by: 'a', to: 'c' });
    expect(chosen.last?.kind).toBe('bonus');
    const back = go(chosen, { type: 'undo' });
    expect(back.roundEnd).toBeNull();
    expect(back.bonusChoice).toEqual({ by: 'a', x: 10 });
    expect(back.minus ?? {}).toEqual({});
  });
});

describe('moving number-valued and kept action cards (AC-6 rule 6)', () => {
  it('a number-valued action stolen moves as a number: it counts at once and can bust; its action never triggers again', () => {
    // b holds a used Hop (5); a steals it while holding a 5: a busts on the duplicate.
    const { s, go } = table(['steal'], {}, { a: ['n5'], b: ['hop5'] });
    const hop = s.hands.b![0]!;
    const t = go({ ...s, spent: [hop.id] }, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'a', card: hop.id });
    expect(t.status.a).toBe('bust');
    expect(t.bust.a).toEqual({ kind: 'duplicate', label: '5' });
    expect(t.skipNext.b).toBe(false);
    expect(usable(t, IX, hop)).toBe(false);
  });
  it('swapped and given: counts for the new owner as a number, no action', () => {
    const sw = table(['swap'], {}, { a: ['n1', 'n2'], b: ['hop5'] });
    const hop = sw.s.hands.b![0]!;
    let t = sw.go({ ...sw.s, spent: [hop.id] }, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'a', card: hop.id });
    t = sw.go(t, { type: 'choose', by: 'a', player: 'a' }, { type: 'choose', by: 'a', card: t.hands.a![0]!.id });
    expect(labels(t.hands.a!)).toEqual(['2', 'hop5']);
    expect(t.skipNext).toEqual({ a: false, b: false, c: false });
    const gv = table([], { allowManual: true }, { a: ['hop5'], b: ['n5'] });
    const hop2 = gv.s.hands.a![0]!;
    const u = gv.go({ ...gv.s, spent: [hop2.id] }, { type: 'give', by: 'a', card: hop2.id, to: 'b' });
    expect(u.status.b).toBe('bust');
  });
  it('an unused kept action stolen moves unused: the thief can Use it on their turn', () => {
    const { s, go } = table(['steal', 'n1', 'n2'], {}, { b: ['kick'] });
    const kick = s.hands.b![0]!;
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'a', card: kick.id });
    expect(labels(t.hands.a!)).toEqual(['kick']);
    expect(usable(t, IX, kick)).toBe(true);
    t = go(t, draw('b'), draw('c'));
    t = go(t, { type: 'use', by: 'a', card: kick.id }, { type: 'choose', by: 'a', player: 'c' });
    expect(t.status.c).toBe('putOut');
  });
  it('a kept number-valued action: a number for its new owner until used, and after', () => {
    const { s, go, ctx } = table(['steal', 'n1', 'n2'], {}, { b: ['kick6'] });
    const kick = s.hands.b![0]!;
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'a', card: kick.id });
    expect(roundResult(t, ctx, 'allOut').players.a!.numbers).toBe(6);
    t = go(t, draw('b'), draw('c'));
    t = go(t, { type: 'use', by: 'a', card: kick.id }, { type: 'choose', by: 'a', player: 'c' });
    expect(labels(t.hands.a!)).toEqual(['kick6']);
    expect(usable(t, IX, kick)).toBe(false);
    expect(roundResult(t, ctx, 'allOut').players.a!.numbers).toBe(6);
  });
  it('a Shield keeps working for its new owner; moves follow Shields can be stolen', () => {
    const on = table(['steal', 'n9'], {}, { a: ['n9'], b: ['shield'] });
    const sh = on.s.hands.b![0]!;
    let t = on.go(on.s, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'a', card: sh.id });
    expect(shields(t, IX, 'a')).toBe(1);
    // a's next draw duplicates 9: the stolen Shield saves them.
    t = on.go({ ...t, active: 'a' }, draw('a'));
    expect(t.status.a).toBe('in');
    expect(shields(t, IX, 'a')).toBe(0);
    // Off: a Shield can't be stolen, swapped or given.
    const off = table(['steal'], { stealShields: false, allowManual: true }, { b: ['shield'] });
    const u = off.go(off.s, draw('a'));
    expect(u.pending).toBeNull();
    const gv = table([], { stealShields: false, allowManual: true }, { a: ['shield'] });
    expect(gv.go(gv.s, { type: 'give', by: 'a', card: gv.s.hands.a![0]!.id, to: 'b' })).toBe(gv.s);
    const gvOn = table([], { allowManual: true }, { a: ['shield'] });
    expect(shields(gvOn.go(gvOn.s, { type: 'give', by: 'a', card: gvOn.s.hands.a![0]!.id, to: 'b' }), IX, 'b')).toBe(1);
  });
});

describe('Negative modifiers count on a bust (AC-3, AC-5)', () => {
  // a busts by drawing a second 9; the hand also holds the cards listed.
  function bust(held: string[], rules: Partial<DeckRules> = {}, before: string[] = []) {
    const { s, go, ctx } = table([...before, 'n9'], rules, { a: ['n9', ...held] });
    let t = s;
    for (let i = 0; i < before.length; i++) t = go({ ...t, active: 'a' }, draw('a'));
    t = go({ ...t, active: 'a' }, draw('a'));
    expect(t.status.a).toBe('bust');
    return { t, ctx, go };
  }
  it('off (the default): a bust scores the bust score only', () => {
    const { t, ctx } = bust(['m5']);
    expect(roundResult(t, ctx, 'allOut').players.a!.score).toBe(0);
  });
  it('on, with a 0 bust score: −5 card → −5; several negatives add up', () => {
    let r = bust(['m5'], { negOnBust: true });
    expect(roundResult(r.t, r.ctx, 'allOut').players.a!.score).toBe(-5);
    r = bust(['m5', 'm3'], { negOnBust: true });
    expect(roundResult(r.t, r.ctx, 'allOut').players.a!.score).toBe(-8);
  });
  it('on, with a kept percentage: the kept part plus the negatives', () => {
    // Without the −5: 18 × 2 + 4 = 40, keep 50% → 20; then the −5 in full (not counted twice): 15.
    const r = bust(['m5', 'p4', 'x2'], { negOnBust: true, bustKeepPct: 50 });
    expect(roundResult(r.t, r.ctx, 'allOut').players.a!.score).toBe(15);
    expect(bustRound(r.t, indexTypes(TYPES), r.ctx.rules, 'a')).toEqual({ score: 15, negative: -5 });
    // Off, the same hand keeps 50% of 35: 17.
    const off = bust(['m5', 'p4', 'x2'], { bustKeepPct: 50 });
    expect(roundResult(off.t, off.ctx, 'allOut').players.a!.score).toBe(17);
  });
  it('positive modifiers, positive bonus points and ×N never count on a bust', () => {
    const r = bust(['p4', 'x2'], { negOnBust: true }, ['b6']);
    expect(roundResult(r.t, r.ctx, 'allOut').players.a!.score).toBe(0);
  });
  it('negative bonus points count; positive ones received too are still lost', () => {
    const r = bust(['m3'], { negOnBust: true }, ['b-7', 'b6']);
    expect(roundResult(r.t, r.ctx, 'allOut').players.a!.score).toBe(-10);
  });
  it('All or nothing losses still score 0', () => {
    const r = bust(['m5'], { negOnBust: true }, ['aon']);
    expect(roundResult(r.t, r.ctx, 'allOut').players.a).toMatchObject({ score: 0, allOrNothing: true });
  });
  it('a Give −X from the unique numbers bonus comes off after it', () => {
    const { t, ctx } = bust(['m5'], { negOnBust: true });
    const res = roundResult({ ...t, minus: { a: 10 }, minusFrom: { a: 'b' } }, ctx, 'bonus');
    expect(res.players.a!.score).toBe(-15);
  });
});

describe('negative cards can target busted players (AC-6, AC-7)', () => {
  // b is bust (duplicate 5, 0 bust score); a draws the card; c is in.
  const setup = (deck: string[], rules: Partial<DeckRules> = {}) =>
    table(deck, { negOnBust: true, ...rules }, { b: ['n5', 'n5'] }, { b: 'bust' }, { bust: { a: null, b: { kind: 'duplicate', label: '5' }, c: null } as RulesState['bust'] });
  it('a negative modifier and negative Bonus points can go to a busted player', () => {
    for (const card of ['g3', 'o-6']) {
      const { s, go, ctx } = setup([card]);
      let t = go(s, draw('a'));
      expect(t.pending).toMatchObject({ kind: 'target', allowed: ['b', 'c'] });
      t = go(t, { type: 'choose', by: 'a', player: 'b' });
      expect(roundResult(t, ctx, 'allOut').players.b!.score).toBe(card === 'g3' ? -3 : -6);
      expect(t.status.b).toBe('bust');
      // Undo puts it all back.
      const u = go(t, { type: 'undo' });
      expect(u.hands.b!.length).toBe(2);
      expect(roundResult(u, ctx, 'allOut').players.b!.score).toBe(0);
    }
  });
  it('positive modifiers, positive Bonus points, ×N and other actions still exclude busted players', () => {
    for (const card of ['g4', 'gx', 'o6', 'kick1', 'steal']) {
      const { s, go } = setup([card], { stealShields: true });
      const t = go(s, draw('a'));
      // Only c is valid: a one-player list or a forced target, never b.
      const p = t.pending;
      if (p?.kind === 'target') expect(p.allowed).not.toContain('b');
      expect(t.hands.b!.length).toBe(2);
    }
  });
  it('with the setting off, busted players are never targets', () => {
    const { s, go } = setup(['g3', 'o-6'], { negOnBust: false });
    const t = go(s, draw('a'));
    // c is the only valid target, so it's picked automatically (2027-01-02).
    expect(autos(t)).toEqual(['player:c']);
  });
  it('a combo: a negative Bonus points step reaches a player an earlier step busted', () => {
    const { s, go, ctx } = table(['cmb', 'n5'], { negOnBust: true }, { b: ['n5'] });
    const t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(t.status.b).toBe('bust');
    expect(roundResult(t, ctx, 'allOut').players.b!.score).toBe(-4);
    // Off: the step is skipped, as before.
    const off = table(['cmb', 'n5'], {}, { b: ['n5'] });
    const u = off.go(off.s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(roundResult(u, off.ctx, 'allOut').players.b!.score).toBe(0);
  });
});

// 2027-01-02 bug: All or nothing scored 0 when the unique bonus was given away as −X.
describe('All or nothing with the unique bonus choice (AC-3, AC-5)', () => {
  const aonTable = (bStatus?: RulesState['status'][string]) =>
    table(['n3'], CHOICE, { a: ['n1', 'n2'], b: ['n4'] }, bStatus ? { b: bStatus } : {}, { aon: { a: true, b: false, c: false } });
  it('Take +X: the All or nothing win scores the round total + X', () => {
    const { s, go, ctx } = aonTable();
    const t = go(s, draw('a'), { type: 'bonusChoice', by: 'a' });
    expect(roundResult(t, ctx, 'bonus').players.a).toMatchObject({ score: 16, allOrNothing: true, aonWon: true });
  });
  it('Give −X: the All or nothing win scores the round total, and the receiver gets −X', () => {
    const { s, go, ctx } = aonTable();
    const t = go(s, draw('a'), { type: 'bonusChoice', by: 'a', to: 'b' });
    const res = roundResult(t, ctx, 'bonus');
    expect(res.players.a).toMatchObject({ score: 6, allOrNothing: true, aonWon: true, gave: { x: 10, to: 'b' } });
    expect(res.players.b).toMatchObject({ score: 4 - 10, minus: 10, minusFrom: 'a' });
  });
  it('Give −X to a busted player: still the win; their bust score minus X', () => {
    const { s, go, ctx } = aonTable('bust');
    const t = go(s, draw('a'), { type: 'bonusChoice', by: 'a', to: 'b' });
    const res = roundResult(t, ctx, 'bonus');
    expect(res.players.a!.score).toBe(6);
    expect(res.players.b!.score).toBe(-10);
  });
  it('any other All or nothing ending still scores 0', () => {
    // b reaches the bonus; a (All or nothing) didn't.
    const { s, go, ctx } = table(['n3'], CHOICE, { a: ['n5', 'n6'], b: ['n1', 'n2'] }, {}, { aon: { a: true, b: false, c: false }, active: 'b' });
    const t = go(s, draw('b'), { type: 'bonusChoice', by: 'b', to: 'c' });
    expect(roundResult(t, ctx, 'bonus').players.a).toMatchObject({ score: 0, allOrNothing: true });
    expect(roundResult(t, ctx, 'bonus').players.a!.aonWon).toBeUndefined();
  });
  it('a player without All or nothing choosing Give is unchanged', () => {
    const { s, go, ctx } = table(['n3'], CHOICE, { a: ['n1', 'n2'], b: ['n4'] });
    const res = roundResult(go(s, draw('a'), { type: 'bonusChoice', by: 'a', to: 'b' }), ctx, 'bonus');
    expect(res.players.a!.score).toBe(6);
    expect(res.players.a!.allOrNothing).toBeUndefined();
    expect(res.players.a!.aonWon).toBeUndefined();
    expect(res.players.b!.score).toBe(-6);
  });
  it('Undo goes back to the choice, then Take scores the win instead', () => {
    const { s, go, ctx } = aonTable();
    let t = go(s, draw('a'), { type: 'bonusChoice', by: 'a', to: 'b' });
    t = go(t, { type: 'undo' });
    expect(t.bonusChoice).toEqual({ by: 'a', x: 10 });
    expect(t.bonusBy ?? null).toBeNull();
    t = go(t, { type: 'bonusChoice', by: 'a' });
    expect(roundResult(t, ctx, 'bonus').players.a!.score).toBe(16);
    expect(roundResult(t, ctx, 'bonus').players.b!.score).toBe(4);
  });
});
