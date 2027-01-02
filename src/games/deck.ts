import type { MatchBundle } from '../db/repos/matches';
import type { GameDefinition, Match } from '../domain/types';
import { PALETTE } from '../domain/colors';
import { DEFAULT_RULES, type DeckRules } from '../domain/decks/rules/model';
import { placements } from '../domain/decks/rules/scoring';
import type { ManualEntry } from '../domain/decks/rules/engine';
import { num } from '../domain/targets';
import type { Outcome } from './outcome';
import type { TableSnapshot } from './playAgain';
import { sumTally, type RegretTally } from '../domain/decks/rules/regret';

/** FR-22 AC-9: a deck game's snapshot, so later edits to the deck don't change it. */
export interface DeckSettings {
  deckId: string;
  deckName: string;
  rules: DeckRules;
  /** 2027-01-02: the table's layout, rotations and first seat, kept for Play again (FR-12 AC-3). */
  table?: TableSnapshot;
}

export function deckSettings(m: Pick<Match, 'settings'>): DeckSettings {
  const s = m.settings as Partial<DeckSettings>;
  return { deckId: s.deckId ?? '', deckName: s.deckName ?? 'Deck', rules: { ...DEFAULT_RULES, ...(s.rules ?? {}) }, ...(s.table ? { table: s.table } : {}) };
}

/** A game definition made from the snapshot. Never listed in the game picker. */
export function deckGame(m: Pick<Match, 'settings'>): GameDefinition {
  const { deckName, rules } = deckSettings(m);
  return {
    key: 'deck',
    name: deckName,
    tagline: 'Deck rules',
    template: 'rounds',
    minPlayers: 2,
    maxPlayers: 4,
    defaultTarget: rules.end.kind === 'target' ? rules.end.n : null,
    pieceColors: PALETTE,
    tieBreakers: [],
    available: false,
  };
}

/** The `raw` saved with each player's round (AC-9). */
export interface DeckRoundRaw {
  numbers: number;
  plus: number;
  times: number;
  bonus: number;
  bust: { kind: string; label?: string; n?: number } | null;
  status: string;
  manual: ManualEntry[];
  /** The regret tracker's verdicts revealed that round (2027-01-02). */
  regret?: RegretTally;
}

/** Totals from the confirmed rounds; the winner rule from the snapshot. A tie for first is a shared win. */
export function deckOutcome(b: MatchBundle): Outcome {
  const { rules } = deckSettings(b.match);
  const confirmed = b.rounds.filter((r) => r.confirmed).sort((x, y) => x.number - y.number);
  const totals = Object.fromEntries(b.seats.map((s) => [s.player.id, 0]));
  const busts = Object.fromEntries(b.seats.map((s) => [s.player.id, 0]));
  const regret: Record<string, RegretTally> = {};
  for (const r of confirmed)
    for (const e of r.entries) {
      if (!(e.playerId in totals)) continue;
      totals[e.playerId]! += e.score;
      if (e.flags.includes('bust')) busts[e.playerId]!++;
      const t = (e.raw as Partial<DeckRoundRaw> | undefined)?.regret;
      if (t) regret[e.playerId] = sumTally(regret[e.playerId], t);
    }
  const place = placements(rules, totals);
  const rows = [...b.seats]
    .sort((x, y) => place[x.player.id]! - place[y.player.id]! || x.mp.seatOrder - y.mp.seatOrder)
    .map((seat) => ({ seat, place: place[seat.player.id]!, isWinner: place[seat.player.id] === 1, value: num(totals[seat.player.id]!) }));
  const lead = rows[0];
  const last = confirmed.at(-1);
  return {
    complete: true,
    endedAt: b.match.endedAt ?? last?.updatedAt ?? null,
    endedEarly: b.match.endedEarly,
    subtitle: lead ? `${num(totals[lead.seat.player.id]!)} points · ${rules.winner === 'low' ? 'lowest' : 'highest'} wins` : '',
    rows,
    tie: [],
    roundCount: confirmed.length,
    results: rows.map((r) => ({
      matchPlayerId: r.seat.mp.id,
      placement: r.place,
      finalScore: totals[r.seat.player.id]!,
      marginPastTarget: null,
      isWinner: r.isWinner,
      details: { busts: busts[r.seat.player.id]!, ...(regret[r.seat.player.id] ? { regret: regret[r.seat.player.id] } : {}) },
    })),
  };
}

/** "Manual: Gave 7 to Bo" (AC-9), for MatchDetail. */
export function manualLine(m: ManualEntry, name: (id: string) => string): string {
  const to = m.to ? name(m.to) : '';
  switch (m.kind) {
    case 'discard':
      return `Discarded ${m.label ?? 'a card'}`;
    case 'give':
      return `Gave ${m.label ?? 'a card'} to ${to}`;
    case 'deal':
      return `Dealt ${m.n ?? 1} to ${to}`;
    case 'putOut':
      return `Put ${to} out`;
    case 'skip':
      return 'Skipped';
  }
}
