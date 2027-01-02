import { toCards } from '../build';
import { nextSeed, seeded, shuffle } from '../shuffle';
import { seatAfter, takeTop } from '../table';
import type { Card, CardType } from '../types';
import {
  alwaysKept,
  kindOf,
  modifierSpec,
  needsOther,
  normalizeAction,
  normalizeMod,
  numberBadge,
  numberValue,
  stepsOf,
  targetsOut,
  type ActionSpec,
  type DeckRules,
  type Effect,
  type Step,
  type Target,
} from './model';
import { addTally, judge, regretOn, type RegretTally, type Verdict, type Watch } from './regret';
import { bustScore, distinctNumbers, gameEnd, handScore, indexTypes, isDuplicate, numberCards, typeOf, type TypeIndex } from './scoring';

/**
 * FR-22 AC-5 to AC-7: the table with deck rules. Pure and JSON-safe (it carries its own shuffle
 * seed), so the session copy (FR-21 AC-18) and tests can replay it. The FR-21 reducer is untouched.
 */

/** In: still playing this round. Stayed, bust and put out are all "out" (AC-3). */
export type Status = 'in' | 'stayed' | 'bust' | 'putOut';
export type BustReason = { kind: 'duplicate'; label: string } | { kind: 'over'; n: number } | { kind: 'card'; label: string };
export type RoundEndReason = 'allOut' | 'bonus' | 'numbers' | 'deckOut';
export type ManualKind = 'discard' | 'give' | 'deal' | 'putOut' | 'skip';
/** AC-9: a manual action, kept with the round in the acting player's details. */
export interface ManualEntry {
  kind: ManualKind;
  to?: string;
  label?: string;
  n?: number;
}

/** One player's round, as saved (AC-9 `raw`). */
export interface PlayerRoundResult {
  score: number;
  numbers: number;
  plus: number;
  times: number;
  bonus: number;
  status: Status;
  bust: BustReason | null;
  manual: ManualEntry[];
  /** All or nothing was on: only the unique numbers bonus scores; anything else is 0. */
  allOrNothing?: boolean;
  /** Bonus points received (2026-12-31), after multipliers; lost on a bust. */
  points?: number;
  /** The unique numbers bonus given as −X (Your choice): taken off after the round is scored. */
  minus?: number;
  /** Who gave it. */
  minusFrom?: string;
  /** All or nothing won: this player reached the unique numbers bonus themselves (2027-01-02). */
  aonWon?: boolean;
  /** The bonus this player gave away as −X, and to whom. */
  gave?: { x: number; to: string };
  /** The regret tracker's verdicts revealed this round for this player (2027-01-02). */
  regret?: RegretTally;
}
export interface RoundResult {
  number: number;
  reason: RoundEndReason;
  players: Record<string, PlayerRoundResult>;
}

/** Work still to do in the chain started by one user action. */
/** `out`: a forced draw on a player who's out (Cards can target out players): they draw but stay out. */
type Task =
  /** `tap` (2027-01-02): a Draw N or Draw again draw, taken by the drawing player's tap (the card that asked for it). */
  | { t: 'draw'; who: string; forced: boolean; out?: boolean; tap?: TapFrom }
  | { t: 'resolve'; who: string; card: Card }
  /** An action card is done: spent once its steps (and Draw N's draws) are done, so a reshuffle can't bring it back. */
  | { t: 'spend'; who: string; card: Card }
  /** A combo card's next step (index `i`), run once the earlier steps and their draws are done. */
  | { t: 'step'; who: string; card: Card; i: number };
/** What the chain waits on: a player, or a card in someone's hand. */
/** `i`: which step of the card is waiting (0 if missing). */
export type Pending =
  | { kind: 'target'; by: string; card: Card; effect: Effect; allowed: string[]; place?: boolean; i?: number; swap?: SwapPick }
  | { kind: 'take'; by: string; card: Card; from: string; effect: 'swap' | 'discard' | 'steal'; i?: number; swap?: SwapPick }
  /**
   * Tap to take forced cards (2027-01-02): `who` taps their own area to take each card of a Draw N or
   * Draw again, `left` to go. `by` played the card (its Resolving slot is theirs).
   */
  | { kind: 'draws'; by: string; card: Card; who: string; left: number; effect: 'drawN' | 'drawAgain'; i?: number };
/**
 * Swap between any two players (2026-12-31): where it stands. `first`: the first player and the
 * card picked from them (still in their hand); `oneWay`: no two-card swap is possible, so the
 * card just moves to the second player, who may have none.
 */
export type SwapPick = { first?: { from: string; card: string }; oneWay?: boolean };
/** The action card a tap-to-take draw comes from, and which of its steps. */
export type TapFrom = { by: string; card: Card; effect: 'drawN' | 'drawAgain'; i: number };

/**
 * An action card that resolved without a choice during the last user action (AC-8 Resolving slot):
 * the table shows each one in order for about a second. `to` is who it hit; none means no one.
 */
export interface Resolved {
  by: string;
  card: Card;
  effect: Effect;
  to?: string;
  /** A modifier placed on a player (Goes to), shown by its label. */
  place?: boolean;
  /** Which step of a combo card this was (0 if missing). */
  i?: number;
  /**
   * Auto-resolve (2027-01-02): why no one chose. `player`: the only valid player; `card`: the only
   * valid card (`took`, from `to`); `none`: no valid option (`why`); `fallback`: no one else, so the drawer.
   */
  auto?: 'player' | 'card' | 'none' | 'fallback';
  why?: NoneWhy;
  took?: Card;
}
/** Why an action had no valid option (2027-01-02). */
export type NoneWhy = 'noTarget' | 'noCards' | 'noSteal' | 'noSwap';
const whyNone = (e: Effect): NoneWhy => (e === 'discard' ? 'noCards' : e === 'steal' ? 'noSteal' : e === 'swap' ? 'noSwap' : 'noTarget');

export interface RulesCore {
  seats: string[];
  deck: Card[];
  discard: Card[];
  hands: Record<string, Card[]>;
  status: Record<string, Status>;
  bust: Record<string, BustReason | null>;
  skipNext: Record<string, boolean>;
  bonus: Record<string, number>;
  manual: Record<string, ManualEntry[]>;
  /** All or nothing resolved on this player this round: they can't stay. */
  aon: Record<string, boolean>;
  /** Cards whose action is used up: they stay in the hand as numbers (Also counts as a number). */
  spent: string[];
  active: string | null;
  starter: string;
  round: number;
  seed: number;
  /** Totals of finished rounds. */
  banked: Record<string, number>;
  rounds: RoundResult[];
  queue: Task[];
  /** The chain's origin, its action count (cap 10), and whether it advances the turn at the end. */
  chain: { origin: 'draw' | 'use' | 'deal' | 'give' | 'manual'; by: string; count: number } | null;
  pending: Pending | null;
  /** Set when the round is over and waits on End round. */
  roundEnd: RoundEndReason | null;
  /** Set once End round has scored the round: the result overlay shows until Next round. */
  scored: boolean;
  gameOver: boolean;
  /** Notes from the last action: "Chain limit: card discarded", "No one to target", "Shield used", "Reshuffled". */
  notes: string[];
  /** The no-choice actions (and Shields triggering) of the last user action, in order. */
  resolved: Resolved[];
  /** FR-21 AC-10: the last player to stay, bust or be put out this round, and who acted last. */
  lastOut?: string | null;
  lastBy?: string | null;
  /** The Starts chip's pick for the next round (FR-21 AC-16); null is the default. */
  starterPick?: string | null;
  /** Bonus points this round (2026-12-31), added after multipliers; missing in older sessions. */
  points?: Record<string, number>;
  /** Combo cards in this chain: who each step went to (null: no one), for the Same as step targets. */
  picks?: Record<string, (string | null)[]>;
  /** Negative Bonus points received this round, summed (for Negative modifiers count on a bust). */
  negPoints?: Record<string, number>;
  /** Unique numbers bonus, Your choice (2026-12-31): who reached it and waits to choose, and X. */
  bonusChoice?: { by: string; x: number } | null;
  /** −X given this round, by receiver, with who gave it (the last giver, if more than one). */
  minus?: Record<string, number>;
  minusFrom?: Record<string, string>;
  /** Who reached the unique numbers bonus this round (Take or Give alike): an All or nothing win (2027-01-02). */
  bonusBy?: string | null;
  /** A tap was just made: the next tap-to-take draw goes ahead (2027-01-02). */
  tapGo?: boolean;
  /** The regret tracker (2027-01-02): each stayed player's noted top card, not yet drawn. */
  watch?: Record<string, Watch>;
  /** Verdicts showing, by the player who stayed. */
  verdicts?: Record<string, Verdict>;
  /** This round's verdicts so far, by player, saved with the round. */
  tally?: Record<string, RegretTally>;
}

export type RulesActionKind = 'draw' | 'stay' | 'use' | 'discard' | 'give' | 'deal' | 'putOut' | 'skip' | 'endRound' | 'bonus';
export interface RulesState extends RulesCore {
  /** AC-6 rule 12: one step, the whole chain with its choices. */
  last: { kind: RulesActionKind; by: string | null; before: RulesCore } | null;
}

export type RulesAction =
  | { type: 'draw'; by: string }
  | { type: 'stay'; by: string }
  | { type: 'use'; by: string; card: string }
  | { type: 'choose'; by: string; player?: string; card?: string }
  | { type: 'discard'; by: string; card: string }
  | { type: 'give'; by: string; card: string; to: string }
  | { type: 'deal'; by: string; n: number; to: string }
  | { type: 'putOut'; by: string; to: string }
  | { type: 'skip'; by: string }
  | { type: 'endRound' }
  | { type: 'nextRound' }
  | { type: 'setStarter'; id: string }
  /** The unique numbers bonus choice: Take +X (no `to`), or Give −X to another player. */
  | { type: 'bonusChoice'; by: string; to?: string }
  /** Tap to take forced cards (2027-01-02): the drawing player takes the next card. */
  | { type: 'tapDraw'; by: string }
  | { type: 'undo' };

export interface RulesCtx {
  types: readonly CardType[];
  rules: DeckRules;
}

export const CHAIN_CAP = 10;
export const NOTE = {
  chainLimit: 'Chain limit: card discarded',
  noTarget: 'No one to target',
  shield: 'Shield used',
  reshuffled: 'Reshuffled',
  noCards: 'No cards to take',
  /** Auto-resolve (2027-01-02): Your choice with no other player to give −X to. */
  bonusTaken: 'Bonus taken · no one to give to',
} as const;

const per = <T>(seats: string[], v: () => T): Record<string, T> => Object.fromEntries(seats.map((id) => [id, v()]));

export function startRules(types: readonly CardType[], seats: string[], starter: string, seed: number): RulesState {
  const rng = seeded(seed);
  return {
    seats,
    deck: shuffle(toCards(types), rng),
    discard: [],
    hands: per(seats, () => []),
    status: per(seats, () => 'in' as Status),
    bust: per(seats, () => null),
    skipNext: per(seats, () => false),
    bonus: per(seats, () => 0),
    manual: per(seats, () => []),
    aon: per(seats, () => false),
    spent: [],
    active: starter,
    starter,
    round: 1,
    seed: nextSeed(rng),
    banked: per(seats, () => 0),
    rounds: [],
    queue: [],
    chain: null,
    pending: null,
    roundEnd: null,
    scored: false,
    gameOver: false,
    notes: [],
    resolved: [],
    points: per(seats, () => 0),
    last: null,
  };
}

export const isIn = (c: Pick<RulesCore, 'status'>, id: string): boolean => c.status[id] === 'in';
/** Stayed or put out, not bust: a card may still reach them where the deck allows it (AC-3). */
export const isOutNotBust = (c: Pick<RulesCore, 'status'>, id: string): boolean => c.status[id] === 'stayed' || c.status[id] === 'putOut';
const inPlayers = (c: RulesCore): string[] => c.seats.filter((id) => isIn(c, id));
/** The next player after `from`, in seat order, who's still in (not `from`); null if none. */
function nextOther(c: RulesCore, from: string): string | null {
  const i = c.seats.indexOf(from);
  for (let k = 1; k < c.seats.length; k++) {
    const id = c.seats[(i + k) % c.seats.length]!;
    if (isIn(c, id)) return id;
  }
  return null;
}
/** The projected round score (AC-5, before a bust rule), as shown in the header and used by "over N". */
export function projected(c: RulesCore, ix: TypeIndex, rules: DeckRules, id: string): number {
  return handScore(ix, c.hands[id]!, rules, c.bonus[id]! + pointsOf(c, id)).score;
}
/**
 * A bust's round score (AC-5): the bust rule on the hand (its bonus points lost), plus, where the
 * deck counts them, every negative +N modifier in the hand and the negative Bonus points received.
 */
export function bustRound(c: RulesCore, ix: TypeIndex, rules: DeckRules, id: string): { score: number; negative: number } {
  // Counted in full, so the kept percentage is of the hand without them (no counting them twice).
  const hand = rules.negOnBust ? c.hands[id]!.filter((x) => !isNegativeMod(ix, x)) : c.hands[id]!;
  const h = handScore(ix, hand, rules, c.bonus[id]!);
  const negative = rules.negOnBust ? negativeMods(ix, c.hands[id]!) + (c.negPoints?.[id] ?? 0) : 0;
  return { score: bustScore(h.score, rules.bustKeepPct) + negative, negative };
}
const isNegativeMod = (ix: TypeIndex, card: Card): boolean => {
  const t = typeOf(ix, card);
  return !!t && kindOf(t) === 'modifier' && t.mod?.op === 'plus' && t.mod.n < 0;
};
const negativeMods = (ix: TypeIndex, hand: readonly Card[]): number => hand.reduce((sum, card) => (isNegativeMod(ix, card) ? sum + typeOf(ix, card)!.mod!.n : sum), 0);
/** A player's bonus points this round (the Bonus points effect). */
export const pointsOf = (c: Pick<RulesCore, 'points'>, id: string): number => c.points?.[id] ?? 0;
/** A card's steps, if it's an action. */
export const cardSteps = (ix: TypeIndex, card: Card): Step[] => {
  const a = keptAction(ix, card);
  return a ? stepsOf(a) : [];
};
/** A kept action in hand (rule 11), by its type. */
export function keptAction(ix: TypeIndex, card: Card): ActionSpec | null {
  const t = typeOf(ix, card);
  return t && kindOf(t) === 'action' && t.action ? normalizeAction(t.action) : null;
}
const isShield = (ix: TypeIndex, card: Card) => keptAction(ix, card)?.effect === 'shield';
/** A kept action that can still be used on your turn (Use): not a Shield, not used up. */
export function usable(c: Pick<RulesCore, 'spent'>, ix: TypeIndex, card: Card): boolean {
  const a = keptAction(ix, card);
  return !!a && !alwaysKept(a.effect) && !c.spent.includes(card.id);
}
/** The cards Steal and Swap may take from a hand: Shields only if the deck lets them be stolen. */
export function takeable(c: Pick<RulesCore, 'hands'>, ix: TypeIndex, rules: DeckRules, id: string): Card[] {
  return c.hands[id]!.filter((x) => rules.stealShields || !isShield(ix, x));
}
/** Who a Swap may pick: players in, or out where the card may target out players; never a bust player. */
function swapValid(c: RulesCore, rules: DeckRules, s: Pick<Step, 'effect' | 'targetOut'>, id: string): boolean {
  return isIn(c, id) || (targetsOut(rules, s) && isOutNotBust(c, id));
}
/**
 * Start a Swap (AC-7): two different players with swappable cards; if no two-card swap is
 * possible, a one-way move from the one player with cards to any other valid player; else no move.
 */
function startSwap(c: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card, s: Step, i: number): RulesCore {
  const valid = c.seats.filter((id) => swapValid(c, ctx.rules, s, id));
  const withCards = valid.filter((id) => takeable(c, ix, ctx.rules, id).length > 0);
  const tag = i ? { i } : {};
  if (withCards.length >= 2) return { ...c, pending: { kind: 'target', by, card, effect: 'swap', allowed: withCards, ...tag, swap: {} } };
  if (withCards.length === 1 && valid.some((id) => id !== withCards[0]))
    return { ...c, pending: { kind: 'target', by, card, effect: 'swap', allowed: withCards, ...tag, swap: { oneWay: true } } };
  return note(shown(pick(c, card, i, null), { by, card, effect: 'swap', ...tag, auto: 'none', why: 'noSwap' }), NOTE.noTarget);
}
const countsAsNumber = (ix: TypeIndex, card: Card): boolean => {
  const t = typeOf(ix, card);
  return !!t && kindOf(t) === 'action' && numberValue(t) !== null;
};
/** How many Shields a player holds (each cancels one bust, rule 3). */
export const shields = (c: RulesCore, ix: TypeIndex, id: string): number => c.hands[id]!.filter((x) => isShield(ix, x)).length;

const setHand = (c: RulesCore, id: string, hand: Card[]): RulesCore => ({ ...c, hands: { ...c.hands, [id]: hand } });
const toDiscard = (c: RulesCore, card: Card): RulesCore => ({ ...c, discard: [...c.discard, card] });
const note = (c: RulesCore, n: string): RulesCore => (c.notes.includes(n) ? c : { ...c, notes: [...c.notes, n] });
const shown = (c: RulesCore, r: Resolved): RulesCore => ({ ...c, resolved: [...c.resolved, r] });
const inAnyHand = (c: RulesCore, card: Card): boolean => c.seats.some((id) => c.hands[id]!.some((x) => x.id === card.id));
const pick = (c: RulesCore, card: Card, i: number, who: string | null): RulesCore => {
  const was = c.picks?.[card.id] ?? [];
  const next = [...was];
  next[i] = who;
  return { ...c, picks: { ...c.picks, [card.id]: next } };
};
/** The chain stops: any Draw N card still waiting on its draws goes to the discard pile. */
const dropQueue = (c: RulesCore): RulesCore => {
  const left = c.queue.flatMap((q) => ((q.t === 'spend' || q.t === 'step') && !inAnyHand(c, q.card) ? [q.card] : []));
  return { ...c, queue: [], discard: left.length ? [...c.discard, ...left] : c.discard };
};
const endRoundNow = (c: RulesCore, reason: RoundEndReason): RulesCore => ({ ...dropQueue(c), roundEnd: c.roundEnd ?? reason, pending: null });

/**
 * A card has just entered `id`'s hand (drawn, dealt, given or swapped): check bust (rules 3, 6, 9),
 * then the bonus (rule 8) and N Number cards. `drawn` is true for draws and deals ("drawing a card").
 */
function afterCardIn(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, id: string, card: Card, drawn: boolean): RulesCore {
  let c = c0;
  const r = ctx.rules;
  // A card reaching a player who's out (where the deck allows it) counts the same way; never a bust player.
  if (c.status[id] === 'bust') return c;
  const t = typeOf(ix, card);
  let reason: BustReason | null = null;
  if (drawn && r.bustType !== null && t?.id === r.bustType) reason = { kind: 'card', label: card.label };
  else if (r.bustDuplicate && isDuplicate(ix, c.hands[id]!, card, r.bustDuplicate))
    reason = { kind: 'duplicate', label: countsAsNumber(ix, card) ? numberBadge(typeOf(ix, card))! : card.label };
  else if (r.bustOver !== null && handScore(ix, c.hands[id]!, r).score > r.bustOver) reason = { kind: 'over', n: r.bustOver };
  if (reason) {
    const hand = c.hands[id]!;
    const shield = hand.find((x) => isShield(ix, x));
    if (shield) {
      // Rule 3: the card that caused the bust and the Shield both go to the discard pile; still in.
      c = setHand(
        c,
        id,
        hand.filter((x) => x.id !== card.id && x.id !== shield.id),
      );
      c = note({ ...c, discard: [...c.discard, card, shield] }, NOTE.shield);
      c = shown(c, { by: id, card: shield, effect: 'shield', to: id });
      return c;
    }
    // Rule 2: a bust stops the rest of this player's forced draws.
    return {
      ...c,
      lastOut: id,
      status: { ...c.status, [id]: 'bust' },
      bust: { ...c.bust, [id]: reason },
      queue: c.queue.filter((q) => !(q.t === 'draw' && q.who === id && q.forced)),
    };
  }
  if (r.bonus && distinctNumbers(ix, c.hands[id]!) >= r.bonus.n) {
    // Your choice: the player who reached it (even in a forced draw on them) chooses; the round ends once they have.
    const others = c.seats.some((o) => o !== id);
    if (r.bonusTo === 'choice' && others) return { ...dropQueue(c), pending: null, bonusChoice: { by: id, x: r.bonus.x } };
    c = { ...c, bonus: { ...c.bonus, [id]: r.bonus.x }, bonusBy: id };
    if (r.bonusTo === 'choice') c = note(c, NOTE.bonusTaken);
    return endRoundNow(c, 'bonus');
  }
  if (r.endNumbers !== null && numberCards(ix, c.hands[id]!).length >= r.endNumbers) return endRoundNow(c, 'numbers');
  return c;
}

/**
 * An action card is done: to the discard pile, or (Also counts as a number) into its owner's hand,
 * used up, where it counts toward bust, the bonus and N cards like any number.
 */
function spend(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, owner: string, card: Card): RulesCore {
  if (!countsAsNumber(ix, card) || !isIn(c0, owner)) return toDiscard(c0, card);
  let c = setHand(c0, owner, [...c0.hands[owner]!, card]);
  c = { ...c, spent: c.spent.includes(card.id) ? c.spent : [...c.spent, card.id] };
  return afterCardIn(c, ctx, ix, owner, card, false);
}

/** Who an action may target (AC-6 rule 4 fallbacks): a list to choose from, or one forced player, or nobody. */
export function targetsFor(
  c: RulesCore,
  by: string,
  a: { effect: Effect; target: Target; targetOut?: boolean; negative?: boolean } & Partial<Omit<ActionSpec, 'effect' | 'target' | 'targetOut'>>,
  rules?: DeckRules,
  ix?: TypeIndex,
): { choose: string[] } | { one: string } | null {
  // Cards can target out players (AC-3): stayed and put-out players count as valid; bust players only
  // for a negative card (+N or Bonus points) when negatives count on a bust (2026-12-31).
  const out = !!rules && targetsOut(rules, a);
  const bustOk = !!rules?.negOnBust && !!a.negative;
  const valid = (id: string) => isIn(c, id) || (out && isOutNotBust(c, id)) || (bustOk && c.status[id] === 'bust');
  // Steal: only another player with a card to take; with none, no one to target (rule 4).
  if (a.effect === 'steal') {
    const has = (id: string) => id !== by && valid(id) && (!rules || !ix ? c.hands[id]!.length > 0 : takeable(c, ix, rules, id).length > 0);
    if (a.target === 'next') {
      const n = nextOther(c, by);
      return n && has(n) ? { one: n } : null;
    }
    const ok = c.seats.filter(has);
    return ok.length ? { choose: ok } : null;
  }
  // Discard (2027-01-02): a player to choose must have a card to discard; with none, the usual fallback.
  if (a.effect === 'discard' && (a.target === 'any' || a.target === 'other')) {
    const has = (id: string) => c.hands[id]!.length > 0;
    const ok = c.seats.filter((id) => valid(id) && has(id) && (a.target === 'any' || id !== by));
    if (ok.length) return { choose: ok };
    return isIn(c, by) && has(by) ? { one: by } : null;
  }
  const ins = c.seats.filter(valid);
  const drawerIn = isIn(c, by);
  if (a.target === 'self') return drawerIn ? { one: by } : null;
  if (a.target === 'next') {
    const n = nextOther(c, by);
    return n ? { one: n } : drawerIn ? { one: by } : null;
  }
  const allowed = a.target === 'other' ? ins.filter((id) => id !== by) : ins;
  if (allowed.length) return { choose: allowed };
  return drawerIn ? { one: by } : null;
}

/**
 * Apply one step of an action card on its target (AC-7). Swap, discard and steal then wait on a
 * card. The card itself is spent by the task queued after its last step (see `runStep`).
 */
function applyEffect(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card, step: Step, to: string, i = 0): RulesCore {
  let c = c0;
  switch (step.effect) {
    case 'give':
      c = setHand(c, to, [...c.hands[to]!, card]);
      if (countsAsNumber(ix, card)) c = { ...c, spent: [...c.spent, card.id] };
      return afterCardIn(c, ctx, ix, to, card, false);
    case 'skip':
      return { ...c, skipNext: { ...c.skipNext, [to]: true } };
    case 'drawN': {
      const n = step.n ?? 2;
      // On a player who's out: they draw, but stay out (AC-7).
      const out = !isIn(c, to);
      const tap: TapFrom = { by, card, effect: 'drawN', i };
      const draws: Task[] = Array.from({ length: n }, () => ({ t: 'draw', who: to, forced: true, tap, ...(out ? { out } : {}) }));
      return { ...c, queue: [...draws, ...c.queue] };
    }
    case 'putOut':
      return { ...c, lastOut: to, status: { ...c.status, [to]: 'putOut' } };
    case 'drawAgain':
      return { ...c, queue: [{ t: 'draw', who: by, forced: true, tap: { by, card, effect: 'drawAgain', i } }, ...c.queue] };
    case 'allOrNothing':
      // More than one on the same player has no extra effect.
      return { ...c, aon: { ...c.aon, [to]: true } };
    case 'bonus': {
      // Added after multipliers (AC-5); lost if they bust later (a negative one may still count).
      const n = step.n ?? 0;
      c = { ...c, points: { ...c.points, [to]: pointsOf(c, to) + n } };
      return n < 0 ? { ...c, negPoints: { ...c.negPoints, [to]: (c.negPoints?.[to] ?? 0) + n } } : c;
    }
    case 'discardAll': {
      // Shields don't block it; with "Everything" they go too. The player stays in.
      const what = step.discardWhat ?? 'all';
      const gone = what === 'all' ? c.hands[to]! : numberCards(ix, c.hands[to]!).map((n) => n.card);
      c = setHand(
        c,
        to,
        c.hands[to]!.filter((x) => !gone.includes(x)),
      );
      return { ...c, discard: [...c.discard, ...gone] };
    }
    case 'swap':
      // Picks both players itself (startSwap); never applied on one target.
      return c;
    case 'discard':
    case 'steal': {
      const cards = step.effect === 'discard' ? c.hands[to]! : takeable(c, ix, ctx.rules, to);
      if (!cards.length) return note(shown(c, { by, card, effect: step.effect, to, auto: 'none', why: whyNone(step.effect), ...(i ? { i } : {}) }), NOTE.noCards);
      return { ...c, pending: { kind: 'take', by, card, from: to, effect: step.effect, ...(i ? { i } : {}) } };
    }
    case 'shield':
      // Always kept; never resolved here.
      return setHand(c, by, [...c.hands[by]!, card]);
  }
}

/** Who a step goes to: the usual targeting, or the player an earlier step went to (Same as step N). */
function stepTargets(c: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card, s: Step): { choose: string[] } | { one: string } | 'skip' | null {
  const negative = negativeStep(s);
  if (s.target !== 'same1' && s.target !== 'same2') return targetsFor(c, by, { ...s, target: s.target, negative }, ctx.rules, ix);
  const p = c.picks?.[card.id]?.[s.target === 'same1' ? 0 : 1] ?? null;
  // A step that busted its player skips the later steps on that same player; a negative Bonus
  // points step still reaches them when negatives count on a bust.
  if (p && c.status[p] === 'bust') return negative && ctx.rules.negOnBust ? { one: p } : 'skip';
  const ok = p && (isIn(c, p) || (targetsOut(ctx.rules, s) && isOutNotBust(c, p))) && !(needsOther(s.effect) && p === by);
  if (!ok) return null;
  if (s.effect === 'steal' && !takeable(c, ix, ctx.rules, p).length) return null;
  return { one: p };
}

/** A negative Bonus points step: may reach a busted player when negatives count on a bust. */
const negativeStep = (s: Step): boolean => s.effect === 'bonus' && (s.n ?? 0) < 0;

/**
 * Run step `i` of an action card (2026-12-31 combos). What comes after it is queued first: the next
 * step, or spending the card after the last one, so Draw N's draws and any actions drawn during
 * them resolve before the next step.
 */
function runStep(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card, i: number): RulesCore {
  const steps = cardSteps(ix, card);
  const s = steps[i];
  if (!s) return { ...c0, queue: [{ t: 'spend', who: by, card }, ...c0.queue] };
  const cont: Task = i + 1 < steps.length ? { t: 'step', who: by, card, i: i + 1 } : { t: 'spend', who: by, card };
  let c: RulesCore = { ...c0, queue: [cont, ...c0.queue] };
  const tag = i ? { i } : {};
  if (s.effect === 'swap') return startSwap(c, ctx, ix, by, card, s, i);
  const tg = stepTargets(c, ctx, ix, by, card, s);
  if (tg === 'skip') return pick(c, card, i, null);
  if (!tg) return note(shown(pick(c, card, i, null), { by, card, effect: s.effect, ...tag, auto: 'none', why: whyNone(s.effect) }), NOTE.noTarget);
  if ('one' in tg) {
    c = pick(c, card, i, tg.one);
    // Discard and Steal still wait on a card: they show in the slot as a choice instead.
    const choice = s.effect === 'discard' || s.effect === 'steal';
    // No one else (rule 4): the drawer, shown as a fallback (2027-01-02).
    const fallback = tg.one === by && (s.target === 'other' || s.target === 'next') ? { auto: 'fallback' as const } : {};
    return applyEffect(choice ? c : shown(c, { by, card, effect: s.effect, to: tg.one, ...tag, ...fallback }), ctx, ix, by, card, s, tg.one, i);
  }
  return { ...c, pending: { kind: 'target', by, card, effect: s.effect, allowed: tg.choose, ...tag } };
}

/** Resolve one action card drawn now (rule 1), or start waiting on its target. A combo counts as one action. */
function resolveAction(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card): RulesCore {
  let c = c0;
  if (!c.chain) return c;
  if (c.chain.count >= CHAIN_CAP) return note(toDiscard(c, card), NOTE.chainLimit);
  c = { ...c, chain: { ...c.chain, count: c.chain.count + 1 } };
  return runStep(c, ctx, ix, by, card, 0);
}

/**
 * A drawn modifier with Goes to (AC-2): to the chosen player, or the next one, by the normal
 * targeting (bust players never); with no valid recipient, to the drawer.
 */
function placeModifier(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, by: string, card: Card, a: ActionSpec): RulesCore {
  const c = c0;
  const t = typeOf(ix, card);
  const negative = t?.mod?.op === 'plus' && t.mod.n < 0;
  const tg = targetsFor(c, by, { ...a, negative }, ctx.rules, ix);
  const give = (to: string) => afterCardIn(setHand(c, to, [...c.hands[to]!, card]), ctx, ix, to, card, false);
  if (!tg) return give(by);
  if ('one' in tg) return shown(give(tg.one), { by, card, effect: 'give', to: tg.one, place: true });
  return { ...c, pending: { kind: 'target', by, card, effect: 'give', allowed: tg.choose, place: true } };
}

/**
 * The regret tracker (2027-01-02), on each card drawn: `who`'s verdict from an earlier round (or a
 * Last round one) clears at this draw; then every stayed player who noted this card gets a verdict.
 */
function reveal(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex, who: string, card: Card): RulesCore {
  let c = c0;
  const v = c.verdicts?.[who];
  if (v && (v.round < c.round || v.last)) {
    const { [who]: _gone, ...rest } = c.verdicts!;
    void _gone;
    c = { ...c, verdicts: rest };
  }
  const watch = c.watch ?? {};
  const by = Object.keys(watch).filter((id) => watch[id]!.card === card.id);
  if (!by.length) return c;
  const left = { ...watch };
  const verdicts = { ...c.verdicts };
  const tally = { ...c.tally };
  for (const id of by) {
    delete left[id];
    const w = watch[id]!;
    const got = judge(ix, w.hand ?? c.hands[id]!, card, ctx.rules, c.round);
    if (!got) continue;
    const out = w.round < c.round ? { ...got, last: true } : got;
    verdicts[id] = out;
    tally[id] = addTally(tally[id], out);
  }
  return { ...c, watch: left, verdicts, tally };
}

/** Work through the chain until it's done or waits on a choice. */
function run(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex): RulesCore {
  let c = c0;
  while (c.queue.length && !c.pending && !c.roundEnd && !c.bonusChoice) {
    const [task, ...rest] = c.queue;
    c = { ...c, queue: rest };
    if (task!.t === 'spend') {
      // Give this card as the last step already put it in a hand.
      if (!inAnyHand(c, task!.card)) c = spend(c, ctx, ix, task!.who, task!.card);
      continue;
    }
    if (task!.t === 'step') {
      c = runStep(c, ctx, ix, task!.who, task!.card, task!.i);
      continue;
    }
    if (task!.t === 'draw') {
      const who = task!.who;
      if (!isIn(c, who) && !(task!.out && isOutNotBust(c, who))) continue;
      if (ctx.rules.endDeckOut && !c.deck.length) {
        c = endRoundNow(c, 'deckOut');
        break;
      }
      // Tap to take (2027-01-02): wait for the drawing player's tap, unless there's nothing to take.
      const tap = task!.tap;
      if (tap && !c.tapGo && (c.deck.length || c.discard.length)) {
        const left = c.queue.filter((q) => q.t === 'draw' && q.tap && q.who === who).length + 1;
        c = { ...c, queue: [task!, ...c.queue], pending: { kind: 'draws', by: tap.by, card: tap.card, who, left, effect: tap.effect, ...(tap.i ? { i: tap.i } : {}) } };
        break;
      }
      if (tap) c = { ...c, tapGo: false };
      const top = takeTop(c);
      if (top.reshuffled) c = note(top.c, NOTE.reshuffled);
      else c = top.c;
      // Rule 13: no cards even after a reshuffle stops the chain.
      if (!top.card) {
        c = dropQueue(c);
        break;
      }
      c = reveal(c, ctx, ix, who, top.card);
      c = { ...c, queue: [{ t: 'resolve', who, card: top.card }, ...c.queue] };
      continue;
    }
    const { who, card } = task as Extract<Task, { t: 'resolve' }>;
    const t = typeOf(ix, card);
    const a = keptAction(ix, card);
    // A modifier that goes to another player (AC-2): placed at once, never kept.
    const m = t && kindOf(t) === 'modifier' ? modifierSpec(t.mod && normalizeMod(t.mod)) : null;
    if (m && !(ctx.rules.bustType !== null && t!.id === ctx.rules.bustType)) {
      c = placeModifier(c, ctx, ix, who, card, m);
      continue;
    }
    if (!t || kindOf(t) !== 'action' || !a) {
      c = setHand(c, who, [...c.hands[who]!, card]);
      c = afterCardIn(c, ctx, ix, who, card, true);
      continue;
    }
    // A drawn action can still be the chosen bust card.
    if (ctx.rules.bustType !== null && t.id === ctx.rules.bustType) {
      c = setHand(c, who, [...c.hands[who]!, card]);
      c = afterCardIn(c, ctx, ix, who, card, true);
      continue;
    }
    if (a.when === 'keep' || alwaysKept(a.effect)) {
      c = setHand(c, who, [...c.hands[who]!, card]);
      // A kept action that also counts as a number counts from the moment it lands.
      if (countsAsNumber(ix, card)) c = afterCardIn(c, ctx, ix, who, card, true);
      continue;
    }
    c = resolveAction(c, ctx, ix, who, card);
  }
  // Auto-resolve (2027-01-02): a choice with only one valid option makes itself, then the chain goes on.
  if (c.pending && !c.roundEnd) {
    const auto = autoChoose(c, ctx, ix);
    if (auto) return run(auto, ctx, ix);
  }
  if (!c.pending && !c.roundEnd) c = finishChain(c, ctx);
  return c;
}

/** A choice made on a waiting action (a player or a card), without running the rest of the chain. Null: not a valid choice. */
function applyChoice(c0: RulesCore, p: Exclude<Pending, { kind: 'draws' }>, player: string | undefined, cardId: string | undefined, ctx: RulesCtx, ix: TypeIndex): RulesCore | null {
  let c = c0;
    if (p.kind === 'target' && p.swap) {
      if (!player || !p.allowed.includes(player)) return null;
      const i = p.i ?? 0;
      const first = p.swap.first;
      if (!first) {
        // The first player: a later step's Same as step N means this one.
        c = pick(c, p.card, i, player);
        c = { ...c, pending: { kind: 'take', by: p.by, card: p.card, from: player, effect: 'swap', ...(p.i ? { i: p.i } : {}), swap: p.swap } };
      } else if (p.swap.oneWay) {
        // One-way: the card moves to the second player, and counts for them at once (rule 6).
        const moved = c.hands[first.from]!.find((x) => x.id === first.card)!;
        c = setHand(
          c,
          first.from,
          c.hands[first.from]!.filter((x) => x.id !== moved.id),
        );
        c = setHand(c, player, [...c.hands[player]!, moved]);
        c = afterCardIn(c, ctx, ix, player, moved, false);
      } else c = { ...c, pending: { kind: 'take', by: p.by, card: p.card, from: player, effect: 'swap', ...(p.i ? { i: p.i } : {}), swap: p.swap } };
    } else if (p.kind === 'take' && p.effect === 'swap' && p.swap) {
      const taken = takeable(c0, ix, ctx.rules, p.from).find((x) => x.id === cardId);
      if (!taken) return null;
      const first = p.swap.first;
      if (!first) {
        // The card from the first player; now a second, different player.
        const s = cardSteps(ix, p.card)[p.i ?? 0] ?? { effect: 'swap' as const, target: 'any' as const };
        const second = c.seats.filter(
          (id) => id !== p.from && swapValid(c, ctx.rules, s, id) && (p.swap!.oneWay || takeable(c, ix, ctx.rules, id).length > 0),
        );
        c = { ...c, pending: { kind: 'target', by: p.by, card: p.card, effect: 'swap', allowed: second, ...(p.i ? { i: p.i } : {}), swap: { ...p.swap, first: { from: p.from, card: taken.id } } } };
      } else {
        // Both cards trade places; busts are checked once both have moved (rule 6).
        const a = first.from;
        const b = p.from;
        const ca = c.hands[a]!.find((x) => x.id === first.card)!;
        c = setHand(c, a, [...c.hands[a]!.filter((x) => x.id !== ca.id), taken]);
        c = setHand(c, b, [...c.hands[b]!.filter((x) => x.id !== taken.id), ca]);
        c = afterCardIn(c, ctx, ix, b, ca, false);
        if (!c.roundEnd && !c.bonusChoice) c = afterCardIn(c, ctx, ix, a, taken, false);
      }
    } else if (p.kind === 'target') {
      if (!player || !p.allowed.includes(player)) return null;
      const i = p.i ?? 0;
      const step = p.place ? { effect: 'give' as const, target: 'other' as const } : (cardSteps(ix, p.card)[i] ?? { effect: p.effect, target: 'other' as const });
      if (!p.place) c = pick(c, p.card, i, player);
      c = applyEffect(c, ctx, ix, p.by, p.card, step, player, i);
    } else if (p.kind === 'take') {
      const taken = c.hands[p.from]!.find((x) => x.id === cardId);
      if (!taken) return null;
      c = setHand(
        c,
        p.from,
        c.hands[p.from]!.filter((x) => x.id !== taken.id),
      );
      if (p.effect !== 'discard' && !takeable(c0, ix, ctx.rules, p.from).some((x) => x.id === taken.id)) return null;
      if (p.effect === 'discard') c = toDiscard(c, taken);
      else if (p.effect === 'steal') {
        // Rule 6: a stolen card counts toward the thief's bust at once.
        c = setHand(c, p.by, [...c.hands[p.by]!, taken]);
        c = afterCardIn(c, ctx, ix, p.by, taken, false);
      }
    }
  return c;
}

/** The only valid option of a waiting choice: a player or a card. None when there's a real choice, or for tap draws. */
export function onlyChoice(c: RulesCore, ctx: RulesCtx, ix: TypeIndex): { player: string } | { card: string } | null {
  const p = c.pending;
  if (!p || p.kind === 'draws') return null;
  if (p.kind === 'target') return p.allowed.length === 1 ? { player: p.allowed[0]! } : null;
  const cards = p.effect === 'discard' ? c.hands[p.from]! : takeable(c, ix, ctx.rules, p.from);
  return cards.length === 1 ? { card: cards[0]!.id } : null;
}

/** Make a choice that has only one option, shown in the Resolving slot (or none: straight to tapping a card). */
function autoChoose(c0: RulesCore, ctx: RulesCtx, ix: TypeIndex): RulesCore | null {
  const p = c0.pending;
  const o = onlyChoice(c0, ctx, ix);
  if (!p || p.kind === 'draws' || !o) return null;
  const c: RulesCore = { ...c0, pending: null };
  const tag = p.i ? { i: p.i } : {};
  if ('card' in o) {
    const took = c.hands[(p as Extract<Pending, { kind: 'take' }>).from]!.find((x) => x.id === o.card)!;
    const from = (p as Extract<Pending, { kind: 'take' }>).from;
    return applyChoice(shown(c, { by: p.by, card: p.card, effect: p.effect, to: from, took, auto: 'card', ...tag }), p, undefined, o.card, ctx, ix);
  }
  const plain = applyChoice(c, p, o.player, undefined, ctx, ix);
  // Partly automatic: when the card now waits on a card from that player, go straight there.
  if (!plain || (plain.pending?.kind === 'take' && plain.pending.card.id === p.card.id)) return plain;
  const place = p.kind === 'target' && p.place ? { place: true } : {};
  return applyChoice(shown(c, { by: p.by, card: p.card, effect: p.effect, to: o.player, auto: 'player', ...place, ...tag }), p, o.player, undefined, ctx, ix);
}

/**
 * A kept card's Use, when it has no valid use right now (2027-01-02): why, for the disabled Use
 * button. None when any of its steps has a valid option.
 */
export function keptBlocked(c0: RulesCore, ctx: RulesCtx, types: readonly CardType[], by: string, cardId: string): NoneWhy | null {
  const ix = indexTypes(types);
  const card = c0.hands[by]?.find((x) => x.id === cardId);
  if (!card) return null;
  const c = setHand(
    c0,
    by,
    c0.hands[by]!.filter((x) => x.id !== cardId),
  );
  const steps = cardSteps(ix, card);
  let first: NoneWhy | null = null;
  for (const s of steps) {
    if (s.target === 'same1' || s.target === 'same2') continue;
    let ok: boolean;
    if (s.effect === 'swap') {
      const valid = c.seats.filter((id) => swapValid(c, ctx.rules, s, id));
      const withCards = valid.filter((id) => takeable(c, ix, ctx.rules, id).length > 0);
      ok = withCards.length >= 2 || (withCards.length === 1 && valid.some((id) => id !== withCards[0]));
    } else {
      const tg = targetsFor(c, by, { ...s, target: s.target, negative: negativeStep(s) }, ctx.rules, ix);
      ok = !!tg && !('one' in tg && (s.effect === 'discard' || s.effect === 'steal') && !(s.effect === 'discard' ? c.hands[tg.one]! : takeable(c, ix, ctx.rules, tg.one)).length);
    }
    if (ok) return null;
    first ??= whyNone(s.effect);
  }
  return first;
}

/** The next player to take a turn after `from`: in, with a skip used up on the way (rule 5). */
function advance(c0: RulesCore, from: string): RulesCore {
  let c = c0;
  const i = c.seats.indexOf(from);
  for (let k = 1; k <= c.seats.length * 2; k++) {
    const id = c.seats[(i + k) % c.seats.length]!;
    if (!isIn(c, id)) continue;
    if (c.skipNext[id]) {
      c = { ...c, skipNext: { ...c.skipNext, [id]: false } };
      continue;
    }
    return { ...c, active: id };
  }
  return { ...c, active: null };
}

/** The chain is done: pass the turn if this action passes it, then check the round's end. */
function finishChain(c0: RulesCore, ctx: RulesCtx): RulesCore {
  let c = c0;
  const ch = c.chain;
  c = { ...dropQueue(c), chain: null };
  // The bonus choice ends the round: no turn passes, no other ending.
  if (c.bonusChoice) return c;
  const active = c.active;
  if (ch && active) {
    const passes = (ch.origin === 'draw' && ctx.rules.turns === 'one') || !isIn(c, active);
    if (passes) c = advance(c, active);
  }
  if (!inPlayers(c).length) return endRoundNow({ ...c, active: null }, 'allOut');
  if (ctx.rules.endDeckOut && !c.deck.length) return endRoundNow(c, 'deckOut');
  return c;
}

/** A user action starts a chain. */
const begin = (c: RulesCore, origin: NonNullable<RulesCore['chain']>['origin'], by: string, queue: Task[]): RulesCore => ({
  ...c,
  notes: [],
  resolved: [],
  chain: { origin, by, count: 0 },
  lastBy: by,
  picks: {},
  queue,
});
const logManual = (c: RulesCore, by: string, e: ManualEntry): RulesCore => ({ ...c, manual: { ...c.manual, [by]: [...c.manual[by]!, e] } });

function core(s: RulesState): RulesCore {
  const { last: _l, ...rest } = s;
  void _l;
  return rest;
}

/** The round's result for each player (AC-5): bust by the bust rule; stay, put out and in keep it. */
export function roundResult(c: RulesCore, ctx: RulesCtx, reason: RoundEndReason): RoundResult {
  const ix = indexTypes(ctx.types);
  const players = Object.fromEntries(
    c.seats.map((id) => {
      const pts = pointsOf(c, id);
      const h = handScore(ix, c.hands[id]!, ctx.rules, c.bonus[id]! + pts);
      const aon = !!c.aon[id];
      // All or nothing: only reaching the bonus yourself scores, whether you Take +X (the round plus X) or
      // Give −X (the round); anything else is 0 (fixed 2027-01-02: Give scored 0).
      // A bust loses its bonus points; the bust rule scores the rest. A −X given comes off after that (below 0 too).
      const minus = c.minus?.[id] ?? 0;
      const won = aon && c.bonusBy === id;
      const scored = aon ? (won ? h.score : 0) : c.status[id] === 'bust' ? bustRound(c, ix, ctx.rules, id).score : h.score;
      const score = scored - minus;
      const out: PlayerRoundResult = { ...h, score, bonus: c.bonus[id]!, status: c.status[id]!, bust: c.bust[id]!, manual: c.manual[id]! };
      if (aon) out.allOrNothing = true;
      if (won) out.aonWon = true;
      const to = c.bonusBy === id ? Object.keys(c.minusFrom ?? {}).find((t) => c.minusFrom![t] === id) : undefined;
      if (to) out.gave = { x: c.minus![to]!, to };
      if (pts) out.points = pts;
      const tally = c.tally?.[id];
      if (tally) out.regret = tally;
      if (minus) {
        out.minus = minus;
        out.minusFrom = c.minusFrom![id]!;
      }
      return [id, out];
    }),
  );
  return { number: c.round, reason, players };
}

/**
 * FR-21 AC-10: who starts the next round: the Starts chip's pick, else the player after the last one
 * to go out (when everyone's out), or after whoever acted last (the bonus, the deck running out).
 */
export function nextStarterOf(c: Pick<RulesCore, 'seats' | 'starter' | 'roundEnd' | 'lastOut' | 'lastBy' | 'starterPick'>): string {
  if (c.starterPick && c.seats.includes(c.starterPick)) return c.starterPick;
  const from = c.roundEnd === 'allOut' ? c.lastOut : c.lastBy;
  return seatAfter(c.seats, from && c.seats.includes(from) ? from : c.starter);
}

export function rulesTable(state: RulesState, action: RulesAction, ctx: RulesCtx): RulesState {
  const next = step(state, action, ctx);
  return next === state ? state : settleWatches(next);
}

/**
 * The regret tracker (2027-01-02): a noted card still waiting from an earlier round clears at the
 * start of that player's first turn, unless it's still the deck's top card (the next draw reveals it).
 */
function settleWatches(s: RulesState): RulesState {
  const w = s.active ? s.watch?.[s.active] : undefined;
  if (!w || w.round >= s.round || s.deck[0]?.id === w.card) return s;
  const { [s.active!]: _gone, ...rest } = s.watch!;
  void _gone;
  return { ...s, watch: rest };
}

function step(state: RulesState, action: RulesAction, ctx: RulesCtx): RulesState {
  if (action.type === 'undo') return state.last ? { ...state.last.before, last: null } : state;
  // The Starts chip: not an action to undo; Undo end round still restores the earlier pick.
  if (action.type === 'setStarter') return state.roundEnd && !state.gameOver && state.seats.includes(action.id) ? { ...state, starterPick: action.id } : state;
  const ix = indexTypes(ctx.types);
  const r = ctx.rules;
  const before = core(state);
  const done = (c: RulesCore, kind: RulesActionKind, by: string | null): RulesState => ({ ...c, last: { kind, by, before } });

  if (action.type === 'endRound') {
    if (!state.roundEnd || state.scored) return state;
    const res = roundResult(before, ctx, state.roundEnd);
    const banked = Object.fromEntries(before.seats.map((id) => [id, before.banked[id]! + res.players[id]!.score]));
    const rounds = [...before.rounds, res];
    return done({ ...before, banked, rounds, scored: true, gameOver: gameEnd(r, banked, rounds.length).over, notes: [], resolved: [] }, 'endRound', null);
  }
  if (action.type === 'nextRound') {
    if (!state.scored || state.gameOver) return state;
    const s = before.seats;
    const starter = nextStarterOf(before);
    // Rule 5: an unused skip expires with the round.
    // The regret tracker: a card still waiting is judged against the hand the player stayed with.
    const watch = Object.fromEntries(Object.entries(before.watch ?? {}).map(([id, w]) => [id, w.hand ? w : { ...w, hand: before.hands[id]! }]));
    return {
      ...before,
      watch,
      discard: [...before.discard, ...s.flatMap((id) => before.hands[id]!)],
      hands: per(s, () => []),
      status: per(s, () => 'in' as Status),
      bust: per(s, () => null),
      skipNext: per(s, () => false),
      bonus: per(s, () => 0),
      manual: per(s, () => []),
      aon: per(s, () => false),
      points: per(s, () => 0),
      picks: {},
      bonusChoice: null,
      negPoints: {},
      minus: {},
      minusFrom: {},
      bonusBy: null,
      tally: {},
      spent: [],
      active: starter,
      starter,
      lastOut: null,
      lastBy: null,
      starterPick: null,
      round: before.round + 1,
      roundEnd: null,
      scored: false,
      notes: [],
      resolved: [],
      last: null,
    };
  }
  if (state.roundEnd) return state;

  if (action.type === 'bonusChoice') {
    const b = state.bonusChoice;
    if (!b || action.by !== b.by) return state;
    let c: RulesCore = { ...before, bonusChoice: null, bonusBy: b.by, notes: [], resolved: [], lastBy: b.by };
    if (action.to !== undefined) {
      // Give −X: to any other player, whether in, stayed, put out or bust.
      if (action.to === b.by || !c.seats.includes(action.to)) return state;
      c = { ...c, minus: { ...c.minus, [action.to]: (c.minus?.[action.to] ?? 0) + b.x }, minusFrom: { ...c.minusFrom, [action.to]: b.by } };
    } else c = { ...c, bonus: { ...c.bonus, [b.by]: b.x } };
    // Its own Undo step: back to the choice.
    return done(endRoundNow(c, 'bonus'), 'bonus', b.by);
  }
  // While the bonus choice waits, nothing else happens.
  if (state.bonusChoice) return state;

  // Tap to take (2027-01-02): part of the action that started the chain, like a choice (rule 12).
  if (action.type === 'tapDraw') {
    const p = state.pending;
    if (!p || p.kind !== 'draws' || action.by !== p.who) return state;
    const next = run({ ...before, pending: null, resolved: [], notes: [], tapGo: true }, ctx, ix);
    return { ...next, tapGo: false, last: state.last };
  }

  if (action.type === 'choose') {
    const p = state.pending;
    if (!p || p.kind === 'draws' || action.by !== p.by) return state;
    const c = applyChoice({ ...before, pending: null, resolved: [] }, p, action.player, action.card, ctx, ix);
    if (!c) return state;
    const next = c.roundEnd ? c : run(c, ctx, ix);
    // The choice is part of the action that started the chain (rule 12): keep its Undo.
    return { ...next, last: state.last };
  }

  if (state.pending) return state;
  if (action.by !== state.active) return state;
  const by = action.by;

  switch (action.type) {
    case 'draw':
      return done(run(begin(before, 'draw', by, [{ t: 'draw', who: by, forced: false }]), ctx, ix), 'draw', by);
    case 'stay': {
      // All or nothing: no staying for the rest of the round.
      if (before.aon[by]) return state;
      // The regret tracker: note the top card (an empty deck gives no verdict).
      const top = regretOn(r) ? before.deck[0] : undefined;
      const { [by]: _was, ...others } = before.watch ?? {};
      void _was;
      const watch = top ? { ...others, [by]: { card: top.id, round: before.round } } : others;
      const c = begin({ ...before, watch, lastOut: by, status: { ...before.status, [by]: 'stayed' } }, 'manual', by, []);
      return done(run(c, ctx, ix), 'stay', by);
    }
    case 'use': {
      const card = before.hands[by]!.find((x) => x.id === action.card);
      const a = card && keptAction(ix, card);
      if (!card || !a || !usable(before, ix, card)) return state;
      // Auto-resolve (2027-01-02): no valid use right now, so Use is disabled.
      if (keptBlocked(before, ctx, ctx.types, by, card.id)) return state;
      const c = begin(
        setHand(
          before,
          by,
          before.hands[by]!.filter((x) => x.id !== card.id),
        ),
        'use',
        by,
        [],
      );
      return done(run(resolveAction(c, ctx, ix, by, card), ctx, ix), 'use', by);
    }
  }

  // The FR-21 manual tools, only where the deck allows them (revision 2026-12-31).
  if (!r.allowManual) return state;
  switch (action.type) {
    case 'discard': {
      const card = before.hands[by]!.find((x) => x.id === action.card);
      if (!card) return state;
      let c = toDiscard(
        setHand(
          before,
          by,
          before.hands[by]!.filter((x) => x.id !== card.id),
        ),
        card,
      );
      c = logManual({ ...c, notes: [], resolved: [] }, by, { kind: 'discard', label: card.label });
      return done(c, 'discard', by);
    }
    case 'give': {
      const card = before.hands[by]!.find((x) => x.id === action.card);
      if (!card || action.to === by || !isIn(before, action.to)) return state;
      // Moving a Shield follows "Shields can be stolen" (2026-12-31), like Steal and Swap.
      if (!r.stealShields && isShield(ix, card)) return state;
      let c = begin(
        setHand(
          before,
          by,
          before.hands[by]!.filter((x) => x.id !== card.id),
        ),
        'give',
        by,
        [],
      );
      c = setHand(c, action.to, [...c.hands[action.to]!, card]);
      c = logManual(c, by, { kind: 'give', to: action.to, label: card.label });
      // Rule 6: it counts toward the receiver's bust at once.
      c = afterCardIn(c, ctx, ix, action.to, card, false);
      return done(c.roundEnd ? c : run(c, ctx, ix), 'give', by);
    }
    case 'deal': {
      if (!isIn(before, action.to) || action.n < 1) return state;
      // Dealt cards are a forced draw: each resolves as if drawn (rules 1, 2, 3). The dealer keeps the turn.
      const draws: Task[] = Array.from({ length: action.n }, () => ({ t: 'draw', who: action.to, forced: true }));
      const c = logManual(begin(before, 'deal', by, draws), by, { kind: 'deal', to: action.to, n: action.n });
      return done(run(c, ctx, ix), 'deal', by);
    }
    case 'putOut': {
      if (!isIn(before, action.to)) return state;
      let c = begin({ ...before, lastOut: action.to, status: { ...before.status, [action.to]: 'putOut' } }, 'manual', by, []);
      c = logManual(c, by, { kind: 'putOut', to: action.to });
      return done(run(c, ctx, ix), 'putOut', by);
    }
    case 'skip': {
      let c = logManual({ ...before, notes: [], resolved: [] }, by, { kind: 'skip' });
      c = advance(c, by);
      return done(c, 'skip', by);
    }
  }
  return state;
}

export const RULES_UNDO_LABEL: Record<RulesActionKind, string> = {
  draw: 'Undo draw',
  stay: 'Undo stay',
  use: 'Undo use',
  discard: 'Undo discard',
  give: 'Undo give',
  deal: 'Undo deal',
  putOut: 'Undo put out',
  skip: 'Undo skip',
  endRound: 'Undo end round',
  bonus: 'Undo bonus',
};
