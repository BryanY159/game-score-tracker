import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { NOTE, keptBlocked, rulesTable, startRules, type RulesAction, type RulesState } from './engine';
import { autos, takeAll } from './testing';
import { DEFAULT_RULES, type ActionSpec, type DeckRules } from './model';
import { indexTypes } from './scoring';

/**
 * Auto-resolve actions with no real choice (2027-01-02): no valid option, exactly one valid player
 * or card, partly automatic, the drawer fallback, the bonus choice, kept cards, combos and Undo.
 * Synthetic generic cards only.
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
  act('give', { effect: 'give' }),
  act('steal', { effect: 'steal' }),
  act('discard', { effect: 'discard' }),
  act('discardany', { effect: 'discard', target: 'any' }),
  act('swap', { effect: 'swap', target: 'any' }),
  act('skip', { effect: 'skip' }),
  act('skipnext', { effect: 'skip', target: 'next' }),
  act('draw1', { effect: 'drawN', n: 1 }),
  act('stealkeep', { effect: 'steal', when: 'keep' }),
  act('swapkeep', { effect: 'swap', when: 'keep', target: 'any' }),
  act('discardkeep', { effect: 'discard', when: 'keep' }),
  act('skipkeep', { effect: 'skip', when: 'keep' }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
  // A combo: give this card to another player, then skip that same player.
  {
    id: 'giveskip',
    label: 'GS',
    color: 'purple',
    count: 1,
    kind: 'action',
    action: { effect: 'give', when: 'now', target: 'other', then: [{ effect: 'skip', target: 'same1' }] } as ActionSpec,
  },
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
function table(deck: string[], o: { rules?: Partial<DeckRules>; hands?: Record<string, string[]>; status?: Partial<RulesState['status']>; seats?: string[] } = {}) {
  const ctx = { types: TYPES, rules: R(o.rules) };
  const seats = o.seats ?? ['a', 'b', 'c'];
  let s = startRules(TYPES, seats, 'a', 3);
  s = {
    ...s,
    deck: deck.map(c),
    hands: { ...s.hands, ...Object.fromEntries(Object.entries(o.hands ?? {}).map(([id, h]) => [id, h.map(c)])) },
    status: { ...s.status, ...o.status } as RulesState['status'],
  };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => rulesTable(x, a, ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });

describe('no valid option: shown with why, then discarded', () => {
  it('Discard with no cards to discard', () => {
    const { s, go } = table(['discard']);
    const t = go(s, draw('a'));
    expect(t.pending).toBeNull();
    expect(t.resolved).toEqual([expect.objectContaining({ effect: 'discard', auto: 'none', why: 'noCards' })]);
    expect(t.discard.map((x) => x.label)).toEqual(['discard']);
    expect(t.active).toBe('b');
  });
  it('Discard: players with no cards are not valid, and the drawer is the fallback with a card', () => {
    const { s, go } = table(['discard'], { hands: { a: ['n3'] } });
    const t = go(s, draw('a'));
    // No one else has a card: a discards their own, the only card (both automatic).
    expect(autos(t)).toEqual(['card:a:3']);
    expect(labels(t, 'a')).toEqual([]);
  });
  it('Swap with no swap possible', () => {
    const { s, go } = table(['swap']);
    const t = go(s, draw('a'));
    expect(t.resolved).toEqual([expect.objectContaining({ effect: 'swap', auto: 'none', why: 'noSwap' })]);
    expect(t.pending).toBeNull();
  });
  it('Steal with no one to steal from', () => {
    const { s, go } = table(['steal'], { hands: { a: ['n4'] } });
    const t = go(s, draw('a'));
    expect(t.resolved).toEqual([expect.objectContaining({ effect: 'steal', auto: 'none', why: 'noSteal' })]);
    expect(labels(t, 'a')).toEqual(['4']);
  });
});

describe('exactly one valid player: picked automatically and shown', () => {
  it('Give to the only other player in', () => {
    const { s, go } = table(['give'], { status: { c: 'stayed' } });
    const t = go(s, draw('a'));
    expect(t.pending).toBeNull();
    expect(t.resolved).toEqual([expect.objectContaining({ effect: 'give', to: 'b', auto: 'player' })]);
    expect(labels(t, 'b')).toEqual(['give']);
  });
  it('with two valid players, it still waits on the choice', () => {
    const { s, go } = table(['give']);
    expect(go(s, draw('a')).pending).toMatchObject({ kind: 'target', allowed: ['b', 'c'] });
  });
  it('Draw N on the only other player picks them, but the draws still wait on their taps', () => {
    const { s, go, ctx } = table(['draw1', 'n1'], { status: { c: 'stayed' } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['player:b']);
    expect(t.pending).toMatchObject({ kind: 'draws', who: 'b', left: 1 });
    expect(labels(takeAll(t, ctx), 'b')).toEqual(['1']);
  });
});

describe('exactly one valid card: picked automatically and shown', () => {
  it('Steal from a one-card hand', () => {
    const { s, go } = table(['steal'], { hands: { b: ['n7'] } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['card:b:7']);
    expect(labels(t, 'a')).toEqual(['7']);
    expect(labels(t, 'b')).toEqual([]);
    expect(t.pending).toBeNull();
  });
  it('Discard from a one-card hand', () => {
    const { s, go } = table(['discard'], { hands: { c: ['n2'] } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['card:c:2']);
    expect(t.discard.map((x) => x.label)).toEqual(['2', 'discard']);
  });
  it('after a real choice of player, a one-card hand is still automatic', () => {
    const { s, go } = table(['steal'], { hands: { b: ['n7'], c: ['n8'] } });
    let t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['b', 'c'] });
    t = go(t, { type: 'choose', by: 'a', player: 'c' });
    expect(autos(t)).toEqual(['card:c:8']);
    expect(labels(t, 'a')).toEqual(['8']);
  });
});

describe('partly automatic', () => {
  it('the only valid player with several cards: straight to tapping their card, nothing shown', () => {
    const { s, go } = table(['steal'], { hands: { b: ['n7', 'n8'] } });
    const t = go(s, draw('a'));
    expect(t.resolved).toEqual([]);
    expect(t.pending).toMatchObject({ kind: 'take', from: 'b', effect: 'steal' });
  });
  it('Swap: each step with a single option makes itself', () => {
    const { s, go } = table(['swap'], { hands: { a: ['n1'], b: ['n2'] }, seats: ['a', 'b'] });
    let t = go(s, draw('a'));
    // Two players with cards: a real choice of the first.
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['a', 'b'] });
    t = go(t, { type: 'choose', by: 'a', player: 'a' });
    // a's only card, then b as the only second player, then b's only card.
    expect(autos(t)).toEqual(['card:a:1', 'card:b:2']);
    expect(labels(t, 'a')).toEqual(['2']);
    expect(labels(t, 'b')).toEqual(['1']);
    expect(t.pending).toBeNull();
  });
  it('Swap: one-way, where only the second player is a real choice', () => {
    const { s, go } = table(['swap'], { hands: { c: ['n5'] } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['card:c:5']);
    expect(t.pending).toMatchObject({ kind: 'target', allowed: ['a', 'b'], swap: { oneWay: true } });
  });
});

describe('fallback to the drawer', () => {
  it('Skip another player with no one else in: applies to the drawer, shown as a fallback', () => {
    const { s, go } = table(['skip', 'n1'], { status: { b: 'stayed', c: 'bust' }, rules: { turns: 'untilStay' } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['fallback:a']);
    expect(t.skipNext.a).toBe(true);
  });
  it('Next player with no one else in: the drawer, as a fallback', () => {
    const { s, go } = table(['skipnext', 'n1'], { status: { b: 'stayed', c: 'stayed' }, rules: { turns: 'untilStay' } });
    expect(autos(go(s, draw('a')))).toEqual(['fallback:a']);
  });
});

describe('the unique numbers bonus, Your choice', () => {
  const rules = { bonus: { n: 2, x: 10 }, bonusTo: 'choice' as const };
  it('with no other player to give −X to, +X is taken automatically, with a note', () => {
    const { s, go } = table(['n2'], { rules, hands: { a: ['n1'] }, seats: ['a'] });
    const t = go(s, draw('a'));
    expect(t.bonusChoice ?? null).toBeNull();
    expect(t.bonus.a).toBe(10);
    expect(t.roundEnd).toBe('bonus');
    expect(t.notes).toContain(NOTE.bonusTaken);
  });
  it('with another player, it still asks', () => {
    const { s, go } = table(['n2'], { rules, hands: { a: ['n1'] } });
    expect(go(s, draw('a')).bonusChoice).toEqual({ by: 'a', x: 10 });
  });
});

describe('kept cards with no valid use right now', () => {
  const kept = (id: string, hands: Record<string, string[]>, status: Partial<RulesState['status']> = {}) => {
    const m = table(['n9'], { hands: { a: [id], ...hands }, status });
    return { ...m, card: m.s.hands.a![0]! };
  };
  it('Steal: no one to steal from; Use is refused', () => {
    const { s, go, ctx, card } = kept('stealkeep', {});
    expect(keptBlocked(s, ctx, TYPES, 'a', card.id)).toBe('noSteal');
    expect(go(s, { type: 'use', by: 'a', card: card.id })).toBe(s);
    // Once someone has a card, it can be used.
    const m2 = kept('stealkeep', { b: ['n3'] });
    expect(keptBlocked(m2.s, m2.ctx, TYPES, 'a', m2.card.id)).toBeNull();
    expect(autos(m2.go(m2.s, { type: 'use', by: 'a', card: m2.card.id }))).toEqual(['card:b:3']);
  });
  it('Swap: no swap possible', () => {
    const { s, ctx, card } = kept('swapkeep', {});
    expect(keptBlocked(s, ctx, TYPES, 'a', card.id)).toBe('noSwap');
  });
  it('Discard: no cards to discard (its own card doesn’t count)', () => {
    const { s, ctx, card } = kept('discardkeep', {});
    expect(keptBlocked(s, ctx, TYPES, 'a', card.id)).toBe('noCards');
  });
  it('a card whose target falls back to the drawer is never blocked', () => {
    const { s, ctx, card } = kept('skipkeep', {}, { b: 'stayed', c: 'stayed' });
    expect(keptBlocked(s, ctx, TYPES, 'a', card.id)).toBeNull();
  });
});

describe('combos apply the rules step by step', () => {
  it('give to the only other player, then skip that same player', () => {
    const { s, go } = table(['giveskip', 'n1'], { status: { c: 'stayed' }, rules: { turns: 'untilStay' } });
    const t = go(s, draw('a'));
    expect(autos(t)).toEqual(['player:b']);
    expect(labels(t, 'b')).toEqual(['GS']);
    expect(t.skipNext.b).toBe(true);
  });
});

describe('Undo', () => {
  it('reverses an automatic steal with the draw that started it', () => {
    const { s, go } = table(['steal'], { hands: { b: ['n7'] } });
    const t = go(s, draw('a'), { type: 'undo' });
    expect(labels(t, 'b')).toEqual(['7']);
    expect(labels(t, 'a')).toEqual([]);
    expect(t.deck.map((x) => x.label)).toEqual(['steal']);
    expect(t.resolved).toEqual([]);
  });
  it('reverses an automatic swap chain with the choice before it, as one step', () => {
    const { s, go } = table(['swap'], { hands: { a: ['n1'], b: ['n2'] }, seats: ['a', 'b'] });
    const t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'a' }, { type: 'undo' });
    expect(labels(t, 'a')).toEqual(['1']);
    expect(labels(t, 'b')).toEqual(['2']);
    expect(t.deck.map((x) => x.label)).toEqual(['swap']);
  });
});
