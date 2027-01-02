import { describe, expect, it } from 'vitest';
import { sortHand } from '../handOrder';
import type { Card, CardType } from '../types';
import { CHAIN_CAP, NOTE, projected, rulesTable, shields, startRules, targetsFor, type RulesAction, type RulesState } from './engine';
import { DEFAULT_RULES, type ActionSpec, type DeckRules, type Effect, type Target } from './model';
import { gameEnd, handScore, indexTypes, placements } from './scoring';
import { takeAll, autos } from './testing';

/** Synthetic generic cards only (CLAUDE.md): numbers, +N/×N modifiers and one type per effect. */
const num = (n: number, label = String(n)): CardType => ({ id: `n${label}`, label, color: 'blue', count: 1, kind: 'number', points: n });
const act = (id: string, effect: Effect, target: Target = 'other', when: 'now' | 'keep' = 'now', n?: number): CardType => ({
  id,
  label: id.toUpperCase().slice(0, 4),
  color: 'purple',
  count: 1,
  kind: 'action',
  action: { effect, target, when, ...(n ? { n } : {}) } as ActionSpec,
});
const TYPES: CardType[] = [
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map((n) => num(n)),
  { id: 'five', label: 'V', color: 'teal', count: 1, kind: 'number', points: 5 }, // same points as "5", another label
  { id: 'p4', label: '+4', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 4 } },
  { id: 'x2', label: '×2', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } },
  { id: 'x3', label: '×3', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 3 } },
  { id: 'mod5', label: '5', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 5 } }, // labelled like a Number
  act('give', 'give'),
  act('giveany', 'give', 'any'),
  act('skip', 'skip'),
  act('skipnext', 'skip', 'next'),
  act('draw2', 'drawN', 'other', 'now', 2),
  act('draw3self', 'drawN', 'self', 'now', 3),
  act('drawnext', 'drawN', 'next', 'now', 1),
  act('out', 'putOut'),
  act('outself', 'putOut', 'self'),
  act('shield', 'shield', 'self', 'keep'),
  act('again', 'drawAgain', 'self'),
  act('swap', 'swap'),
  act('disc', 'discard', 'any'),
  act('keepskip', 'skip', 'other', 'keep'),
  act('bomb', 'skip', 'self'), // the chosen bust card in one test
];
const IX = indexTypes(TYPES);
let k = 0;
/** A card of type `id`, unique in the test. */
const c = (id: string): Card => ({ id: `${id}#${k++}`, label: IX.get(id)!.label, color: IX.get(id)!.color });

const SEATS = ['a', 'b', 'c'];
const R = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });
/** A table whose deck is exactly these cards, top first, and an empty discard pile. */
function table(deck: string[], rules: Partial<DeckRules> = {}, hands: Record<string, string[]> = {}, seats = SEATS) {
  const ctx = { types: TYPES, rules: R(rules) };
  let s = startRules(TYPES, seats, seats[0]!, 7);
  s = { ...s, deck: deck.map(c), hands: { ...s.hands, ...Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.map(c)])) } };
  // Forced draws are taken by tapping (2027-01-02); these tests take them all at once.
  const go = (st: RulesState, ...as: RulesAction[]) => as.reduce((x, a) => takeAll(rulesTable(x, a, ctx), ctx), st);
  return { s, go, ctx };
}
const labels = (s: RulesState, id: string) => s.hands[id]!.map((x) => x.label);
const draw = (by: string): RulesAction => ({ type: 'draw', by });
const card = (s: RulesState, id: string, label: string) => s.hands[id]!.find((x) => x.label === label)!.id;

describe('scoring (FR-22 AC-5)', () => {
  const hand = (...ids: string[]) => ids.map(c);
  it('Number cards only: Numbers × Times + Plus', () => {
    expect(handScore(IX, hand('n7', 'n3', 'x2', 'p4'), R()).score).toBe(24);
  });
  it('whole total: (Numbers + Plus) × Times; two ×N multiply', () => {
    expect(handScore(IX, hand('n7', 'n3', 'x2', 'p4'), R({ scope: 'total' })).score).toBe(28);
    expect(handScore(IX, hand('n5', 'x2', 'x3'), R()).score).toBe(30);
    expect(handScore(IX, hand('p4'), R()).score).toBe(4);
  });
  it('the bonus is added after both; actions score nothing', () => {
    expect(handScore(IX, hand('n2', 'x2', 'give'), R(), 15).score).toBe(19);
  });
});

describe('turns and bust (AC-3)', () => {
  it('one draw per turn passes the turn clockwise', () => {
    const { s, go } = table(['n1', 'n2', 'n3', 'n4']);
    const t = go(s, draw('a'));
    expect(t.active).toBe('b');
    expect(go(t, draw('a')).hands.a).toHaveLength(1); // not your turn: nothing happens
  });
  it('draw until you stay keeps the turn until you stay', () => {
    const { s, go } = table(['n1', 'n2', 'n3'], { turns: 'untilStay' });
    let t = go(s, draw('a'), draw('a'));
    expect(t.active).toBe('a');
    expect(labels(t, 'a')).toEqual(['1', '2']);
    t = go(t, { type: 'stay', by: 'a' });
    expect(t.status.a).toBe('stayed');
    expect(t.active).toBe('b');
  });
  it('a duplicate Number busts, by points or by label', () => {
    const p = table(['five'], {}, { a: ['n5'] });
    expect(p.go(p.s, draw('a')).bust.a).toEqual({ kind: 'duplicate', label: 'V' });
    const l = table(['five'], { bustDuplicate: 'label' }, { a: ['n5'] });
    expect(l.go(l.s, draw('a')).status.a).toBe('in');
  });
  it('round total over N busts, on the projected score', () => {
    const { s, go } = table(['x2'], { bustDuplicate: null, bustOver: 20 }, { a: ['n12'] });
    const t = go(s, draw('a'));
    expect(t.bust.a).toEqual({ kind: 'over', n: 20 });
  });
  it('drawing the chosen card type busts, even an action', () => {
    const { s, go } = table(['bomb'], { bustDuplicate: null, bustType: 'bomb' });
    expect(go(s, draw('a')).bust.a).toEqual({ kind: 'card', label: 'BOMB' });
  });
  it('bust score: 0 by default, or keep P% rounded down', () => {
    const zero = table(['n7'], {}, { a: ['n7', 'n9'] });
    let t = zero.go(zero.s, draw('a'), { type: 'stay', by: 'b' }, { type: 'stay', by: 'c' }, { type: 'endRound' });
    expect(t.rounds[0]!.players.a!.score).toBe(0);
    const half = table(['n7'], { bustKeepPct: 50 }, { a: ['n7', 'n9'] });
    t = half.go(half.s, draw('a'), { type: 'stay', by: 'b' }, { type: 'stay', by: 'c' }, { type: 'endRound' });
    expect(t.rounds[0]!.players.a!.score).toBe(11); // floor(23 × 50%)
  });
});

describe('round end and game end (AC-3)', () => {
  it('everyone out ends the round; End round banks it; Next round starts after the last player out and clears hands', () => {
    const { s, go } = table(['n3', 'n4', 'n5'], {});
    let t = go(s, draw('a'), draw('b'), draw('c'), { type: 'stay', by: 'a' }, { type: 'stay', by: 'b' });
    expect(t.roundEnd).toBeNull();
    t = go(t, { type: 'stay', by: 'c' });
    expect(t.roundEnd).toBe('allOut');
    expect(go(t, draw('a'))).toBe(t);
    t = go(t, { type: 'endRound' });
    expect(t.banked).toEqual({ a: 3, b: 4, c: 5 });
    expect(t.rounds[0]!.players.c).toMatchObject({ score: 5, status: 'stayed' });
    t = go(t, { type: 'nextRound' });
    expect(t).toMatchObject({ round: 2, starter: 'a', active: 'a', roundEnd: null }); // c stayed last
    expect(t.hands.a).toEqual([]);
    expect(t.discard).toHaveLength(3);
  });
  it('someone with N Number cards ends the round', () => {
    const { s, go } = table(['n3'], { endNumbers: 3 }, { a: ['n1', 'n2'] });
    expect(go(s, draw('a')).roundEnd).toBe('numbers');
  });
  it('the deck running out ends the round instead of reshuffling', () => {
    const { s, go } = table(['n3'], { endDeckOut: true });
    const t = go({ ...s, discard: [c('n9')] }, draw('a'));
    expect(t.roundEnd).toBe('deckOut');
    expect(t.discard).toHaveLength(1);
  });
  it('without it, an empty deck reshuffles the discard pile', () => {
    const { s, go } = table([], {});
    const t = go({ ...s, discard: [c('n9')] }, draw('a'));
    expect(labels(t, 'a')).toEqual(['9']);
    expect(t.notes).toContain(NOTE.reshuffled);
  });
  it('the unique numbers bonus adds X and ends the round at once', () => {
    const { s, go } = table(['n3', 'n8'], { bonus: { n: 3, x: 15 } }, { a: ['n1', 'n2'] });
    let t = go(s, draw('a'));
    expect(t.roundEnd).toBe('bonus');
    t = go(t, { type: 'endRound' });
    expect(t.rounds[0]!.players.a).toMatchObject({ score: 21, bonus: 15 });
  });
  it('target score, a fixed number of rounds, lowest wins, and a tie plays on', () => {
    expect(gameEnd(R(), { a: 200, b: 150 }, 3)).toEqual({ over: true, leaders: ['a'] });
    expect(gameEnd(R(), { a: 199, b: 150 }, 3).over).toBe(false);
    expect(gameEnd(R(), { a: 210, b: 210 }, 3)).toEqual({ over: false, leaders: ['a', 'b'] });
    expect(gameEnd(R({ end: { kind: 'rounds', n: 3 } }), { a: 10, b: 20 }, 3)).toEqual({ over: true, leaders: ['b'] });
    expect(gameEnd(R({ end: { kind: 'rounds', n: 3 } }), { a: 10, b: 20 }, 2).over).toBe(false);
    expect(gameEnd(R({ end: { kind: 'rounds', n: 3 }, winner: 'low' }), { a: 10, b: 20 }, 3)).toEqual({ over: true, leaders: ['a'] });
    expect(placements(R(), { a: 5, b: 9, c: 5 })).toEqual({ a: 2, b: 1, c: 2 });
    expect(placements(R({ winner: 'low' }), { a: 5, b: 9, c: 5 })).toEqual({ a: 1, b: 3, c: 1 });
  });
  it('End round marks the game over at the target; Next round is then refused', () => {
    const { s, go } = table(['n12'], { end: { kind: 'target', n: 10 } });
    let t = go(s, draw('a'), { type: 'stay', by: 'b' }, { type: 'stay', by: 'c' }, { type: 'stay', by: 'a' }, { type: 'endRound' });
    expect(t.gameOver).toBe(true);
    expect(go(t, { type: 'nextRound' })).toBe(t);
    t = go(t, { type: 'undo' });
    expect(t.scored).toBe(false);
  });
});

describe('interaction rules (AC-6)', () => {
  it('1: an action drawn during a forced draw resolves, then the forced draws continue', () => {
    // a draws Draw 2 → b, who draws Skip (choose) and then 4.
    const { s, go } = table(['draw2', 'skip', 'n4'], {});
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(t.pending).toMatchObject({ kind: 'target', by: 'b', effect: 'skip' });
    t = go(t, { type: 'choose', by: 'b', player: 'c' });
    expect(labels(t, 'b')).toEqual(['4']);
    expect(t.skipNext.c).toBe(true);
    expect(t.active).toBe('b'); // the turn passed from a
  });
  it(`1: a chain is capped at ${CHAIN_CAP} actions; more are discarded with a note`, () => {
    const { s, go } = table([...Array(12).fill('again'), 'n1'], {});
    const t = go(s, draw('a'));
    expect(t.notes).toContain(NOTE.chainLimit);
    expect(t.discard.filter((x) => x.label === 'AGAI')).toHaveLength(11);
    expect(t.hands.a).toEqual([]); // the 11th was discarded and the chain had nothing left to draw it with
  });
  it('2: a bust during forced draws stops the rest of them', () => {
    const { s, go } = table(['draw3self', 'n2', 'n2', 'n7'], {});
    const t = go(s, draw('a'));
    expect(t.status.a).toBe('bust');
    expect(labels(t, 'a')).toEqual(['2', '2']);
    expect(t.deck.map((x) => x.label)).toEqual(['7']);
  });
  it('3: each Shield cancels one bust; the card and the Shield go to the discard pile; a forced draw continues', () => {
    const { s, ctx } = table(['draw3self', 'n2', 'n2', 'n7'], {}, { a: ['shield', 'shield'] });
    // Taken one tap at a time (2027-01-02): the second tap busts, and the Shield saves it.
    const two = [draw('a'), { type: 'tapDraw', by: 'a' }, { type: 'tapDraw', by: 'a' }].reduce((x: RulesState, y) => rulesTable(x, y as RulesAction, ctx), s);
    expect(two.notes).toContain(NOTE.shield);
    const t = takeAll(two, ctx);
    expect(t.status.a).toBe('in');
    expect(shields(t, IX, 'a')).toBe(1);
    expect(labels(t, 'a')).toEqual(['SHIE', '2', '7']);
    expect(t.discard.map((x) => x.label)).toEqual(['2', 'SHIE', 'DRAW']); // Draw N's card goes once its draws are done
  });
  it("3: a Shield is always kept and can't be used by hand", () => {
    const { s, go } = table(['shield'], {});
    const t = go(s, draw('a'));
    expect(labels(t, 'a')).toEqual(['SHIE']);
    const u = { ...t, active: 'a' };
    expect(go(u, { type: 'use', by: 'a', card: card(u, 'a', 'SHIE') })).toBe(u);
  });
  it('4: "another player" with no one else in falls back to the drawer; so does "next"', () => {
    const lone = table(['out'], {}, {}, ['a', 'b']);
    let t = lone.go({ ...lone.s, status: { a: 'in', b: 'stayed' } }, draw('a'));
    expect(t.status.a).toBe('putOut'); // the fallback target was a
    const nx = table(['drawnext', 'n3'], {}, {}, ['a', 'b']);
    t = nx.go({ ...nx.s, status: { a: 'in', b: 'bust' } }, draw('a'));
    expect(labels(t, 'a')).toEqual(['3']);
  });
  it('4: when the drawer isn\'t eligible either, no one is: the card is discarded with "No one to target"', () => {
    const { s } = table([], {}, {}, ['a', 'b']);
    const allOut = { ...s, status: { a: 'stayed', b: 'bust' } } as RulesState;
    for (const target of ['any', 'other', 'self', 'next'] as Target[]) expect(targetsFor(allOut, 'a', { effect: 'skip', when: 'now', target })).toBeNull();
    expect(targetsFor({ ...s, status: { a: 'stayed', b: 'in' } } as RulesState, 'a', { effect: 'skip', when: 'now', target: 'self' })).toBeNull();
    expect(targetsFor({ ...s, status: { a: 'stayed', b: 'in' } } as RulesState, 'a', { effect: 'skip', when: 'now', target: 'other' })).toEqual({ choose: ['b'] });
    // At the table: a kept action used once everyone else is out targets "another player": the drawer.
    const k2 = table([], {}, { a: ['keepskip'] }, ['a', 'b']);
    const u = k2.go({ ...k2.s, status: { a: 'in', b: 'stayed' } }, { type: 'use', by: 'a', card: card(k2.s, 'a', 'KEEP') });
    expect(u.skipNext.a).toBe(true);
  });
  it('5: Skip next turn is used up when that turn would start, and expires at the end of the round', () => {
    const { s, go } = table(['skip', 'n2', 'n3', 'n4'], {});
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(t.active).toBe('c'); // b skipped
    expect(t.skipNext.b).toBe(false);
    t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'c' });
    expect(t.skipNext.c).toBe(true);
    t = go({ ...t, status: { a: 'stayed', b: 'stayed', c: 'stayed' }, roundEnd: 'allOut' }, { type: 'endRound' }, { type: 'nextRound' });
    expect(t.skipNext.c).toBe(false);
  });
  it('6: a given card counts toward a bust at once for the receiver; their Shield applies', () => {
    const { s, go } = table(['giveany'], {}, { b: ['n7'] });
    // The given card is the Give card itself: an action, no bust. Swap brings a Number instead:
    expect(go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' }).hands.b).toHaveLength(2);
    const sw = table(['swap'], {}, { a: ['n7', 'n1'], b: ['n7', 'n9'] });
    // Swap between any two players (2026-12-31): b's 9 for a's 7.
    let t = sw.go(sw.s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(t.pending).toMatchObject({ kind: 'take', from: 'b' });
    t = sw.go(t, { type: 'choose', by: 'a', card: card(t, 'b', '9') }, { type: 'choose', by: 'a', player: 'a' });
    t = sw.go(t, { type: 'choose', by: 'a', card: card(t, 'a', '7') });
    expect(t.status.b).toBe('bust'); // b now holds two 7s
    expect(labels(t, 'a')).toEqual(['1', '9']);
    const sh = table(['swap'], {}, { a: ['n7', 'n1'], b: ['n7', 'shield'] });
    t = sh.go(sh.s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    t = sh.go(t, { type: 'choose', by: 'a', card: card(t, 'b', 'SHIE') }, { type: 'choose', by: 'a', player: 'a' });
    t = sh.go(t, { type: 'choose', by: 'a', card: card(t, 'a', '7') });
    expect(t.status.b).toBe('bust'); // the Shield was taken, so nothing saved b
    const sh2 = table(['swap'], {}, { a: ['n7', 'n1'], b: ['n7', 'shield', 'n3'] });
    t = sh2.go(sh2.s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    t = sh2.go(t, { type: 'choose', by: 'a', card: card(t, 'b', '3') }, { type: 'choose', by: 'a', player: 'a' });
    t = sh2.go(t, { type: 'choose', by: 'a', card: card(t, 'a', '7') });
    expect(t.status.b).toBe('in'); // b's Shield cancelled it
    expect(t.notes).toContain(NOTE.shield);
  });
  it('8: reaching the unique numbers bonus mid-chain ends the round and drops the rest of the chain', () => {
    const { s, go } = table(['draw3self', 'n3', 'n9', 'n4'], { bonus: { n: 3, x: 10 } }, { a: ['n1'] });
    const t = go(s, draw('a'));
    expect(t.roundEnd).toBe('bonus');
    expect(t.deck.map((x) => x.label)).toEqual(['4']);
    expect(t.queue).toEqual([]);
  });
  it('9: only Number cards count toward duplicates, unique numbers and N Number cards', () => {
    const { s, go } = table(['mod5'], { endNumbers: 2 }, { a: ['n5'] });
    const t = go(s, draw('a'));
    expect(t.status.a).toBe('in');
    expect(t.roundEnd).toBeNull();
  });
  it('10: put out keeps the round score; bust scores by the bust rule', () => {
    const { s, go } = table(['out', 'n9'], {}, { b: ['n8'] });
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    expect(t.status.b).toBe('putOut');
    t = go({ ...t, status: { a: 'stayed', b: 'putOut', c: 'stayed' }, roundEnd: 'allOut' }, { type: 'endRound' });
    expect(t.rounds[0]!.players.b!.score).toBe(8);
  });
  it("11: kept actions can be used only on the holder's turn", () => {
    const { s, go } = table(['n2'], {}, { b: ['keepskip'] });
    expect(go(s, { type: 'use', by: 'b', card: card(s, 'b', 'KEEP') })).toBe(s);
    const t = go({ ...s, active: 'b' }, { type: 'use', by: 'b', card: card(s, 'b', 'KEEP') }, { type: 'choose', by: 'b', player: 'c' });
    expect(t.skipNext.c).toBe(true);
    expect(t.hands.b).toEqual([]);
    expect(t.active).toBe('b'); // using a card doesn't end the turn
  });
  it('12: Undo reverses a whole chain as one step, with the targets picked during it', () => {
    const { s, go } = table(['draw2', 'skip', 'n4'], {});
    const t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' }, { type: 'choose', by: 'b', player: 'c' });
    const u = go(t, { type: 'undo' });
    expect({ ...u, last: null }).toEqual({ ...s, last: null });
    expect(go(u, { type: 'undo' })).toBe(u); // one step deep
    // Undo while waiting on a choice also goes back to before the draw.
    const w = go(s, draw('a'));
    expect(w.pending).not.toBeNull();
    expect(go(w, { type: 'undo' }).deck).toEqual(s.deck);
  });
  it("13: an empty deck mid-chain reshuffles the discard pile; if that's empty too, the chain stops", () => {
    const { s, go } = table(['n1'], { allowManual: true });
    const t = go({ ...s, discard: [c('n9')] }, { type: 'deal', by: 'a', n: 3, to: 'b' });
    expect(labels(t, 'b')).toEqual(['1', '9']);
    expect(t.notes).toContain(NOTE.reshuffled);
    expect(t.queue).toEqual([]);
    expect(t.pending).toBeNull();
  });
});

describe('effects × targets (AC-7)', () => {
  it('Give this card: into the target\'s hand; an older "any" target is now Another player', () => {
    const { s, go } = table(['giveany'], {});
    const t = go(s, draw('a'));
    expect(t.pending).toMatchObject({ allowed: ['b', 'c'] });
    expect(go(t, { type: 'choose', by: 'a', player: 'a' })).toBe(t);
    expect(labels(go(t, { type: 'choose', by: 'a', player: 'b' }), 'b')).toEqual(['GIVE']);
    expect(go(t, { type: 'choose', by: 'a', player: 'z' })).toBe(t);
    expect(go(t, { type: 'choose', by: 'b', player: 'c' })).toBe(t); // only the drawer chooses
  });
  it('another player excludes the drawer and anyone out', () => {
    const { s, go } = table(['give'], {});
    const t = go({ ...s, status: { a: 'in', b: 'bust', c: 'in' } }, draw('a'));
    // The only valid player: picked automatically (2027-01-02).
    expect(autos(t)).toEqual(['player:c']);
  });
  it('Skip on the next player', () => {
    const { s, go } = table(['skipnext', 'n1'], {});
    const t = go(s, draw('a'));
    expect(t.skipNext.b).toBe(false); // used at once: b's turn would start now
    expect(t.active).toBe('c');
  });
  it('Draw N on yourself and on the next player', () => {
    const self = table(['draw3self', 'n1', 'n2', 'n3', 'n4'], {});
    expect(labels(self.go(self.s, draw('a')), 'a')).toEqual(['1', '2', '3']);
    const nx = table(['drawnext', 'n6'], {});
    expect(labels(nx.go(nx.s, draw('a')), 'b')).toEqual(['6']);
  });
  it('Put out yourself', () => {
    const { s, go } = table(['outself'], {});
    const t = go(s, draw('a'));
    expect(t.status.a).toBe('putOut');
    expect(t.active).toBe('b');
  });
  it('Draw again: one more card now; with one draw a turn, the turn passes after it', () => {
    const { s, go } = table(['again', 'n5', 'n6'], {});
    const t = go(s, draw('a'));
    expect(labels(t, 'a')).toEqual(['5']);
    expect(t.active).toBe('b');
  });
  it('Swap: one-way when only one player has cards', () => {
    const { s, go } = table(['swap'], {}, { b: ['n4'] });
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'b' });
    t = go(t, { type: 'choose', by: 'a', card: card(t, 'b', '4') }, { type: 'choose', by: 'a', player: 'a' });
    expect(t.pending).toBeNull();
    expect(labels(t, 'a')).toEqual(['4']);
    expect(t.hands.b).toEqual([]);
  });
  it('Swap with every hand empty: no one to target', () => {
    const { s, go } = table(['swap', 'n1'], {});
    const t = go(s, draw('a'));
    expect(t.notes).toContain(NOTE.noTarget);
    expect(t.active).toBe('b');
  });
  it('Discard a card from a player (any, yourself included)', () => {
    const { s, go } = table(['disc'], {}, { c: ['n8', 'n2'] });
    let t = go(s, draw('a'), { type: 'choose', by: 'a', player: 'c' });
    t = go(t, { type: 'choose', by: 'a', card: card(t, 'c', '8') });
    expect(labels(t, 'c')).toEqual(['2']);
    expect(t.discard.map((x) => x.label)).toEqual(['8', 'DISC']);
  });
  it('the projected score includes the bonus once reached', () => {
    const { s, go } = table(['n3'], { bonus: { n: 2, x: 5 } }, { a: ['n1'] });
    const t = go(s, draw('a'));
    expect(projected(t, IX, R({ bonus: { n: 2, x: 5 } }), 'a')).toBe(9);
  });
});

describe('Allow manual actions (revision 2026-12-31)', () => {
  const tools = (s: RulesState): RulesAction[] => [
    { type: 'discard', by: 'a', card: s.hands.a![0]!.id },
    { type: 'give', by: 'a', card: s.hands.a![0]!.id, to: 'b' },
    { type: 'deal', by: 'a', n: 1, to: 'b' },
    { type: 'putOut', by: 'a', to: 'b' },
    { type: 'skip', by: 'a' },
  ];
  it('off: discard, give, deal, put out and skip are refused; draw, stay, use, choose and undo still work', () => {
    const { s, go } = table(['n3', 'give', 'n4'], { allowManual: false }, { a: ['n7', 'keepskip'] });
    for (const a of tools(s)) expect(go(s, a)).toBe(s);
    let t = go(s, { type: 'use', by: 'a', card: card(s, 'a', 'KEEP') }, { type: 'choose', by: 'a', player: 'b' });
    expect(t.skipNext.b).toBe(true);
    t = go(t, draw('a'));
    expect(t.active).toBe('c'); // b skipped
    t = go(t, { type: 'undo' });
    expect(t.active).toBe('a');
    t = go(t, { type: 'stay', by: 'a' });
    expect(t.status.a).toBe('stayed');
  });
  it('on: discard drops your projected score; each is logged as manual in the round', () => {
    const { s, go } = table(['n3'], { allowManual: true }, { a: ['n7', 'n2'] });
    let t = go(s, { type: 'discard', by: 'a', card: card(s, 'a', '7') });
    expect(projected(t, IX, R(), 'a')).toBe(2);
    expect(t.manual.a).toEqual([{ kind: 'discard', label: '7' }]);
    t = go({ ...t, status: { a: 'stayed', b: 'stayed', c: 'stayed' }, roundEnd: 'allOut' }, { type: 'endRound' });
    expect(t.rounds[0]!.players.a!.manual).toEqual([{ kind: 'discard', label: '7' }]);
    expect(t.rounds[0]!.players.b!.manual).toEqual([]);
  });
  it('on: a give that makes a duplicate busts the receiver; their Shield saves them', () => {
    const { s, go } = table([], { allowManual: true }, { a: ['n7'], b: ['n7'] });
    let t = go(s, { type: 'give', by: 'a', card: card(s, 'a', '7'), to: 'b' });
    expect(t.status.b).toBe('bust');
    expect(t.manual.a).toEqual([{ kind: 'give', to: 'b', label: '7' }]);
    expect(t.active).toBe('a');
    const sh = table([], { allowManual: true }, { a: ['n7'], b: ['n7', 'shield'] });
    t = sh.go(sh.s, { type: 'give', by: 'a', card: card(sh.s, 'a', '7'), to: 'b' });
    expect(t.status.b).toBe('in');
    expect(go(t, { type: 'undo' }).hands.a).toHaveLength(1);
  });
  it('on: Deal to… resolves each card as if drawn: an action resolves, a Keep card goes to the hand, a bust stops the deal', () => {
    const { s, go } = table(['skip', 'keepskip', 'n4', 'n4', 'n9'], { allowManual: true });
    let t = go(s, { type: 'deal', by: 'a', n: 5, to: 'b' });
    expect(t.pending).toMatchObject({ kind: 'target', by: 'b', effect: 'skip' });
    t = go(t, { type: 'choose', by: 'b', player: 'c' });
    expect(t.skipNext.c).toBe(true);
    expect(labels(t, 'b')).toEqual(['KEEP', '4', '4']);
    expect(t.status.b).toBe('bust');
    expect(t.deck.map((x) => x.label)).toEqual(['9']); // the rest of the deal stopped
    expect(t.active).toBe('a'); // the dealer keeps the turn
    expect(t.manual.a).toEqual([{ kind: 'deal', to: 'b', n: 5 }]);
    const u = go(t, { type: 'undo' });
    expect({ ...u, last: null }).toEqual({ ...s, last: null });
  });
  it('on: a dealt chain is capped and a dealt Shield cancels a bust in the same deal', () => {
    const cap = table([...Array(11).fill('drawnext')], { allowManual: true });
    expect(cap.go(cap.s, { type: 'deal', by: 'a', n: 1, to: 'b' }).notes).toContain(NOTE.chainLimit);
    const sh = table(['shield', 'n4', 'n4', 'n6'], { allowManual: true });
    const t = sh.go(sh.s, { type: 'deal', by: 'a', n: 4, to: 'b' });
    expect(t.status.b).toBe('in');
    expect(labels(t, 'b')).toEqual(['4', '6']);
  });
  it('on: put out keeps the round score; put out the active player passes the turn; skip passes to the next player in', () => {
    const { s, go } = table([], { allowManual: true }, { b: ['n8'] });
    let t = go(s, { type: 'putOut', by: 'a', to: 'b' });
    expect(t.status.b).toBe('putOut');
    expect(t.active).toBe('a');
    t = go(t, { type: 'skip', by: 'a' });
    expect(t.active).toBe('c');
    expect(t.manual.a).toEqual([{ kind: 'putOut', to: 'b' }, { kind: 'skip' }]);
    const self = table([], { allowManual: true });
    expect(self.go(self.s, { type: 'putOut', by: 'a', to: 'a' }).active).toBe('b');
  });
});

describe('hand order with the engine (FR-21 AC-20)', () => {
  it('Low to high shows Numbers, then Modifiers, then Actions, from an engine hand', () => {
    const { s, go } = table(['x2', 'keepskip', 'n9', 'p4', 'n1'], { turns: 'untilStay', bustDuplicate: null, bustOver: 999 });
    const t = go(s, draw('a'), draw('a'), draw('a'), draw('a'), draw('a'));
    expect(sortHand(t.hands.a!, TYPES, 'low').map((x) => x.label)).toEqual(['1', '9', '×2', '+4', 'KEEP']);
  });
});
