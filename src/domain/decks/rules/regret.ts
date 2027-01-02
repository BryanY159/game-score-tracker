import type { Card } from '../types';
import { kindOf, modifierSpec, normalizeMod, stepsOf, type DeckRules } from './model';
import { distinctNumbers, handScore, isDuplicate, typeOf, type TypeIndex } from './scoring';

/**
 * The regret tracker (2027-01-02): when a player stays, the deck's top card is noted (not shown).
 * When that card is drawn, by anyone and in any way, it's judged against the stayed player's hand.
 * Synthetic and pure; the engine calls it.
 */
export type VerdictKind = 'regret' | 'good';
export interface Verdict {
  kind: VerdictKind;
  card: Card;
  /** The round it was revealed in. */
  round: number;
  /** The player stayed last in the round before, which ended before the card was drawn. */
  last?: boolean;
  /** Regret: the points the card would have added (the bonus included), or 0. */
  missed?: number;
  /** Regret: the card would have reached the unique numbers bonus. */
  bonus?: boolean;
}
/** A stay's noted top card. */
export interface Watch {
  card: string;
  round: number;
  /** Their hand when the round ended, once the next round has begun (the hand it's judged against). */
  hand?: Card[];
}
/** One round's verdicts for a player, as saved with the round. */
export interface RegretTally {
  good: number;
  regret: number;
  missed: number;
  bonuses: number;
}

/** On by default when the deck busts on duplicates, otherwise off. */
export const regretOn = (r: Pick<DeckRules, 'regret' | 'bustDuplicate'>): boolean => r.regret ?? !!r.bustDuplicate;

const isShieldType = (t: ReturnType<typeof typeOf>): boolean => !!t && kindOf(t) === 'action' && !!t.action && stepsOf(t.action).some((s) => s.effect === 'shield');

/** Would `card` in this hand bust it, by the deck's bust rules? */
function wouldBust(ix: TypeIndex, hand: readonly Card[], card: Card, r: DeckRules): boolean {
  const t = typeOf(ix, card);
  if (r.bustType !== null && t?.id === r.bustType) return true;
  if (r.bustDuplicate && t && kindOf(t) === 'number' && isDuplicate(ix, hand, card, r.bustDuplicate)) return true;
  return r.bustOver !== null && handScore(ix, [...hand, card], r).score > r.bustOver;
}

/** What the stayed player's `hand` would have made of `card`: `null` is no verdict. */
export function judge(ix: TypeIndex, hand: readonly Card[], card: Card, r: DeckRules, round: number): Verdict | null {
  const t = typeOf(ix, card);
  if (!t) return null;
  const k = kindOf(t);
  const shield = hand.some((x) => isShieldType(typeOf(ix, x)));
  const regret = (missed = 0, bonus = false): Verdict => ({ kind: 'regret', card, round, ...(missed > 0 ? { missed } : {}), ...(bonus ? { bonus } : {}) });
  const gain = (): { missed: number; bonus: boolean } => {
    const next = [...hand, card];
    const bonus = !!r.bonus && distinctNumbers(ix, hand) < r.bonus.n && distinctNumbers(ix, next) >= r.bonus.n;
    return { missed: handScore(ix, next, r).score - handScore(ix, hand, r).score + (bonus ? r.bonus!.x : 0), bonus };
  };
  if (k === 'modifier') {
    const m = t.mod && normalizeMod(t.mod);
    if (!m) return null;
    const positive = m.op === 'plus' ? m.n > 0 : m.n > 1;
    const negative = m.op === 'plus' ? m.n < 0 : m.n < 1;
    const spec = modifierSpec(m);
    // It can (or must) go to another player: Goes to another, the next player, or a player you choose.
    const away = !!spec;
    const mayKeep = !spec || spec.target === 'any';
    if (negative) return away ? regret() : { kind: 'good', card, round };
    if (!positive) return null;
    if (mayKeep && wouldBust(ix, hand, card, r)) return shield ? regret() : { kind: 'good', card, round };
    if (!mayKeep) return regret();
    const g = gain();
    return regret(Math.max(0, g.missed), g.bonus);
  }
  if (k === 'action') {
    if (r.bustType !== null && t.id === r.bustType) return shield ? regret() : { kind: 'good', card, round };
    return isShieldType(t) ? regret() : null;
  }
  // A Number.
  if (wouldBust(ix, hand, card, r)) return shield ? regret() : { kind: 'good', card, round };
  const g = gain();
  return regret(Math.max(0, g.missed), g.bonus);
}

export const addTally = (a: RegretTally | undefined, v: Verdict): RegretTally => {
  const b = a ?? { good: 0, regret: 0, missed: 0, bonuses: 0 };
  return v.kind === 'good' ? { ...b, good: b.good + 1 } : { ...b, regret: b.regret + 1, missed: b.missed + (v.missed ?? 0), bonuses: b.bonuses + (v.bonus ? 1 : 0) };
};
export const sumTally = (a: RegretTally | undefined, b: RegretTally): RegretTally => ({
  good: (a?.good ?? 0) + b.good,
  regret: (a?.regret ?? 0) + b.regret,
  missed: (a?.missed ?? 0) + b.missed,
  bonuses: (a?.bonuses ?? 0) + b.bonuses,
});
