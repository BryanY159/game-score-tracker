import { labelNumber } from '../handOrder';
import type { CardType, Deck } from '../types';

/** FR-22 AC-2: what a card type is when deck rules are on. Saved even while rules are off. */
export type CardKind = 'number' | 'modifier' | 'action';
export interface Modifier {
  op: 'plus' | 'times';
  /** plus: −99 to 99; times: 2 to 5. */
  n: number;
}
export type Effect = 'give' | 'skip' | 'drawN' | 'putOut' | 'shield' | 'drawAgain' | 'swap' | 'discard';
export type Target = 'any' | 'other' | 'self' | 'next';
export interface ActionSpec {
  effect: Effect;
  /** Draw N only: 1 to 5. */
  n?: number;
  when: 'now' | 'keep';
  target: Target;
}

export const EFFECTS: Effect[] = ['give', 'skip', 'drawN', 'putOut', 'shield', 'drawAgain', 'swap', 'discard'];
export const EFFECT_LABEL: Record<Effect, string> = {
  give: 'Give this card',
  skip: "Skip a player's next turn",
  drawN: 'Make a player draw N',
  putOut: 'Put a player out',
  shield: 'Shield (cancels your next bust)',
  drawAgain: 'Draw again',
  swap: 'Swap a card with a player',
  discard: 'Discard a card from a player',
};
export const TARGETS: Target[] = ['any', 'other', 'self', 'next'];
export const TARGET_LABEL: Record<Target, string> = { any: 'Any player', other: 'Another player', self: 'Yourself', next: 'Next player' };
/** Shield and Draw again always target the drawer; a Shield is always kept. */
export const fixedTarget = (e: Effect): boolean => e === 'shield' || e === 'drawAgain';
export const alwaysKept = (e: Effect): boolean => e === 'shield';

export const POINTS_MIN = -99;
export const POINTS_MAX = 999;
export const PLUS_MIN = -99;
export const PLUS_MAX = 99;
export const TIMES_MIN = 2;
export const TIMES_MAX = 5;
export const DRAW_N_MIN = 1;
export const DRAW_N_MAX = 5;

/** FR-22 AC-3. Every option is optional; `null` means off. */
export interface DeckRules {
  useRules: boolean;
  turns: 'one' | 'untilStay';
  /** Bust on a duplicate Number, compared by points or by label. */
  bustDuplicate: 'points' | 'label' | null;
  /** Bust when the projected round total is over N. */
  bustOver: number | null;
  /** Bust on drawing this card type (an id from the deck). */
  bustType: string | null;
  /** 0: a bust scores 0. Otherwise keep this % of the round score, rounded down. */
  bustKeepPct: number;
  /** The round ends when someone has N Number cards. */
  endNumbers: number | null;
  /** The round ends when the deck runs out (instead of reshuffling). */
  endDeckOut: boolean;
  /** N Number cards with different values: +X, and the round ends at once. */
  bonus: { n: number; x: number } | null;
  /** What ×N multiplies. */
  scope: 'numbers' | 'total';
  end: { kind: 'target' | 'rounds'; n: number };
  winner: 'high' | 'low';
  /** Revision 2026-12-31: off hides Discard, Give, Deal to…, Put out… and Skip in rules games. */
  allowManual: boolean;
}

export const DEFAULT_RULES: DeckRules = {
  useRules: false,
  turns: 'one',
  bustDuplicate: null,
  bustOver: null,
  bustType: null,
  bustKeepPct: 0,
  endNumbers: null,
  endDeckOut: false,
  bonus: null,
  scope: 'numbers',
  end: { kind: 'target', n: 200 },
  winner: 'high',
  allowManual: false,
};

/** The rules in effect: `null` (presets, older decks) is the defaults, with rules off. */
export const rulesOf = (d: { rules?: DeckRules | null }): DeckRules => ({ ...DEFAULT_RULES, ...(d.rules ?? {}) });
export const usesRules = (d: { rules?: DeckRules | null }): boolean => !!d.rules?.useRules;

export const kindOf = (t: Pick<CardType, 'kind'>): CardKind => t.kind ?? 'number';
/** A Number card's points: set ones, else the label's number, else 0. */
export const pointsOf = (t: Pick<CardType, 'points' | 'label'>): number => t.points ?? labelNumber(t.label) ?? 0;

/** A new Modifier or Action, from the label where it helps ("×2" → ×2, "+4" → +4). */
export function defaultMod(label: string): Modifier {
  const n = labelNumber(label);
  if (label.includes('×') && n !== null && n >= TIMES_MIN && n <= TIMES_MAX) return { op: 'times', n };
  return { op: 'plus', n: n ?? 1 };
}
export const DEFAULT_ACTION: ActionSpec = { effect: 'give', when: 'now', target: 'other' };

/** Fills in what an older record or backup leaves out, and keeps an action's fixed parts fixed. */
export function normalizeType(t: CardType): CardType {
  const kind = kindOf(t);
  const out: CardType = { id: t.id, label: t.label, color: t.color, count: t.count, kind };
  if (typeof t.points === 'number') out.points = t.points;
  if (t.mod) out.mod = { ...t.mod };
  if (t.action) out.action = normalizeAction(t.action);
  if (kind === 'modifier' && !out.mod) out.mod = defaultMod(t.label);
  if (kind === 'action' && !out.action) out.action = { ...DEFAULT_ACTION };
  return out;
}
export function normalizeAction(a: ActionSpec): ActionSpec {
  const out: ActionSpec = { effect: a.effect, when: alwaysKept(a.effect) ? 'keep' : a.when, target: fixedTarget(a.effect) ? 'self' : a.target };
  if (a.effect === 'drawN') out.n = a.n ?? 2;
  return out;
}
export function normalizeDeck<D extends Pick<Deck, 'cards'> & { rules?: DeckRules | null }>(d: D): D & { rules: DeckRules | null } {
  return { ...d, cards: d.cards.map(normalizeType), rules: d.rules ? rulesOf(d) : null };
}

const int = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** FR-22 AC-2: a card type's properties. The first problem, or null. */
export function typeProblem(t: CardType): string | null {
  const k = kindOf(t);
  if (k === 'number' && t.points !== undefined && !int(t.points, POINTS_MIN, POINTS_MAX)) return `Points are ${POINTS_MIN} to ${POINTS_MAX}`;
  if (k === 'modifier') {
    if (!t.mod) return 'Set the modifier';
    if (t.mod.op === 'plus' && !int(t.mod.n, PLUS_MIN, PLUS_MAX)) return `+N is ${PLUS_MIN} to ${PLUS_MAX}`;
    if (t.mod.op === 'times' && !int(t.mod.n, TIMES_MIN, TIMES_MAX)) return `×N is ${TIMES_MIN} to ${TIMES_MAX}`;
  }
  if (k === 'action') {
    if (!t.action || !EFFECTS.includes(t.action.effect)) return 'Pick an effect';
    if (t.action.effect === 'drawN' && !int(t.action.n, DRAW_N_MIN, DRAW_N_MAX)) return `Draw N is ${DRAW_N_MIN} to ${DRAW_N_MAX}`;
  }
  return null;
}

/** FR-22 AC-4: the first reason the rules can't be saved, or null. Rules that are off always save. */
export function rulesProblem(r: DeckRules, types: readonly CardType[]): string | null {
  if (!r.useRules) return null;
  const big = 9999;
  if (r.bustOver !== null && !int(r.bustOver, 1, big)) return 'Enter N for "Round total over N"';
  if (r.bustType !== null && !types.some((t) => t.id === r.bustType)) return 'Pick the card that busts';
  if (!int(r.bustKeepPct, 0, 100)) return 'Keep 0 to 100% on a bust';
  if (r.endNumbers !== null && !int(r.endNumbers, 1, 99)) return 'Enter N for "Someone has N Number cards"';
  if (r.bonus !== null && (!int(r.bonus.n, 1, 99) || !int(r.bonus.x, 1, big))) return 'Enter N and X for the unique numbers bonus';
  if (!int(r.end.n, 1, r.end.kind === 'target' ? big : 99)) return r.end.kind === 'target' ? 'Enter the target score' : 'Enter the number of rounds';
  const canBust = r.bustDuplicate !== null || r.bustOver !== null || r.bustType !== null;
  if (!canBust && r.endNumbers === null && !r.endDeckOut && r.bonus === null) return 'Add a way to bust or end the round';
  return null;
}
