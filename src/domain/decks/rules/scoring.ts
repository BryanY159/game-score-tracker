import type { Card, CardType } from '../types';
import { typeIdOf } from '../handOrder';
import { kindOf, numberValue, type DeckRules } from './model';

/** FR-22 AC-5: one hand's round score, before any bust rule. */
export interface HandScore {
  numbers: number;
  plus: number;
  times: number;
  /** The round score: by the ×N scope, plus the bonus if it was reached. */
  score: number;
}

export type TypeIndex = Map<string, CardType>;
export const indexTypes = (types: readonly CardType[]): TypeIndex => new Map(types.map((t) => [t.id, t]));
export const typeOf = (ix: TypeIndex, card: Card): CardType | undefined => ix.get(typeIdOf(card));

/**
 * The cards that count as numbers (rule 9: only these count toward duplicates, unique numbers and
 * N Number cards): Number cards, and action cards that also count as a number.
 */
export function numberCards(ix: TypeIndex, hand: readonly Card[]): { card: Card; points: number; action: boolean }[] {
  return hand.flatMap((card) => {
    const t = typeOf(ix, card);
    const v = t ? numberValue(t) : null;
    return t && v !== null ? [{ card, points: v, action: kindOf(t) === 'action' }] : [];
  });
}

export function handScore(ix: TypeIndex, hand: readonly Card[], rules: DeckRules, bonus = 0): HandScore {
  let numbers = 0;
  let plus = 0;
  let times = 1;
  for (const card of hand) {
    const t = typeOf(ix, card);
    if (!t) continue;
    const k = kindOf(t);
    const v = numberValue(t);
    if (v !== null) numbers += v;
    else if (k === 'modifier' && t.mod) {
      if (t.mod.op === 'plus') plus += t.mod.n;
      else times *= t.mod.n;
    }
  }
  const base = rules.scope === 'numbers' ? numbers * times + plus : (numbers + plus) * times;
  return { numbers, plus, times: clean(times), score: roundAway(base) + bonus };
}

/** Float noise off (×0.1 × 3 and the like), to 6 places. */
const clean = (x: number): number => Math.round(x * 1e6) / 1e6 + 0;
/** AC-5 (2026-12-31): the round total is rounded once, at the end; halves go away from zero (3.5 → 4, −3.5 → −4). */
export function roundAway(x: number): number {
  const v = clean(x);
  return (v < 0 ? -Math.round(-v) : Math.round(v)) + 0;
}

/** A bust keeps P% of the round score, rounded down (0 by default). */
export const bustScore = (score: number, keepPct: number): number => Math.floor((score * keepPct) / 100);

/** How many different Number values a hand holds (for the unique numbers bonus). */
export function distinctNumbers(ix: TypeIndex, hand: readonly Card[]): number {
  return new Set(numberCards(ix, hand).map((n) => n.points)).size;
}

/**
 * Rule 9 duplicate check: does `card` (a number) match another number already in `hand`? An action
 * that also counts as a number always compares by its Number value, in either mode.
 */
export function isDuplicate(ix: TypeIndex, hand: readonly Card[], card: Card, by: 'points' | 'label'): boolean {
  const mine = numberCards(ix, [card])[0];
  if (!mine) return false;
  return numberCards(ix, hand).some((n) => n.card.id !== card.id && (by === 'points' || n.action || mine.action ? n.points === mine.points : n.card.label === mine.card.label));
}

/**
 * FR-22 AC-3 game end: after a round, is the game over, and who leads? Ties for the win play on
 * (one more round, again until there's no tie).
 */
export function gameEnd(rules: DeckRules, banked: Record<string, number>, roundsPlayed: number): { over: boolean; leaders: string[] } {
  const ids = Object.keys(banked);
  const best = rules.winner === 'high' ? Math.max(...ids.map((id) => banked[id]!)) : Math.min(...ids.map((id) => banked[id]!));
  const leaders = ids.filter((id) => banked[id] === best);
  const reached = rules.end.kind === 'rounds' ? roundsPlayed >= rules.end.n : ids.some((id) => banked[id]! >= rules.end.n);
  return { over: reached && leaders.length === 1, leaders };
}

/** Places by total, by the winner direction; equal totals share a place (1, 2, 2, 4). */
export function placements(rules: DeckRules, banked: Record<string, number>): Record<string, number> {
  const ids = Object.keys(banked);
  const better = (a: number, b: number) => (rules.winner === 'high' ? a > b : a < b);
  return Object.fromEntries(ids.map((id) => [id, 1 + ids.filter((o) => better(banked[o]!, banked[id]!)).length]));
}
