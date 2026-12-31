import { describe, expect, it } from 'vitest';
import type { Card, CardType } from '../types';
import { NOTE, roundResult, rulesTable, startRules, takeable, targetsFor, usable, type RulesAction, type RulesState } from './engine';
import { AON_WARNING, DEFAULT_RULES, fixedTarget, normalizeAction, targetsOffered, numberBadge, rulesWarning, typeProblem, type ActionSpec, type DeckRules } from './model';
import { distinctNumbers, handScore, indexTypes, isDuplicate, numberCards } from './scoring';

/**
 * Steal, All or nothing, Discard all, and action cards that also count as numbers (FR-22 AC-2,
 * AC-3, AC-5 to AC-7, 2026-12-31). Synthetic generic cards only.
 */
const num = (n: number): CardType => ({ id: `n${n}`, label: String(n), color: 'blue', count: 1, kind: 'number', points: n });
const act = (id: string, a: Partial<ActionSpec> & Pick<ActionSpec, 'effect'>): CardType => ({
  id,
  label: id.slice(0, 4).toUpperCase(),
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { when: 'now', target: 'other', ...a } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num),
  { id: 'x2', label: '×2', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } },
  act('steal', { effect: 'steal' }),
  act('stealnext', { effect: 'steal', target: 'next' }),
  act('aonself', { effect: 'allOrNothing', target: 'self' }),
  act('clear', { effect: 'discardAll', target: 'any' }),
  act('clearnum', { effect: 'discardAll', target: 'any', discardWhat: 'numbers' }),
  act('clear5', { effect: 'discardAll', target: 'self', asNumber: 5 }),
  act('skip5', { effect: 'skip', asNumber: 5 }),
  act('keep5', { effect: 'skip', when: 'keep', asNumber: 5 }),
  act('out', { effect: 'putOut' }),
  act('swap', { effect: 'swap' }),
  act('shield', { effect: 'shield', target: 'self', when: 'keep' }),
];
const IX = indexTypes(TYPES);
let k = 0;
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });
const SEATS = ['a', 'b', 'c'];
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}) {
  const ctx = { types: TYPES, rules: R(rules) };
  let s = startRules(TYPES, SEATS, 'a', 7);
  s = { ...s, deck: deck.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => rulesTable(x, a, ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const pick = (by: string, player: string): RulesAction => ({ type: 'choose', by, player });
const take = (s: RulesState, by: string, from: string, label: string): RulesAction => ({ type: 'choose', by, card: s.hands[from]!.find((x) => x.label === label)!.id });

describe('Steal a card from a player', () => {
  it('pick a player, then one of their cards: it joins your hand; the Steal card is discarded', () => {
    const { s, go } = table(['steal'], {}, { b: ['n4', 'n7'] });
    let t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ kind: 'target', effect: 'steal', allowed: ['b'] }); // c has no cards; never yourself
    t = go(t, pick('a', 'b'));
    expect(t.pending).toMatchObject({ kind: 'take', from: 'b', effect: 'steal' });
    t = go(t, take(t, 'a', 'b', '7'));
    expect(labels(t, 'a')).toEqual(['7']);
    expect(labels(t, 'b')).toEqual(['4']);
    expect(t.discard.map((x) => x.label)).toEqual(['STEA']);
    expect(t.active).toBe('b');
  });
  it('a stolen duplicate busts the thief at once (rule 6)', () => {
    const { s, go } = table(['n7', 'steal'], { turns: 'untilStay' }, { b: ['n7'] });
    let t = go(s, draw('a'), draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '7'));
    expect(t.status.a).toBe('bust');
    expect(t.bust.a).toEqual({ kind: 'duplicate', label: '7' });
  });
  it('no one with cards: no one to target, and the card is discarded', () => {
    const { s, go } = table(['steal']);
    const t = go(s, draw('a'));
    expect(t.pending).toBeNull();
    expect(t.notes).toContain(NOTE.noTarget);
    expect(t.discard.map((x) => x.label)).toEqual(['STEA']);
  });
  it('"Next player" with an empty hand is no valid target; Yourself is never offered', () => {
    const { s, go } = table(['stealnext'], {}, { c: ['n2'] });
    expect(go(s, draw('a')).notes).toContain(NOTE.noTarget);
    expect(normalizeAction({ effect: 'steal', when: 'now', target: 'self' }).target).toBe('other');
  });
  it('Shields can be stolen: on (default) a Shield can be taken; off it can not, and a hand of only Shields has nothing to take', () => {
    const on = table(['steal'], {}, { b: ['shield'] });
    let t = on.go(on.s, draw('a'), pick('a', 'b'));
    t = on.go(t, take(t, 'a', 'b', 'SHIE'));
    expect(labels(t, 'a')).toEqual(['SHIE']);

    const off = table(['steal'], { stealShields: false }, { b: ['shield', 'n3'] });
    t = off.go(off.s, draw('a'), pick('a', 'b'));
    expect(takeable(t, IX, off.ctx.rules, 'b').map((x) => x.label)).toEqual(['3']);
    expect(off.go(t, take(t, 'a', 'b', 'SHIE'))).toBe(t); // refused
    const only = table(['steal'], { stealShields: false }, { b: ['shield'] });
    expect(only.go(only.s, draw('a')).notes).toContain(NOTE.noTarget);
    expect(targetsFor(only.s, 'a', { effect: 'steal', when: 'now', target: 'any' }, only.ctx.rules, IX)).toBeNull();
  });
  it('Shields can be stolen applies to Swap too', () => {
    const off = table(['swap'], { stealShields: false }, { b: ['shield'] });
    const t = off.go(off.s, draw('a'), pick('a', 'b'));
    expect(t.notes).toContain(NOTE.noCards);
    expect(t.pending).toBeNull();
  });
  it('Undo takes back the whole steal', () => {
    const { s, go } = table(['steal'], {}, { b: ['n4'] });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '4'), { type: 'undo' });
    expect(labels(t, 'b')).toEqual(['4']);
    expect(t.deck.map((x) => x.label)).toEqual(['STEA']);
  });
});

describe('All or nothing', () => {
  const bonus = { bonus: { n: 3, x: 15 } };
  it("they can't stay; the area keeps taking turns; Undo clears it", () => {
    const { s, go } = table(['n1', 'aonself', 'n2'], bonus);
    let t = go(s, draw('a'), draw('b'));
    expect(t.aon.b).toBe(true); // always the drawer: no player to pick
    expect(t.pending).toBeNull();
    t = go(t, draw('c'));
    expect(t.active).toBe('a');
    t = go(t, draw('a'));
    expect(go(t, { type: 'stay', by: 'b' })).toBe(t);
    expect(go(s, draw('a'), draw('b'), { type: 'undo' }).aon.b).toBe(false);
  });
  it('the only win is the bonus themselves: the round total plus the bonus', () => {
    const { s, go, ctx } = table(['aonself', 'n1', 'n2', 'n3'], { ...bonus, turns: 'untilStay' });
    const t = go(s, draw('a'), draw('a'), draw('a'), draw('a'));
    expect(t.roundEnd).toBe('bonus');
    expect(roundResult(t, ctx, 'bonus').players.a).toMatchObject({ score: 6 + 15, allOrNothing: true });
  });
  it('a bust scores 0, even with a bust score that keeps a share', () => {
    const { s, go, ctx } = table(['aonself', 'n4', 'n4'], { ...bonus, turns: 'untilStay', bustKeepPct: 50 });
    const t = go(s, draw('a'), draw('a'), draw('a'));
    expect(t.status.a).toBe('bust');
    expect(roundResult(t, ctx, 'allOut').players.a!.score).toBe(0);
  });
  it('put out (by an action or by hand) scores 0', () => {
    const { s, go, ctx } = table(['aonself', 'n9', 'out'], { ...bonus, allowManual: true });
    let t = go(s, draw('a'), draw('b'), draw('c'), pick('c', 'a'));
    expect(t.status.a).toBe('putOut');
    expect(roundResult(t, ctx, 'allOut').players.a!.score).toBe(0);
    const m = table(['n9', 'aonself'], { ...bonus, allowManual: true });
    t = m.go(m.s, draw('a'), draw('b'), { type: 'putOut', by: 'c', to: 'b' });
    expect(t.status.b).toBe('putOut');
    expect(roundResult(t, m.ctx, 'allOut').players.b!.score).toBe(0);
  });
  it("another player's bonus, or the deck running out, scores 0", () => {
    const { s, go, ctx } = table(['n7', 'aonself', 'n1', 'n2', 'n3'], { ...bonus, turns: 'untilStay' });
    // b draws All or nothing; then a reaches the bonus (set up below), not b.
    let t = go(s, draw('a'), { type: 'stay', by: 'a' }, draw('b'));
    expect(t.aon.b).toBe(true);
    t = { ...t, roundEnd: 'bonus', bonus: { ...t.bonus, a: 15 }, hands: { ...t.hands, a: [c('n7'), c('n1'), c('n2')] } };
    const res = roundResult({ ...t, hands: { ...t.hands, b: [c('n7')] } }, ctx, 'bonus');
    expect(res.players.b!.score).toBe(0);
    expect(res.players.a!.score).toBe(7 + 1 + 2 + 15);
    const d = table(['aonself', 'n9'], { ...bonus, endDeckOut: true });
    t = d.go(d.s, draw('a'), draw('b'));
    expect(t.roundEnd).toBe('deckOut');
    expect(roundResult(t, d.ctx, 'deckOut').players.a!.score).toBe(0);
  });
  it('a Shield still saves a bust; two All or nothing cards are no different from one', () => {
    const { s, go } = table(['aonself', 'n4', 'n4'], { ...bonus, turns: 'untilStay' }, { a: ['shield'] });
    const t = go(s, draw('a'), draw('a'), draw('a'));
    expect(t.status.a).toBe('in');
    expect(t.aon.a).toBe(true);
    const two = table(['aonself', 'aonself'], { ...bonus, turns: 'untilStay' });
    expect(two.go(two.s, draw('a'), draw('a')).aon).toEqual({ a: true, b: false, c: false });
  });
  it('editor check: a warning without the unique numbers bonus; saving is still allowed', () => {
    expect(rulesWarning(R(), TYPES)).toBe(AON_WARNING);
    expect(rulesWarning(R(bonus), TYPES)).toBeNull();
    expect(
      rulesWarning(
        R(),
        TYPES.filter((t) => t.action?.effect !== 'allOrNothing'),
      ),
    ).toBeNull();
    expect(typeProblem(TYPES.find((t) => t.id === 'aonself')!)).toBeNull();
  });
});

describe('Discard all', () => {
  it('Everything: the whole hand, Shields too; the player stays in', () => {
    const { s, go } = table(['clear'], {}, { b: ['n3', 'x2', 'shield'] });
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(t.hands.b).toEqual([]);
    expect(t.status.b).toBe('in');
    expect(t.discard.map((x) => x.label)).toEqual(['3', '×2', 'SHIE', 'CLEA']);
  });
  it('Number cards only: modifiers and Shields stay', () => {
    const { s, go } = table(['clearnum'], {}, { b: ['n3', 'x2', 'shield', 'skip5'] });
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'b')).toEqual(['×2', 'SHIE']);
  });
  it('a Discard all that counts as a number is never discarded by its own effect: it is the only card left', () => {
    const { s, go } = table(['clear5'], {}, { a: ['n3', 'n8'] });
    const t = go(s, draw('a'));
    expect(labels(t, 'a')).toEqual(['CLEA']);
    expect(handScore(IX, t.hands.a!, R()).score).toBe(5);
    expect(go(t, { type: 'undo' }).hands.a!.map((x) => x.label)).toEqual(['3', '8']);
  });
});

describe('Action cards that also count as numbers', () => {
  it('after the action, the card stays in the hand as its Number value: total, unique numbers, N cards', () => {
    const { s, go } = table(['skip5'], {}, {});
    const t = go(s, draw('a'), pick('a', 'b'));
    expect(labels(t, 'a')).toEqual(['SKIP']);
    expect(t.active).toBe('c'); // b's turn was skipped
    expect(handScore(IX, t.hands.a!, R()).score).toBe(5);
    expect(distinctNumbers(IX, [...t.hands.a!, c('n2')])).toBe(2);
    expect(numberCards(IX, t.hands.a!)).toHaveLength(1);
    expect(numberBadge(IX.get('skip5'))).toBe('5');
    expect(usable(t, IX, t.hands.a![0]!)).toBe(false);
  });
  it('duplicates always compare the Number value, in either mode', () => {
    for (const mode of ['points', 'label'] as const) {
      const { s, go } = table(['skip5'], { bustDuplicate: mode }, { a: ['n5'] });
      const t = go(s, draw('a'), pick('a', 'b'));
      expect(t.status.a).toBe('bust');
      expect(t.bust.a).toEqual({ kind: 'duplicate', label: '5' });
      expect(isDuplicate(IX, [c('skip5')], c('n5'), mode)).toBe(true);
    }
    expect(isDuplicate(IX, [c('skip5')], c('n4'), 'label')).toBe(false);
  });
  it('a kept one counts as a number until used, and stays a number after', () => {
    const { s, go } = table(['keep5', 'n1'], { turns: 'untilStay' });
    let t = go(s, draw('a'));
    expect(handScore(IX, t.hands.a!, R()).score).toBe(5);
    expect(usable(t, IX, t.hands.a![0]!)).toBe(true);
    t = go(t, { type: 'use', by: 'a', card: t.hands.a![0]!.id }, pick('a', 'c'));
    expect(t.skipNext.c).toBe(true);
    expect(labels(t, 'a')).toEqual(['KEEP']);
    expect(usable(t, IX, t.hands.a![0]!)).toBe(false);
    expect(go(t, { type: 'use', by: 'a', card: t.hands.a![0]!.id })).toBe(t);
    expect(handScore(IX, t.hands.a!, R()).score).toBe(5);
  });
  it('Undo of using one puts it back as usable', () => {
    const { s, go } = table(['keep5', 'n1'], { turns: 'untilStay' });
    let t = go(s, draw('a'));
    const id = t.hands.a![0]!.id;
    t = go(t, { type: 'use', by: 'a', card: id }, pick('a', 'c'), { type: 'undo' });
    expect(usable(t, IX, t.hands.a![0]!)).toBe(true);
    expect(t.skipNext.c).toBe(false);
  });
  it('a kept number action that duplicates busts when it lands', () => {
    const { s, go } = table(['keep5'], {}, { a: ['n5'] });
    expect(go(s, draw('a')).status.a).toBe('bust');
  });
  it('the Number value is checked −99 to 999', () => {
    expect(typeProblem({ ...act('x', { effect: 'skip', asNumber: 1000 }) })).toBe('Number value is -99 to 999');
  });
});

describe('Swap in three steps (2026-12-31 fix)', () => {
  it('tap the player, tap the card to take, tap one of yours to give; the turn moves on only after', () => {
    const { s, go } = table(['swap'], {}, { a: ['n1', 'n2'], b: ['n8'] });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '8'));
    expect(t.pending).toMatchObject({ kind: 'giveBack', to: 'b' });
    expect(t.active).toBe('a');
    t = go(t, take(t, 'a', 'a', '2'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['1', '8']);
    expect(labels(t, 'b')).toEqual(['2']);
    expect(t.discard.map((x) => x.label)).toEqual(['SWAP']);
    expect(t.active).toBe('b');
    // Undo reverses the whole swap.
    const u = go(t, { type: 'undo' });
    expect(labels(u, 'a')).toEqual(['1', '2']);
    expect(labels(u, 'b')).toEqual(['8']);
    expect(u.deck.map((x) => x.label)).toEqual(['SWAP']);
  });
  it('the card just taken can not be given back', () => {
    const { s, go } = table(['swap'], {}, { a: ['n1'], b: ['n8'] });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '8'));
    expect(go(t, take(t, 'a', 'a', '8'))).toBe(t);
  });
  it('taking a duplicate does not bust before you give one back', () => {
    const { s, go } = table(['swap'], {}, { a: ['n7', 'n1'], b: ['n7'] });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '7'));
    expect(t.status.a).toBe('in');
    expect(t.pending).toMatchObject({ kind: 'giveBack' });
    t = go(t, { type: 'choose', by: 'a', card: t.hands.a!.find((x) => x.label === '7' && x.id !== (t.pending as { taken: string }).taken)!.id });
    expect(t.status.a).toBe('in');
    expect(t.status.b).toBe('in');
  });
  it('with no other cards you only take', () => {
    const { s, go } = table(['swap'], {}, { b: ['n8'] });
    let t = go(s, draw('a'), pick('a', 'b'));
    t = go(t, take(t, 'a', 'b', '8'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['8']);
  });
  it('a Shield counts as a card to give when Shields can be stolen; not when they can not', () => {
    const on = table(['swap'], {}, { a: ['shield'], b: ['n8'] });
    let t = on.go(on.s, draw('a'), pick('a', 'b'));
    t = on.go(t, take(t, 'a', 'b', '8'));
    expect(t.pending).toMatchObject({ kind: 'giveBack' });
    t = on.go(t, take(t, 'a', 'a', 'SHIE'));
    expect(labels(t, 'b')).toEqual(['SHIE']);
    const off = table(['swap'], { stealShields: false }, { a: ['shield'], b: ['n8'] });
    t = off.go(off.s, draw('a'), pick('a', 'b'));
    t = off.go(t, take(t, 'a', 'b', '8'));
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['SHIE', '8']);
    const mixed = table(['swap'], { stealShields: false }, { a: ['shield', 'n2'], b: ['n8'] });
    t = mixed.go(mixed.s, draw('a'), pick('a', 'b'));
    t = mixed.go(t, take(t, 'a', 'b', '8'));
    expect(go2(mixed, t, 'SHIE')).toBe(t); // a Shield can't be given when Shields can't change hands
    t = mixed.go(t, take(t, 'a', 'a', '2'));
    expect(labels(t, 'b')).toEqual(['2']);
  });
});
const go2 = (m: ReturnType<typeof table>, t: RulesState, label: string) => m.go(t, take(t, 'a', 'a', label));

describe('targets per effect (FR-22 AC-2, 2026-12-31)', () => {
  it('moving a card needs another player; fixed effects target the drawer; the rest offer all four', () => {
    expect(targetsOffered('swap')).toEqual(['other', 'next']);
    expect(targetsOffered('steal')).toEqual(['other', 'next']);
    expect(targetsOffered('give')).toEqual(['other', 'next']);
    for (const e of ['drawN', 'putOut', 'skip', 'discard', 'discardAll'] as const) expect(targetsOffered(e)).toEqual(['any', 'other', 'self', 'next']);
    for (const e of ['shield', 'drawAgain', 'allOrNothing'] as const) expect(fixedTarget(e)).toBe(true);
  });
  it('migration: a target no longer allowed becomes Another player; fixed effects become Yourself', () => {
    expect(normalizeAction({ effect: 'swap', when: 'now', target: 'any' }).target).toBe('other');
    expect(normalizeAction({ effect: 'give', when: 'now', target: 'self' }).target).toBe('other');
    expect(normalizeAction({ effect: 'swap', when: 'now', target: 'next' }).target).toBe('next');
    expect(normalizeAction({ effect: 'allOrNothing', when: 'now', target: 'other' }).target).toBe('self');
    expect(normalizeAction({ effect: 'discard', when: 'now', target: 'self' }).target).toBe('self');
  });
});
