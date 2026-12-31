import { describe, expect, it } from 'vitest';
import { acceptTap, canTarget, everyoneOut, nextIn, noCardsLeft, startTable, table, UNDO_LABEL, type TableAction, type TableState } from './table';
import type { CardType } from './types';

const types: CardType[] = [
  { id: 'n', label: '1', color: 'red', count: 6 },
  { id: 'w', label: 'Wild', color: 'purple', count: 2 },
];
const P = ['a', 'b', 'c', 'd'];
const run = (s: TableState, ...as: TableAction[]) => as.reduce(table, s);
const start = (seats = P, starter = 'a', seed = 1) => startTable(types, seats, starter, seed);
const hand = (s: TableState, id: string) => s.hands[id]!.map((c) => c.id);
const { last: _l, ...coreOf } = start();
void _l;
const core = (s: TableState) => {
  const { last, ...rest } = s;
  void last;
  return rest;
};

describe('start and turn order (FR-21 AC-10)', () => {
  it('a seeded, shuffled deck; empty hands; the chosen starter goes first', () => {
    const s = start(P, 'c', 7);
    expect(s.deck.length).toBe(8);
    expect(start(P, 'c', 7)).toEqual(s);
    expect(start(P, 'c', 8).deck).not.toEqual(s.deck);
    expect(s.active).toBe('c');
    expect(s.round).toBe(1);
    expect(Object.values(s.hands).every((h) => h.length === 0)).toBe(true);
    expect(Object.keys(coreOf)).toContain('seed');
  });
  it('clockwise, skipping players who are out (several in a row), wrapping; null when all are out', () => {
    const out = { a: false, b: true, c: true, d: false };
    expect(nextIn({ seats: P, out }, 'a')).toBe('d');
    expect(nextIn({ seats: P, out }, 'd')).toBe('a');
    expect(nextIn({ seats: P, out: { a: false, b: true, c: true, d: true } }, 'a')).toBe('a');
    expect(nextIn({ seats: P, out: { a: true, b: true, c: true, d: true } }, 'a')).toBeNull();
  });
  it('only the active player acts', () => {
    const s = start();
    expect(run(s, { type: 'draw', by: 'b' })).toBe(s);
    expect(run(s, { type: 'skip', by: 'c' })).toBe(s);
  });
});

describe('draw and go out pass the turn (AC-11, AC-12)', () => {
  it('draw takes the top card into the hand, in draw order, then passes the turn', () => {
    const s = start();
    const top = s.deck[0]!.id;
    const t = run(s, { type: 'draw', by: 'a' });
    expect(hand(t, 'a')).toEqual([top]);
    expect(t.deck.length).toBe(7);
    expect(t.active).toBe('b');
    const u = run(t, { type: 'draw', by: 'b' }, { type: 'draw', by: 'c' }, { type: 'draw', by: 'd' }, { type: 'draw', by: 'a' });
    expect(hand(u, 'a')).toEqual([top, t.deck[3]!.id]);
  });
  it('going out keeps the hand and passes the turn; out players are skipped after that', () => {
    const s = run(start(), { type: 'draw', by: 'a' }, { type: 'goOut', by: 'b' });
    expect(s.out.b).toBe(true);
    expect(s.active).toBe('c');
    const t = run(s, { type: 'skip', by: 'c' }, { type: 'skip', by: 'd' }, { type: 'skip', by: 'a' });
    expect(t.active).toBe('c');
    expect(run(start(), { type: 'draw', by: 'a' }, { type: 'goOut', by: 'b' }).hands.a!.length).toBe(1);
  });
});

describe('card actions keep the turn (AC-13)', () => {
  const dealt = () => run(start(), { type: 'deal', by: 'a', n: 3, to: 'a' });
  it('discard moves a card from the hand to the top of the discard pile', () => {
    const s = dealt();
    const card = s.hands.a![1]!;
    const t = run(s, { type: 'discard', by: 'a', card: card.id });
    expect(hand(t, 'a')).toEqual([s.hands.a![0]!.id, s.hands.a![2]!.id]);
    expect(t.discard.at(-1)).toEqual(card);
    expect(t.active).toBe('a');
  });
  it('give moves a card to another player who is not out; never to yourself or to a player who is out', () => {
    const s = dealt();
    const card = s.hands.a![0]!;
    const t = run(s, { type: 'give', by: 'a', card: card.id, to: 'c' });
    expect(hand(t, 'c')).toEqual([card.id]);
    expect(t.hands.a!.length).toBe(2);
    expect(t.active).toBe('a');
    expect(run(s, { type: 'give', by: 'a', card: card.id, to: 'a' })).toBe(s);
    const out = run(start(), { type: 'skip', by: 'a' }, { type: 'goOut', by: 'b' }, { type: 'skip', by: 'c' }, { type: 'skip', by: 'd' }, { type: 'deal', by: 'a', n: 1, to: 'a' });
    expect(run(out, { type: 'give', by: 'a', card: out.hands.a![0]!.id, to: 'b' })).toBe(out);
  });
  it('a card not in your hand does nothing', () => {
    const s = dealt();
    expect(run(s, { type: 'discard', by: 'a', card: 'nope' })).toBe(s);
  });
});

describe('the center deck button (AC-14)', () => {
  it('deal 1, 2 or 3 cards, in order, to yourself or anyone not out; the turn stays', () => {
    const s = start();
    const t = run(s, { type: 'deal', by: 'a', n: 2, to: 'c' });
    expect(hand(t, 'c')).toEqual([s.deck[0]!.id, s.deck[1]!.id]);
    expect(t.active).toBe('a');
    expect(t.last).toMatchObject({ kind: 'deal', by: 'a', to: 'c', n: 2 });
    expect(hand(run(s, { type: 'deal', by: 'a', n: 3, to: 'a' }), 'a').length).toBe(3);
    expect(hand(run(s, { type: 'deal', by: 'a', n: 1, to: 'b' }), 'b').length).toBe(1);
    const bOut = run(s, { type: 'skip', by: 'a' }, { type: 'goOut', by: 'b' });
    expect(run(bOut, { type: 'deal', by: 'c', n: 1, to: 'b' })).toBe(bOut);
  });
  it('put out yourself (passes the turn) or another player (keeps it); not someone already out', () => {
    const s = start();
    const self = run(s, { type: 'putOut', by: 'a', to: 'a' });
    expect(self.out.a).toBe(true);
    expect(self.active).toBe('b');
    const other = run(s, { type: 'putOut', by: 'a', to: 'c' });
    expect(other.out.c).toBe(true);
    expect(other.active).toBe('a');
    expect(run(other, { type: 'putOut', by: 'a', to: 'c' })).toBe(other);
    expect(other.last).toMatchObject({ kind: 'putOut', by: 'a', to: 'c' });
  });
  it('skip ends the turn without drawing', () => {
    const s = start();
    const t = run(s, { type: 'skip', by: 'a' });
    expect(t.active).toBe('b');
    expect(t.deck).toEqual(s.deck);
  });
});

describe('end of round (AC-16)', () => {
  const allOut = () => run(start(P, 'b'), { type: 'draw', by: 'b' }, { type: 'deal', by: 'c', n: 2, to: 'a' }, { type: 'goOut', by: 'c' }, { type: 'goOut', by: 'd' }, { type: 'goOut', by: 'a' }, { type: 'goOut', by: 'b' });
  it('everyone out: no one is active, and the round does not end by itself', () => {
    const s = allOut();
    expect(everyoneOut(s)).toBe(true);
    expect(s.active).toBeNull();
    expect(s.round).toBe(1);
    expect(s.hands.a!.length).toBe(2);
    expect(run(s, { type: 'draw', by: 'a' })).toBe(s);
  });
  it('End round only once everyone is out', () => {
    const s = run(start(), { type: 'goOut', by: 'a' });
    expect(run(s, { type: 'endRound' })).toBe(s);
  });
  it('End round: every hand to the discard pile, everyone back in; the next starter follows the last player out', () => {
    const s = allOut();
    const e = run(s, { type: 'endRound' });
    expect(e.discard.length).toBe(3);
    expect(Object.values(e.hands).every((h) => !h.length)).toBe(true);
    expect(Object.values(e.out).every((o) => !o)).toBe(true);
    expect(e.round).toBe(2);
    expect(e.starter).toBe('c');
    expect(e.active).toBe('c');
    expect(e.last).toMatchObject({ kind: 'endRound', by: null });
    // b went out last, so round 2 starts with c. In round 2 b goes out last again: round 3 starts with c, not d.
    const r3 = run(e, { type: 'goOut', by: 'c' }, { type: 'goOut', by: 'd' }, { type: 'goOut', by: 'a' }, { type: 'goOut', by: 'b' }, { type: 'endRound' });
    expect(r3.starter).toBe('c');
  });
  it('Undo end round restores everything', () => {
    const s = allOut();
    const back = run(s, { type: 'endRound' }, { type: 'undo' });
    expect(core(back)).toEqual(core(s));
  });
});

describe('Undo (AC-15): one step, the exact state before', () => {
  const base = run(start(), { type: 'deal', by: 'a', n: 2, to: 'a' });
  const cases: [string, TableAction][] = [
    ['draw', { type: 'draw', by: 'a' }],
    ['out', { type: 'goOut', by: 'a' }],
    ['discard', { type: 'discard', by: 'a', card: base.hands.a![0]!.id }],
    ['give', { type: 'give', by: 'a', card: base.hands.a![1]!.id, to: 'd' }],
    ['deal', { type: 'deal', by: 'a', n: 3, to: 'b' }],
    ['putOut', { type: 'putOut', by: 'a', to: 'c' }],
    ['skip', { type: 'skip', by: 'a' }],
  ];
  for (const [kind, action] of cases)
    it(`undo ${kind}`, () => {
      const after = run(base, action);
      expect(after.last?.kind).toBe(kind);
      expect(after.last?.by).toBe('a');
      expect(UNDO_LABEL[after.last!.kind]).toMatch(/^Undo /);
      expect(core(run(after, { type: 'undo' }))).toEqual(core(base));
    });
  it('an undone draw puts the same card back on top (no redraw)', () => {
    const top = base.deck[0]!;
    const back = run(base, { type: 'draw', by: 'a' }, { type: 'undo' });
    expect(back.deck[0]).toEqual(top);
    expect(hand(run(back, { type: 'draw', by: 'a' }), 'a').at(-1)).toBe(top.id);
  });
  it('one step only: after an undo there is nothing more to undo', () => {
    const once = run(base, { type: 'skip', by: 'a' }, { type: 'skip', by: 'b' }, { type: 'undo' });
    expect(once.last).toBeNull();
    expect(run(once, { type: 'undo' })).toBe(once);
    expect(once.active).toBe('b');
  });
});

describe('deck empty (AC-17)', () => {
  const tiny: CardType[] = [{ id: 't', label: 'T', color: 'red', count: 3 }];
  const two = ['a', 'b'];
  it('a draw from an empty deck reshuffles the discard pile first, seeded', () => {
    let s = startTable(tiny, two, 'a', 3);
    s = run(s, { type: 'deal', by: 'a', n: 3, to: 'a' });
    s = run(s, ...s.hands.a!.slice(0, 2).map((c) => ({ type: 'discard', by: 'a', card: c.id }) as TableAction));
    expect(s.deck.length).toBe(0);
    const d = run(s, { type: 'draw', by: 'a' });
    expect(d.last).toMatchObject({ kind: 'draw', reshuffled: true });
    expect(d.discard).toEqual([]);
    expect(d.deck.length + d.hands.a!.length).toBe(3);
    expect(run(s, { type: 'draw', by: 'a' })).toEqual(d);
    // Undo puts the discard pile back as it was.
    expect(core(run(d, { type: 'undo' }))).toEqual(core(s));
  });
  it('a deal reshuffles in the middle, and deals fewer when the cards run out', () => {
    let s = startTable(tiny, two, 'a', 5);
    s = run(s, { type: 'deal', by: 'a', n: 2, to: 'a' });
    s = run(s, { type: 'discard', by: 'a', card: s.hands.a![0]!.id });
    // deck 1, discard 1, hand 1: deal 3 to b takes the deck card, reshuffles, takes the discard, then stops.
    const d = run(s, { type: 'deal', by: 'a', n: 3, to: 'b' });
    expect(d.hands.b!.length).toBe(2);
    expect(d.last).toMatchObject({ kind: 'deal', n: 2, reshuffled: true });
  });
  it('no cards anywhere: draw and deal do nothing', () => {
    let s = startTable(tiny, two, 'a', 1);
    s = run(s, { type: 'deal', by: 'a', n: 3, to: 'b' });
    expect(noCardsLeft(s)).toBe(true);
    expect(run(s, { type: 'draw', by: 'a' })).toBe(s);
    expect(run(s, { type: 'deal', by: 'a', n: 1, to: 'a' })).toBe(s);
  });
  it('the state survives JSON (the sessionStorage copy)', () => {
    const s = run(start(), { type: 'deal', by: 'a', n: 2, to: 'b' }, { type: 'draw', by: 'a' });
    const copy = JSON.parse(JSON.stringify(s)) as TableState;
    expect(copy).toEqual(s);
    expect(core(run(copy, { type: 'undo' }))).toEqual(core(s.last!.before as TableState));
  });
});

describe('tap debounce (AC-11)', () => {
  it('accepts a tap at 500 ms, rejects one at 499 ms; the first tap always counts', () => {
    expect(acceptTap(null, 0)).toBe(true);
    expect(acceptTap(1000, 1500)).toBe(true);
    expect(acceptTap(1000, 1499)).toBe(false);
  });
  it('targets: anyone who is not out', () => {
    const s = run(start(), { type: 'putOut', by: 'a', to: 'b' });
    expect(canTarget(s, 'b')).toBe(false);
    expect(canTarget(s, 'a')).toBe(true);
    expect(canTarget(s, 'z')).toBe(false);
  });
});
