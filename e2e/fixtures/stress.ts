import { tableLayout, type LayoutId } from '../../src/domain/decks/seating';
import { startTable } from '../../src/domain/decks/table';
import { startRules } from '../../src/domain/decks/rules/engine';
import { DEFAULT_RULES, typeProblem, type ActionSpec, type DeckRules, type Step } from '../../src/domain/decks/rules/model';
import type { TablePlayer, TableSession } from '../../src/domain/decks/tableSession';
import type { CardType, Deck } from '../../src/domain/decks/types';
import { deck } from './decks';

/**
 * The flicker hunt (2027-01-02): a seeded random rules deck with heavy action use, and a table of
 * players with long names. Synthetic and generic: based on no existing game.
 */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  return { next, int, pick, chance: (p: number) => next() < p };
}
export type Rng = ReturnType<typeof rng>;

/** A stable seed from text (project, players, layout, game number). */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const LONG_NAMES: TablePlayer[] = [
  { id: 's-a', name: 'Alexandria', emoji: '🦊', color: 'blue' },
  { id: 's-b', name: 'Bartholomew', emoji: '🐢', color: 'red' },
  { id: 's-c', name: 'Christopherson', emoji: '🦉', color: 'green' },
  { id: 's-d', name: 'Maximiliana', emoji: '🐙', color: 'gold' },
];

const TARGETS = ['any', 'other', 'self', 'next'] as const;
const COLORS = ['purple', 'pink', 'red', 'orange', 'lime', 'sky', 'teal'] as const;

export function stressDeck(r: Rng): Deck {
  const types: CardType[] = [];
  for (let v = 0; v <= 9; v++) types.push({ id: `n${v}`, label: String(v), color: v % 2 ? 'blue' : 'teal', count: r.int(1, 3), kind: 'number', points: v });
  types.push({ id: 'p2', label: '+2', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 2 } });
  types.push({ id: 'x2', label: '×2', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } });
  types.push({
    id: 'm3',
    label: '−3',
    color: 'red',
    count: 1,
    kind: 'modifier',
    mod: { op: 'plus', n: -3, ...(r.chance(0.6) ? { goesTo: r.pick(['any', 'other', 'next'] as const) } : {}) },
  });
  const act = (id: string, label: string, a: ActionSpec, count = r.int(2, 3)) => types.push({ id, label, color: r.pick(COLORS), count, kind: 'action', action: a });
  act('dn', `D${r.int(1, 3)}`, { effect: 'drawN', n: r.int(1, 3), when: r.chance(0.2) ? 'keep' : 'now', target: r.pick(TARGETS) });
  types.at(-1)!.label = `D${types.at(-1)!.action!.n}`;
  act('da', 'Again', { effect: 'drawAgain', when: 'now', target: 'self' });
  act('sk', 'Skip', { effect: 'skip', when: 'now', target: r.pick(TARGETS) });
  act('po', 'Out', { effect: 'putOut', when: r.chance(0.5) ? 'keep' : 'now', target: r.pick(['any', 'other', 'next'] as const) }, r.int(1, 2));
  act('sh', 'Shld', { effect: 'shield', when: 'keep', target: 'self' });
  act('sw', 'Swap', { effect: 'swap', when: 'now', target: 'other' }, r.int(1, 2));
  act('st', 'Grab', { effect: 'steal', when: 'now', target: 'other' }, r.int(1, 2));
  act('di', 'Toss', { effect: 'discard', when: 'now', target: r.pick(['any', 'other'] as const) }, r.int(1, 2));
  act('gv', 'Gift', { effect: 'give', when: 'now', target: 'other' }, r.int(1, 2));
  act('bp', '+5', { effect: 'bonus', n: r.pick([5, -4]), when: 'now', target: r.pick(TARGETS) }, 1);
  types.at(-1)!.label = types.at(-1)!.action!.n! > 0 ? '+5 pts' : '−4 pts';
  const then: Step[] = [{ effect: r.pick(['skip', 'putOut', 'bonus'] as const), target: 'same1', ...(r.chance(0.5) ? {} : {}) }];
  if (then[0]!.effect === 'bonus') then[0]!.n = 3;
  act('cb', 'Combo', { effect: 'drawN', n: r.int(1, 2), when: 'now', target: r.pick(['any', 'other', 'next'] as const), then }, r.int(1, 2));
  const bonus = r.chance(0.6) ? { n: r.int(5, 7), x: 15 } : null;
  if (bonus) act('ao', 'AoN', { effect: 'allOrNothing', when: 'now', target: 'self' }, 1);
  const rules: DeckRules = {
    ...DEFAULT_RULES,
    useRules: true,
    turns: r.chance(0.5) ? 'one' : 'untilStay',
    bustDuplicate: 'points',
    bustOver: r.chance(0.2) ? 30 : null,
    bonus,
    bonusTo: r.chance(0.5) ? 'self' : 'choice',
    outTargets: r.chance(0.5) ? 'off' : 'all',
    negOnBust: r.chance(0.5),
    stealShields: r.chance(0.7),
    end: { kind: 'rounds', n: r.int(1, 2) },
    winner: 'high',
    regret: true,
  };
  const bad = types.map((t) => [t.id, typeProblem(t)] as const).filter(([, p]) => p);
  if (bad.length) throw new Error(`stress deck: ${JSON.stringify(bad)}`);
  return { ...deck('00000000-0000-4000-9000-000000000377', 'Stress deck', types), rules };
}

export function stressSession(d: Deck, n: number, layout: LayoutId, seed: number): TableSession {
  const players = LONG_NAMES.slice(0, n);
  const ids = players.map((p) => p.id);
  const l = tableLayout(n, false, layout);
  const rotations = Object.fromEntries(l.slots.map((s) => [ids[s.seat]!, s.facing]));
  return {
    v: 1,
    deckId: d.id,
    players,
    rotations,
    layout,
    phase: 'play',
    state: startTable(d.cards, ids, ids[0]!, seed),
    rules: startRules(d.cards, ids, ids[0]!, seed),
  };
}
