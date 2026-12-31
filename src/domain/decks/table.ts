import { toCards } from './build';
import { nextSeed, seeded, shuffle } from './shuffle';
import type { Card, CardType } from './types';

/**
 * FR-21 AC-10 to AC-17: the table, with no game rules. It deals, tracks whose turn it is and who is
 * out, and undoes the last action. Pure and JSON-safe, so it can be mirrored to sessionStorage
 * (AC-18) and replayed in tests (the state carries its own shuffle seed).
 */
export interface TableCore {
  /** Player ids, clockwise. */
  seats: string[];
  /** `deck[0]` is the top card. */
  deck: Card[];
  /** Newest last. */
  discard: Card[];
  /** Each hand in draw order. */
  hands: Record<string, Card[]>;
  out: Record<string, boolean>;
  /** Whose turn it is; null once everyone is out (AC-16). */
  active: string | null;
  /** Who started this round (AC-10). */
  starter: string;
  round: number;
  seed: number;
  /** The last player to go out this round (missing in older sessions). */
  lastOut?: string | null;
  /** The group's pick for the next round's starter (the Starts chip, AC-16); null is the default. */
  starterPick?: string | null;
}

export type ActionKind = 'draw' | 'out' | 'discard' | 'give' | 'deal' | 'putOut' | 'skip' | 'endRound';

/** The last action, with the state before it: Undo restores that exactly (AC-15, one step). */
export interface LastAction {
  kind: ActionKind;
  /** Who acted (null for End round). Their area shows the Undo button. */
  by: string | null;
  /** Give, deal and put out: who it was done to. */
  to?: string;
  /** Deal: how many cards actually went. */
  n?: number;
  /** The discard pile was shuffled back into the deck during this action (AC-17). */
  reshuffled?: boolean;
  before: TableCore;
}

export interface TableState extends TableCore {
  last: LastAction | null;
}

export type TableAction =
  | { type: 'draw'; by: string }
  | { type: 'goOut'; by: string }
  | { type: 'discard'; by: string; card: string }
  | { type: 'give'; by: string; card: string; to: string }
  | { type: 'deal'; by: string; n: 1 | 2 | 3; to: string }
  | { type: 'putOut'; by: string; to: string }
  | { type: 'skip'; by: string }
  | { type: 'endRound' }
  | { type: 'setStarter'; id: string }
  | { type: 'undo' };

export const UNDO_LABEL: Record<ActionKind, string> = {
  draw: 'Undo draw',
  out: 'Undo out',
  discard: 'Undo discard',
  give: 'Undo give',
  deal: 'Undo deal',
  putOut: 'Undo put out',
  skip: 'Undo skip',
  endRound: 'Undo end round',
};

/** AC-11: a second tap within 500 ms is ignored. */
export const TAP_GAP_MS = 500;
export function acceptTap(lastAt: number | null, now: number): boolean {
  return lastAt === null || now - lastAt >= TAP_GAP_MS;
}

export function startTable(types: readonly CardType[], seats: string[], starter: string, seed: number): TableState {
  const rng = seeded(seed);
  const deck = shuffle(toCards(types), rng);
  return {
    seats,
    deck,
    discard: [],
    hands: Object.fromEntries(seats.map((id) => [id, []])),
    out: Object.fromEntries(seats.map((id) => [id, false])),
    active: starter,
    starter,
    round: 1,
    seed: nextSeed(rng),
    last: null,
  };
}

/** The next player clockwise after `from` who isn't out (may be `from` itself); null if everyone is out. */
export function nextIn(core: Pick<TableCore, 'seats' | 'out'>, from: string): string | null {
  const i = core.seats.indexOf(from);
  for (let k = 1; k <= core.seats.length; k++) {
    const id = core.seats[(i + k) % core.seats.length]!;
    if (!core.out[id]) return id;
  }
  return null;
}

/** The seat after `id` in turn order. */
export const seatAfter = (seats: readonly string[], id: string): string => seats[(seats.indexOf(id) + 1) % seats.length]!;
/**
 * AC-10: the next round's starter: the group's pick (the Starts chip), else the player after the
 * last one to go out; with no one recorded (an older session), the player after this round's starter.
 */
export const nextStarter = (c: Pick<TableCore, 'seats' | 'starter' | 'lastOut' | 'starterPick'>): string =>
  c.starterPick && c.seats.includes(c.starterPick) ? c.starterPick : seatAfter(c.seats, c.lastOut && c.seats.includes(c.lastOut) ? c.lastOut : c.starter);

export const everyoneOut = (s: TableCore): boolean => s.seats.every((id) => s.out[id]);
/** Who can receive a give, a deal or be put out: anyone who isn't out. */
export const canTarget = (s: TableCore, id: string): boolean => s.seats.includes(id) && !s.out[id];
/** No cards to draw or deal, even after a reshuffle (AC-17 "No cards left"). */
export const noCardsLeft = (s: TableCore): boolean => s.deck.length === 0 && s.discard.length === 0;

function core(s: TableState): TableCore {
  const { last: _last, ...rest } = s;
  void _last;
  return rest;
}

/** Takes the top card, first shuffling the discard pile back in if the deck is empty. Shared with FR-22 rules. */
export function takeTop<C extends Pick<TableCore, 'deck' | 'discard' | 'seed'>>(c: C): { c: C; card: Card | null; reshuffled: boolean } {
  let next = c;
  let reshuffled = false;
  if (!next.deck.length && next.discard.length) {
    const rng = seeded(next.seed);
    next = { ...next, deck: shuffle(next.discard, rng), discard: [], seed: nextSeed(rng) };
    reshuffled = true;
  }
  const [card, ...rest] = next.deck;
  if (!card) return { c: next, card: null, reshuffled };
  return { c: { ...next, deck: rest }, card, reshuffled };
}

const withHand = (c: TableCore, id: string, hand: Card[]): TableCore => ({ ...c, hands: { ...c.hands, [id]: hand } });

export function table(state: TableState, action: TableAction): TableState {
  if (action.type === 'undo') return state.last ? { ...state.last.before, last: null } : state;
  // AC-16: tapping the Starts chip picks the next round's starter; it isn't an action to undo.
  if (action.type === 'setStarter') return everyoneOut(state) && state.seats.includes(action.id) ? { ...state, starterPick: action.id } : state;
  const before = core(state);
  const done = (c: TableCore, last: Omit<LastAction, 'before'>): TableState => ({ ...c, last: { ...last, before } });
  // Every action but End round is the active player's (AC-11 to AC-14).
  if (action.type !== 'endRound' && action.by !== state.active) return state;

  switch (action.type) {
    case 'draw': {
      const t = takeTop(before);
      if (!t.card) return state;
      const c = withHand(t.c, action.by, [...t.c.hands[action.by]!, t.card]);
      return done({ ...c, active: nextIn(c, action.by) }, { kind: 'draw', by: action.by, reshuffled: t.reshuffled || undefined });
    }
    case 'goOut': {
      const c = { ...before, out: { ...before.out, [action.by]: true }, lastOut: action.by };
      return done({ ...c, active: nextIn(c, action.by) }, { kind: 'out', by: action.by });
    }
    case 'discard': {
      const hand = before.hands[action.by]!;
      const card = hand.find((x) => x.id === action.card);
      if (!card) return state;
      const c = withHand(before, action.by, hand.filter((x) => x.id !== action.card));
      return done({ ...c, discard: [...c.discard, card] }, { kind: 'discard', by: action.by });
    }
    case 'give': {
      if (action.to === action.by || !canTarget(before, action.to)) return state;
      const hand = before.hands[action.by]!;
      const card = hand.find((x) => x.id === action.card);
      if (!card) return state;
      let c = withHand(before, action.by, hand.filter((x) => x.id !== action.card));
      c = withHand(c, action.to, [...c.hands[action.to]!, card]);
      return done(c, { kind: 'give', by: action.by, to: action.to });
    }
    case 'deal': {
      // Out of turn: the active player keeps the turn (AC-14).
      if (!canTarget(before, action.to)) return state;
      let c = before;
      let dealt = 0;
      let reshuffled = false;
      for (let k = 0; k < action.n; k++) {
        const t = takeTop(c);
        reshuffled ||= t.reshuffled;
        c = t.c;
        if (!t.card) break;
        c = withHand(c, action.to, [...c.hands[action.to]!, t.card]);
        dealt++;
      }
      if (!dealt) return state;
      return done(c, { kind: 'deal', by: action.by, to: action.to, n: dealt, reshuffled: reshuffled || undefined });
    }
    case 'putOut': {
      if (!canTarget(before, action.to)) return state;
      const c = { ...before, out: { ...before.out, [action.to]: true }, lastOut: action.to };
      const active = action.to === before.active ? nextIn(c, action.to) : before.active;
      return done({ ...c, active }, { kind: 'putOut', by: action.by, to: action.to });
    }
    case 'skip':
      return done({ ...before, active: nextIn(before, action.by) }, { kind: 'skip', by: action.by });
    case 'endRound': {
      // Never automatic: only once everyone is out (AC-16).
      if (!everyoneOut(before)) return state;
      const discard = [...before.discard, ...before.seats.flatMap((id) => before.hands[id]!)];
      const starter = nextStarter(before);
      return done(
        {
          ...before,
          discard,
          hands: Object.fromEntries(before.seats.map((id) => [id, []])),
          out: Object.fromEntries(before.seats.map((id) => [id, false])),
          active: starter,
          starter,
          round: before.round + 1,
          lastOut: null,
          starterPick: null,
        },
        { kind: 'endRound', by: null },
      );
    }
  }
}
