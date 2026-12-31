import type { Card, CardType } from '../types';
import { typeIdOf } from '../handOrder';
import { kindOf, pointsOf, type DeckRules } from './model';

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

/** The Number cards in a hand (rule 9: only these count toward duplicates, unique numbers and N Number cards). */
export function numberCards(ix: TypeIndex, hand: readonly Card[]): { card: Card; points: number }[] {
  return hand.flatMap((card) => {
    const t = typeOf(ix, card);
    return t && kindOf(t) === 'number' ? [{ card, points: pointsOf(t) }] : [];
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
    if (k === 'number') numbers += pointsOf(t);
    else if (k === 'modifier' && t.mod) {
      if (t.mod.op === 'plus') plus += t.mod.n;
      else times *= t.mod.n;
    }
  }
  const base = rules.scope === 'numbers' ? numbers * times + plus : (numbers + plus) * times;
  return { numbers, plus, times, score: base + bonus };
}

/** A bust keeps P% of the round score, rounded down (0 by default). */
export const bustScore = (score: number, keepPct: number): number => Math.floor((score * keepPct) / 100);

/** How many different Number values a hand holds (for the unique numbers bonus). */
export function distinctNumbers(ix: TypeIndex, hand: readonly Card[]): number {
  return new Set(numberCards(ix, hand).map((n) => n.points)).size;
}

/** Rule 9 duplicate check: does `card` (a Number) match another Number already in `hand`? */
export function isDuplicate(ix: TypeIndex, hand: readonly Card[], card: Card, by: 'points' | 'label'): boolean {
  const t = typeOf(ix, card);
  if (!t || kindOf(t) !== 'number') return false;
  const key = by === 'points' ? String(pointsOf(t)) : t.label;
  return numberCards(ix, hand).some((n) => n.card.id !== card.id && (by === 'points' ? String(n.points) : n.card.label) === key);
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
