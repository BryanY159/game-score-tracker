import { tableLayout, type LayoutId } from '../../src/domain/decks/seating';
import { startTable } from '../../src/domain/decks/table';
import { rulesTable, startRules, type RulesAction, type RulesState } from '../../src/domain/decks/rules/engine';
import { DEFAULT_RULES, type DeckRules } from '../../src/domain/decks/rules/model';
import type { TableSession } from '../../src/domain/decks/tableSession';
import type { Card, CardType, Deck } from '../../src/domain/decks/types';
import { deck } from './decks';
import { SEATED } from './table';
import { takeAll } from '../../src/domain/decks/rules/testing';

/** A synthetic rules deck (CLAUDE.md): generic numbers, two modifiers and one card per action. Based on no existing game. */
const n = (v: number): CardType => ({ id: `n${v}`, label: String(v), color: v % 2 ? 'blue' : 'teal', count: 3, kind: 'number', points: v });
export const RULES_TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map(n),
  { id: 'p3', label: '+3', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: 3 } },
  { id: 'x2', label: '×2', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } },
  { id: 'sh', label: 'Shld', color: 'sky', count: 2, kind: 'action', action: { effect: 'shield', when: 'keep', target: 'self' } },
  { id: 'sk', label: 'Skip', color: 'purple', count: 2, kind: 'action', action: { effect: 'skip', when: 'now', target: 'other' } },
  { id: 'd2', label: 'D2', color: 'pink', count: 2, kind: 'action', action: { effect: 'drawN', n: 2, when: 'now', target: 'other' } },
  { id: 'kk', label: 'Kick', color: 'red', count: 1, kind: 'action', action: { effect: 'putOut', when: 'keep', target: 'other' } },
  { id: 'sw', label: 'Swap', color: 'lime', count: 1, kind: 'action', action: { effect: 'swap', when: 'now', target: 'other' } },
];
export const rulesOn = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', end: { kind: 'target', n: 100 }, ...r });
export function rulesDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000020'): Deck {
  return { ...deck(id, 'Rules test', RULES_TYPES), rules: rulesOn(r) };
}

/** The deck in this order (type ids, top first), then the rest of the deck's cards. */
function stacked(order: string[], types: CardType[] = RULES_TYPES): Card[] {
  const left = new Map(types.map((t) => [t.id, t.count]));
  const used = new Map<string, number>();
  const card = (tid: string): Card => {
    const t = types.find((x) => x.id === tid)!;
    const k = used.get(tid) ?? 0;
    used.set(tid, k + 1);
    left.set(tid, left.get(tid)! - 1);
    return { id: `${tid}#${k}`, label: t.label, color: t.color };
  };
  const top = order.map(card);
  const rest = types.flatMap((t) => Array.from({ length: Math.max(0, left.get(t.id)!) }, () => card(t.id)));
  return [...top, ...rest];
}

/** A rules table session (FR-22 AC-8), built with the real engine from a stacked deck. */
export function rulesSession(
  count: number,
  d: Deck,
  opts: {
    landscape?: boolean;
    order?: string[];
    actions?: (ids: string[], s: RulesState) => RulesAction[];
    layout?: LayoutId;
    phase?: 'seats' | 'play';
    /** Leave tap-to-take draws waiting (2027-01-02); by default the setup takes them all. */
    waitTaps?: boolean;
  } = {},
): TableSession {
  const players = SEATED.slice(0, count);
  const ids = players.map((p) => p.id);
  const layout = tableLayout(count, opts.landscape ?? false, opts.layout);
  const rotations = Object.fromEntries(layout.slots.map((s) => [ids[s.seat]!, s.facing]));
  const ctx = { types: d.cards, rules: d.rules! };
  let s: RulesState = { ...startRules(d.cards, ids, ids[0]!, 42), deck: stacked(opts.order ?? [], d.cards) };
  for (const a of opts.actions?.(ids, s) ?? []) {
    s = rulesTable(s, a, ctx);
    if (!opts.waitTaps) s = takeAll(s, ctx);
  }
  return {
    v: 1,
    deckId: d.id,
    players,
    rotations,
    ...(opts.layout ? { layout: opts.layout } : {}),
    phase: opts.phase ?? 'play',
    state: startTable(d.cards, ids, ids[0]!, 42),
    rules: s,
  };
}

/**
 * Synthetic effect cards (2026-12-31): Steal, All or nothing, Discard all with a Number value, and a
 * Skip that also counts as a number. Generic, based on no existing game.
 */
export const EFFECT_TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map(n),
  { id: 'sh', label: 'Shld', color: 'sky', count: 1, kind: 'action', action: { effect: 'shield', when: 'keep', target: 'self' } },
  { id: 'st', label: 'Grab', color: 'purple', count: 1, kind: 'action', action: { effect: 'steal', when: 'now', target: 'other' } },
  { id: 'an', label: 'AoN', color: 'red', count: 1, kind: 'action', action: { effect: 'allOrNothing', when: 'now', target: 'self' } },
  { id: 'da', label: 'Wipe', color: 'pink', count: 1, kind: 'action', action: { effect: 'discardAll', when: 'now', target: 'any', discardWhat: 'all', asNumber: 6 } },
  { id: 's5', label: 'Hop', color: 'lime', count: 1, kind: 'action', action: { effect: 'skip', when: 'now', target: 'other', asNumber: 5 } },
];
export function effectsDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000021'): Deck {
  return { ...deck(id, 'Effects test', EFFECT_TYPES), rules: rulesOn({ bonus: { n: 3, x: 15 }, ...r }) };
}

/**
 * The Resolving slot (2026-12-31): the rules deck plus a Draw again and a Skip on the next player,
 * both resolved without a choice. Generic, based on no existing game.
 */
export const RESOLVE_TYPES: CardType[] = [
  ...RULES_TYPES,
  { id: 'ag', label: 'Agn', color: 'teal', count: 1, kind: 'action', action: { effect: 'drawAgain', when: 'now', target: 'self' } },
  { id: 'nx', label: 'Nxt', color: 'gold', count: 1, kind: 'action', action: { effect: 'skip', when: 'now', target: 'next' } },
];
export function resolveDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000022'): Deck {
  return { ...deck(id, 'Resolve test', RESOLVE_TYPES), rules: rulesOn(r) };
}

/**
 * Modifiers that go to other players and cards that target out players (2026-12-31): the rules deck
 * plus a −5 that goes to another player and a Swap that can target out players (Per card).
 */
export const OUT_TYPES: CardType[] = [
  ...RULES_TYPES,
  { id: 'm5', label: '−5', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -5, goesTo: 'other' } },
  { id: 'so', label: 'SwO', color: 'lime', count: 1, kind: 'action', action: { effect: 'swap', when: 'now', target: 'other', targetOut: true } },
  { id: 'd3', label: 'D3', color: 'pink', count: 1, kind: 'action', action: { effect: 'drawN', n: 3, when: 'now', target: 'other' } },
];
export function outDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000023'): Deck {
  return { ...deck(id, 'Out test', OUT_TYPES), rules: rulesOn(r) };
}

/**
 * Combo cards, Bonus points and a ×0.5 (2026-12-31, M30). Generic synthetic cards, based on no
 * existing game.
 */
export const COMBO_TYPES: CardType[] = [
  ...RULES_TYPES,
  {
    id: 'cb',
    label: 'D2O',
    color: 'pink',
    count: 1,
    kind: 'action',
    action: { effect: 'drawN', n: 2, when: 'now', target: 'other', then: [{ effect: 'putOut', target: 'same1' }] },
  },
  {
    id: 'bo',
    label: 'B10',
    color: 'gold',
    count: 1,
    kind: 'action',
    action: { effect: 'bonus', n: 10, when: 'now', target: 'self', then: [{ effect: 'putOut', target: 'same1' }] },
  },
  {
    id: 'c3',
    label: 'Trio',
    color: 'purple',
    count: 1,
    kind: 'action',
    action: {
      effect: 'bonus',
      n: 5,
      when: 'now',
      target: 'self',
      then: [
        { effect: 'putOut', target: 'other' },
        { effect: 'bonus', n: -3, target: 'same2' },
      ],
    },
  },
  { id: 'hf', label: '×½', color: 'orange', count: 1, kind: 'modifier', mod: { op: 'times', n: 0.5 } },
];
export function comboDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000024'): Deck {
  return { ...deck(id, 'Combo test', COMBO_TYPES), rules: rulesOn(r) };
}

/** M31 (2026-12-31): Steal, a −5 modifier, the bonus choice and negatives on a bust. Generic synthetic cards. */
export const M31_TYPES: CardType[] = [
  ...RULES_TYPES,
  { id: 'gr', label: 'Grab', color: 'purple', count: 1, kind: 'action', action: { effect: 'steal', when: 'now', target: 'other' } },
  { id: 'm5', label: '−5', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -5 } },
  { id: 'g3', label: '−3', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -3, goesTo: 'other' } },
  { id: 'g5', label: '−5', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'plus', n: -5, goesTo: 'other' } },
];
export function m31Deck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000025'): Deck {
  return { ...deck(id, 'Choice test', M31_TYPES), rules: rulesOn(r) };
}

/**
 * Auto-resolve (2027-01-02): a Discard, a Give and a Steal on another player, and a kept Steal.
 * Generic synthetic cards, based on no existing game.
 */
export const AUTO_TYPES: CardType[] = [
  ...[1, 2, 3, 4, 5, 6, 7].map(n),
  { id: 'dc', label: 'Dump', color: 'pink', count: 1, kind: 'action', action: { effect: 'discard', when: 'now', target: 'other' } },
  { id: 'gv', label: 'Gift', color: 'gold', count: 1, kind: 'action', action: { effect: 'give', when: 'now', target: 'other' } },
  { id: 'st', label: 'Grab', color: 'purple', count: 1, kind: 'action', action: { effect: 'steal', when: 'now', target: 'other' } },
  { id: 'sk', label: 'Nab', color: 'red', count: 1, kind: 'action', action: { effect: 'steal', when: 'keep', target: 'other' } },
  { id: 'sw', label: 'Swap', color: 'lime', count: 1, kind: 'action', action: { effect: 'swap', when: 'now', target: 'any' } },
  { id: 'hp', label: 'Hop', color: 'sky', count: 1, kind: 'action', action: { effect: 'skip', when: 'now', target: 'other' } },
];
export function autoDeck(r: Partial<DeckRules> = {}, id = '00000000-0000-4000-9000-000000000026'): Deck {
  return { ...deck(id, 'Auto test', AUTO_TYPES), rules: rulesOn(r) };
}
