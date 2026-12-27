import { describe, expect, it } from 'vitest';
import { editorStandings, pendingChoices, penaltyOrder, standingsAfter, statusAfter, statusText, withChoice, type ChoiceContext } from './brutalChoice';
import { flip7Score, rulesOf, type Flip7Raw } from './scoring';

const BRUTAL = rulesOf({ edition: 'vengeance', brutal: true });
type Cards = Extract<Flip7Raw, { mode: 'cards' }>;
const c = (extra: Partial<Cards> = {}): Flip7Raw => ({ mode: 'cards', cards: [], mods: [], x2: false, bust: false, ...extra });
const FLIP = [1, 2, 3, 4, 5, 6, 7]; // 28
const ctx = (banked: Record<string, number>, raws: Record<string, Flip7Raw>, targets?: Record<string, number>): ChoiceContext => ({
  ids: Object.keys(raws),
  banked,
  targets: targets ?? Object.fromEntries(Object.keys(raws).map((id) => [id, 200])),
  raws,
  rules: BRUTAL,
});
const view = (rows: ReturnType<typeof standingsAfter>) => rows.map((r) => [r.playerId, r.total, r.delta]);
const names = (id: string) => ({ a: 'Bryan', b: 'Paul', c: 'Kylie', d: 'Dana' })[id]!;

describe('a pending Brutal Flip 7', () => {
  it('scores no bonus and no penalty until the choice is made', () => {
    expect(flip7Score(c({ cards: FLIP }), BRUTAL)).toBe(28);
    expect(flip7Score(c({ cards: FLIP, flip7Choice: { type: 'bonus' } }), BRUTAL)).toBe(43);
    // Old typed rounds keep their saved meaning.
    expect(flip7Score({ mode: 'number', value: 30, bust: false, flip7: true }, BRUTAL)).toBe(45);
  });
  it('two Flip 7s in one round are asked in seat order', () => {
    const raws = { a: c({ cards: [4] }), b: c({ cards: FLIP }), c: c({ cards: [0, 2, 4, 6, 8, 10, 12] }), d: c({ cards: FLIP, flip7Choice: { type: 'bonus' } }) };
    expect(pendingChoices(['a', 'b', 'c', 'd'], raws, BRUTAL)).toEqual(['b', 'c']);
    // The first choice is part of the second sheet's standings.
    const after = withChoice(raws, 'b', { type: 'penalty', targetPlayerId: 'c' });
    expect(pendingChoices(['a', 'b', 'c', 'd'], after, BRUTAL)).toEqual(['c']);
    const rows = standingsAfter(ctx({ a: 0, b: 0, c: 0, d: 0 }, after), 'c', null);
    expect(rows.find((r) => r.playerId === 'c')!.total).toBe(42 - 15);
    expect(pendingChoices(['a'], { a: c({ cards: FLIP }) }, rulesOf({ edition: 'vengeance' }))).toEqual([]); // standard Vengeance: always +15
  });
});

describe('standings after each option', () => {
  const raws = { a: c({ cards: FLIP }), b: c({ cards: [12] }), c: c({ cards: [5], bust: true, minus: [4] }) };
  const base = ctx({ a: 150, b: 170, c: 10 }, raws);
  it('nothing picked: no bonus or penalty', () => {
    expect(view(standingsAfter(base, 'a', null))).toEqual([
      ['b', 182, 0],
      ['a', 178, 0],
      ['c', 6, 0],
    ]);
  });
  it('+15 re-sorts with ▲15 for the player who flipped 7', () => {
    expect(view(standingsAfter(base, 'a', { type: 'bonus' }))).toEqual([
      ['a', 193, 15],
      ['b', 182, 0],
      ['c', 6, 0],
    ]);
  });
  it('−15 on a busted player keeps their minus cards, and goes below 0 with ▼15', () => {
    const rows = standingsAfter(ctx({ a: 150, b: 170, c: 5 }, raws), 'a', { type: 'penalty', targetPlayerId: 'c' });
    expect(view(rows)).toEqual([
      ['b', 182, 0],
      ['a', 178, 0],
      ['c', -14, -15], // 5 − 4 − 15
    ]);
  });
  it('handicap targets: the FR-11 order is margin past own target first', () => {
    const h = ctx({ a: 150, b: 170, c: 10 }, raws, { a: 180, b: 250, c: 50 });
    // Margins with +15: a 193−180 = +13, b 182−250 = −68, c 6−50 = −44.
    expect(standingsAfter(h, 'a', { type: 'bonus' }).map((r) => r.playerId)).toEqual(['a', 'c', 'b']);
  });
  it('the −15 options list everyone else by projected total, highest first', () => {
    expect(penaltyOrder(base, 'a')).toEqual(['b', 'c']);
  });
});

describe('the status line', () => {
  const raws = { a: c({ cards: FLIP }), b: c({ cards: [5, 10] }), c: c({ cards: [3] }) };
  const base = ctx({ a: 150, b: 185, c: 100 }, raws);
  const status = (choice: Parameters<typeof standingsAfter>[2], context = base) => statusText(statusAfter(standingsAfter(context, 'a', choice)), 'a', names);
  it('ends with a named winner, or "you win"', () => {
    expect(status(null)).toBe('Game ends · Paul wins');
    expect(status({ type: 'bonus' })).toBe('Game ends · Paul wins'); // Bryan 193, Paul 200
    expect(status(null, ctx({ a: 175, b: 150, c: 100 }, raws))).toBe('Game ends · you win'); // 203
  });
  it('continues: with the target, or "their target" when targets differ', () => {
    expect(status({ type: 'penalty', targetPlayerId: 'b' })).toBe('Game continues · no one reaches 200');
    expect(status({ type: 'penalty', targetPlayerId: 'b' }, ctx({ a: 150, b: 185, c: 100 }, raws, { a: 200, b: 250, c: 300 }))).toBe('Game continues · no one reaches their target');
  });
  it('a tie: play another round (FR-11 AC-4)', () => {
    // Bryan 172 + 28 = 200 and Paul 185 + 15 = 200, both to 200.
    expect(status(null, ctx({ a: 172, b: 185, c: 100 }, raws))).toBe('Tie · play another round');
  });
});

it("the Rounds editor's standings leave out the round being edited", () => {
  const seats = [{ player: { id: 'a' }, mp: { target: 250 } }, { player: { id: 'b' }, mp: { target: null } }];
  const r = (id: string, a: number, b: number, confirmed = true) => ({ id, confirmed, entries: [{ playerId: 'a', score: a }, { playerId: 'b', score: b }] });
  expect(editorStandings(seats, [r('1', 10, 20), r('2', 30, 40), r('3', 5, 5, false)], { id: '2' }, 200)).toEqual({ banked: { a: 10, b: 20 }, targets: { a: 250, b: 200 } });
});
