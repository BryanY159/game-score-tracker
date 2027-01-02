import { handOrderOf, labelNumber } from '../handOrder';
import type { CardType, Deck } from '../types';

/** FR-22 AC-2: what a card type is when deck rules are on. Saved even while rules are off. */
export type CardKind = 'number' | 'modifier' | 'action';
export interface Modifier {
  op: 'plus' | 'times';
  /** plus: −99 to 99, whole; times: −5 to 5, up to 2 decimal places (2026-12-31). */
  n: number;
  /** Goes to: the drawer (the default, `self`), or a player chosen or the next player. Always placed at once. */
  goesTo?: Target;
  /** Per card (Cards can target out players): this modifier can go to a player who's out. */
  targetOut?: boolean;
}
export type Effect = 'give' | 'skip' | 'drawN' | 'putOut' | 'shield' | 'drawAgain' | 'swap' | 'discard' | 'steal' | 'allOrNothing' | 'discardAll' | 'bonus';
export type Target = 'any' | 'other' | 'self' | 'next';
/** A combo step's target: the usual ones, or the player an earlier step went to. */
export type StepTarget = Target | 'same1' | 'same2';
/** One step of an action card (FR-22 AC-2, 2026-12-31). Step 1 is the card's own effect fields. */
export interface Step {
  effect: Effect;
  /** Draw N: 1 to 5. Bonus points: −99 to 99. */
  n?: number;
  target: StepTarget;
  discardWhat?: 'all' | 'numbers';
  targetOut?: boolean;
}
export interface ActionSpec {
  effect: Effect;
  /** Draw N only: 1 to 5. */
  n?: number;
  when: 'now' | 'keep';
  target: Target;
  /** Discard all only: everything (the default) or Number cards only. */
  discardWhat?: 'all' | 'numbers';
  /** "Also counts as a number": after it resolves it stays in the hand as this Number value. */
  asNumber?: number;
  /** Per card (Cards can target out players): this card can target a player who's out. */
  targetOut?: boolean;
  /** Steps 2 and 3 of a combo card; none for a 1-step card. */
  then?: Step[];
}

export const MAX_STEPS = 3;
/** Every step of an action, in order: the card's own effect, then its combo steps. */
export function stepsOf(a: ActionSpec): Step[] {
  const first: Step = { effect: a.effect, target: a.target };
  if (a.n !== undefined) first.n = a.n;
  if (a.discardWhat) first.discardWhat = a.discardWhat;
  if (a.targetOut) first.targetOut = true;
  return [first, ...(a.then ?? [])];
}
/** Back from a list of steps to an action (step 1 in the card's own fields). */
export function withSteps(a: ActionSpec, steps: Step[]): ActionSpec {
  const [first, ...rest] = steps;
  const out: ActionSpec = { effect: first!.effect, when: a.when, target: first!.target as Target };
  if (first!.n !== undefined) out.n = first!.n;
  if (first!.discardWhat) out.discardWhat = first!.discardWhat;
  if (first!.targetOut) out.targetOut = true;
  if (typeof a.asNumber === 'number') out.asNumber = a.asNumber;
  if (rest.length) out.then = rest;
  return out;
}

export const EFFECTS: Effect[] = ['give', 'skip', 'drawN', 'putOut', 'shield', 'drawAgain', 'swap', 'discard', 'steal', 'allOrNothing', 'discardAll', 'bonus'];
export const EFFECT_LABEL: Record<Effect, string> = {
  give: 'Give this card',
  skip: "Skip a player's next turn",
  drawN: 'Make a player draw N',
  putOut: 'Put a player out',
  shield: 'Shield (cancels your next bust)',
  drawAgain: 'Draw again',
  swap: 'Swap a card with a player',
  discard: 'Discard a card from a player',
  steal: 'Steal a card from a player',
  allOrNothing: 'All or nothing',
  discardAll: 'Discard all',
  bonus: 'Bonus points',
};
export const TARGETS: Target[] = ['any', 'other', 'self', 'next'];
export const TARGET_LABEL: Record<Target, string> = { any: 'Any player', other: 'Another player', self: 'Yourself', next: 'Next player' };
/** A modifier's Goes to options: the drawer, or a player (FR-22 AC-2). */
export const GOES_TO: Target[] = ['self', 'any', 'other', 'next'];
export const GOES_TO_LABEL: Record<Target, string> = { self: 'Drawer', any: 'Any player', other: 'Another player', next: 'Next player' };
export const STEP_TARGET_LABEL: Record<StepTarget, string> = { ...TARGET_LABEL, same1: 'Same as step 1', same2: 'Same as step 2' };

/** FR-22 AC-3: which cards may target players who stayed or were put out. */
export type OutTargets = 'off' | 'all' | 'perCard';
/** The effects that may target out players (never Put out, Skip, or effects with no target choice). */
export const OUT_ELIGIBLE: Effect[] = ['swap', 'steal', 'give', 'drawN', 'discard', 'discardAll', 'bonus'];
/** A modifier placed on a player is a Give this card of itself, for targeting. */
export function modifierSpec(m: Modifier | undefined): ActionSpec | null {
  return m && m.goesTo && m.goesTo !== 'self' ? { effect: 'give', when: 'now', target: m.goesTo, ...(m.targetOut ? { targetOut: true } : {}) } : null;
}
/** Whether a card type can take the per-card "Can target players who are out" toggle. */
export function outEligibleType(t: Pick<CardType, 'kind' | 'action' | 'mod'>): boolean {
  const k = kindOf(t);
  if (k === 'modifier') return !!modifierSpec(t.mod);
  return k === 'action' && !!t.action && stepsOf(t.action).some((s) => OUT_ELIGIBLE.includes(s.effect) && !fixedTarget(s.effect));
}
/** Whether this action (or placed modifier) may target out players under the deck's setting. */
export function targetsOut(rules: Pick<DeckRules, 'outTargets'>, a: Pick<ActionSpec, 'effect' | 'targetOut'>): boolean {
  if (!OUT_ELIGIBLE.includes(a.effect)) return false;
  return rules.outTargets === 'all' || (rules.outTargets === 'perCard' && !!a.targetOut);
}
/** Shield, Draw again and All or nothing always target the drawer; a Shield is always kept. */
export const fixedTarget = (e: Effect): boolean => e === 'shield' || e === 'drawAgain' || e === 'allOrNothing';
export const alwaysKept = (e: Effect): boolean => e === 'shield';
/** FR-22 AC-2: the targets an effect offers. Moving a card between hands needs another player. */
export const targetsOffered = (e: Effect): Target[] => (fixedTarget(e) ? ['self'] : pickTwo(e) ? ['any'] : e === 'steal' || e === 'give' ? ['other', 'next'] : TARGETS);
/**
 * Swap picks both its players at the table (2026-12-31), so it has no Target setting; its stored
 * target is always 'any' (older cards' saved Target is dropped on load).
 */
export const pickTwo = (e: Effect): boolean => e === 'swap';
/** Moving a card between hands needs a player other than the drawer. */
export const needsOther = (e: Effect): boolean => e === 'swap' || e === 'steal' || e === 'give';
/** A step's targets: step 2 adds Same as step 1; step 3 adds Same as step 2 too (index from 0). */
export const stepTargetsOffered = (e: Effect, i: number): StepTarget[] =>
  fixedTarget(e) || pickTwo(e) ? targetsOffered(e) : [...targetsOffered(e), ...(i >= 1 ? (['same1'] as const) : []), ...(i >= 2 ? (['same2'] as const) : [])];
/** The effects a step may have: never a Shield in a combo; Give this card only last. */
export const stepEffects = (i: number, of: number): Effect[] => (of === 1 ? EFFECTS : EFFECTS.filter((e) => e !== 'shield' && (e !== 'give' || i === of - 1)));

export const POINTS_MIN = -99;
export const POINTS_MAX = 999;
export const PLUS_MIN = -99;
export const PLUS_MAX = 99;
export const TIMES_MIN = -5;
export const TIMES_MAX = 5;
export const TIMES_STEP = 0.25;
export const BONUS_MIN = -99;
export const BONUS_MAX = 99;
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
  /** Steal and Swap may take a Shield (on by default). */
  stealShields: boolean;
  /** Cards can target out players: off (the default), all eligible cards, or per card. */
  outTargets: OutTargets;
  /** The unique numbers bonus goes to: the player who reaches it (the default), or their choice of +X or −X to another player. */
  bonusTo: 'self' | 'choice';
  /** On a bust, negative +N modifiers and negative Bonus points still count (2026-12-31). */
  negOnBust: boolean;
  /** The regret tracker (2027-01-02). Missing: on when the deck busts on duplicates, otherwise off. */
  regret?: boolean;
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
  stealShields: true,
  outTargets: 'off',
  bonusTo: 'self',
  negOnBust: false,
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
  if (label.includes('×')) {
    const x = timesOfLabel(label);
    if (x !== null && x >= TIMES_MIN && x <= TIMES_MAX) return { op: 'times', n: x };
  }
  return { op: 'plus', n: n ?? 1 };
}
/** "×0.5" → 0.5, "×−1" → −1, "×2" → 2; null without a number. */
export function timesOfLabel(label: string): number | null {
  const m = /([−-]?)(\d+(?:\.\d+)?|\.\d+)/.exec(label);
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] ? -n : n;
}
/** A ×N card's default label from its value: "×0.5", "×−1" (the owner can change it). */
export const timesLabel = (n: number): string => `×${n < 0 ? '−' : ''}${String(Math.abs(n))}`;
/** Up to 2 decimal places. */
export const twoDecimals = (n: number): boolean => Number.isFinite(n) && Math.abs(Math.round(n * 100) - n * 100) < 1e-9;
export const DEFAULT_ACTION: ActionSpec = { effect: 'give', when: 'now', target: 'other' };

/** Fills in what an older record or backup leaves out, and keeps an action's fixed parts fixed. */
export function normalizeType(t: CardType): CardType {
  const kind = kindOf(t);
  const out: CardType = { id: t.id, label: t.label, color: t.color, count: t.count, kind };
  if (typeof t.points === 'number') out.points = t.points;
  if (t.mod) out.mod = normalizeMod(t.mod);
  if (t.action) out.action = normalizeAction(t.action);
  if (kind === 'modifier' && !out.mod) out.mod = defaultMod(t.label);
  if (kind === 'action' && !out.action) out.action = { ...DEFAULT_ACTION };
  return out;
}
export function normalizeMod(m: Modifier): Modifier {
  const out: Modifier = { op: m.op, n: m.n };
  if (m.goesTo && GOES_TO.includes(m.goesTo) && m.goesTo !== 'self') out.goesTo = m.goesTo;
  if (m.targetOut && out.goesTo) out.targetOut = true;
  return out;
}
/** One step, with its fixed parts fixed. `i` is its index, for the Same as step targets. */
export function normalizeStep(s: Step, i: number): Step {
  const offered = stepTargetsOffered(s.effect, i);
  const target: StepTarget = offered.includes(s.target) ? s.target : offered.includes('other') ? 'other' : offered[0]!;
  const out: Step = { effect: s.effect, target };
  if (s.effect === 'drawN') out.n = s.n ?? 2;
  if (s.effect === 'bonus') out.n = s.n ?? 10;
  if (s.effect === 'discardAll') out.discardWhat = s.discardWhat ?? 'all';
  if (s.targetOut && OUT_ELIGIBLE.includes(s.effect) && !fixedTarget(s.effect)) out.targetOut = true;
  return out;
}
/**
 * An action's fixed parts kept fixed. An older card (no steps) is a 1-step card and comes out
 * unchanged. A Shield card is always kept and never a combo.
 */
export function normalizeAction(a: ActionSpec): ActionSpec {
  const steps = stepsOf(a).slice(0, MAX_STEPS).map(normalizeStep);
  const kept = steps.length === 1 ? steps : steps[0]!.effect === 'shield' ? steps.slice(0, 1) : steps;
  const out = withSteps({ ...a, when: alwaysKept(kept[0]!.effect) && kept.length === 1 ? 'keep' : a.when }, kept);
  return out;
}
/** A card type's Number value: a Number's points, or an action that also counts as a number; else null. */
export function numberValue(t: Pick<CardType, 'kind' | 'points' | 'label' | 'action'>): number | null {
  const k = kindOf(t);
  if (k === 'number') return pointsOf(t);
  if (k === 'action' && typeof t.action?.asNumber === 'number') return t.action.asNumber;
  return null;
}
export function normalizeDeck<D extends Pick<Deck, 'cards'> & { rules?: DeckRules | null }>(d: D): D & { rules: DeckRules | null } {
  const order = 'handOrder' in d ? { handOrder: handOrderOf(d as { handOrder?: unknown }) } : {};
  return { ...d, ...order, cards: d.cards.map(normalizeType), rules: d.rules ? rulesOf(d) : null };
}

const int = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const dec = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && twoDecimals(v) && v >= min && v <= max;

/** FR-22 AC-2: a card type's properties. The first problem, or null. */
export function typeProblem(t: CardType): string | null {
  const k = kindOf(t);
  if (k === 'number' && t.points !== undefined && !int(t.points, POINTS_MIN, POINTS_MAX)) return `Points are ${POINTS_MIN} to ${POINTS_MAX}`;
  if (k === 'modifier') {
    if (!t.mod) return 'Set the modifier';
    if (t.mod.op === 'plus' && !int(t.mod.n, PLUS_MIN, PLUS_MAX)) return `+N is ${PLUS_MIN} to ${PLUS_MAX}`;
    if (t.mod.op === 'times' && !dec(t.mod.n, TIMES_MIN, TIMES_MAX)) return '×N is −5 to 5, up to 2 decimals';
  }
  if (k === 'action') {
    if (!t.action) return 'Pick an effect';
    const steps = stepsOf(t.action);
    if (steps.length > MAX_STEPS) return `Up to ${MAX_STEPS} steps`;
    for (const [i, s] of steps.entries()) {
      if (!EFFECTS.includes(s.effect)) return 'Pick an effect';
      if (steps.length > 1 && s.effect === 'shield') return "A Shield can't be a combo step";
      if (steps.length > 1 && s.effect === 'give' && i < steps.length - 1) return 'Give this card must be the last step';
      if (s.effect === 'drawN' && !int(s.n, DRAW_N_MIN, DRAW_N_MAX)) return `Draw N is ${DRAW_N_MIN} to ${DRAW_N_MAX}`;
      if (s.effect === 'bonus' && !int(s.n, BONUS_MIN, BONUS_MAX)) return 'Bonus points are −99 to 99';
    }
    if (t.action.asNumber !== undefined && !int(t.action.asNumber, POINTS_MIN, POINTS_MAX)) return `Number value is ${POINTS_MIN} to ${POINTS_MAX}`;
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

export const AON_WARNING = 'All or nothing needs the unique numbers bonus';
/** A warning that doesn't block saving: All or nothing can only be won through the unique numbers bonus. */
export function rulesWarning(r: DeckRules, types: readonly CardType[]): string | null {
  return r.useRules && r.bonus === null && types.some(isAllOrNothing) ? AON_WARNING : null;
}
export const isAllOrNothing = (t: Pick<CardType, 'kind' | 'action'>): boolean => kindOf(t) === 'action' && t.action?.effect === 'allOrNothing';

/** The corner badge of an action that also counts as a number ("5", "−2"); none otherwise. */
export function numberBadge(t: Pick<CardType, 'kind' | 'action'> | undefined): string | undefined {
  const v = t && kindOf(t) === 'action' ? t.action?.asNumber : undefined;
  return typeof v === 'number' ? (v < 0 ? `−${-v}` : String(v)) : undefined;
}
