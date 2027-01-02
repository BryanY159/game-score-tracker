import type { LineupEntry, MatchBundle } from '../db/repos/matches';
import type { LayoutId, Rotation } from '../domain/decks/seating';
import type { TablePlayer } from '../domain/decks/tableSession';
import type { PaletteColor } from '../domain/types';
import { rulesOf } from './flip7/scoring';
import { deckSettings } from './deck';
import { getGame } from './registry';

/**
 * FR-12 AC-3 (2027-01-02): Play again starts the next game at once with the same players, seat
 * order and options, and the next player in order goes first. Change setup keeps today's pre-filled
 * setup (same first player). Players deleted since are skipped; guests reuse their guest profiles.
 */

/** Seat order, with the first seat moved to the end: the next player in order goes first. */
export function nextFirst<T>(seats: readonly T[]): T[] {
  return seats.length < 2 ? [...seats] : [...seats.slice(1), seats[0]!];
}

/** The seats still playable (their profile not deleted), in seat order. */
const live = (b: MatchBundle) => b.seats.filter((s) => s.player.deletedAt === null);

/** The new game's lineup for Play again, or null when too few players are left (then: Change setup). */
export function playAgainLineup(b: MatchBundle): LineupEntry[] | null {
  const game = getGame(b.match.gameKey);
  const seats = live(b);
  if (!game || seats.length < game.minPlayers) return null;
  return nextFirst(seats).map((s) => ({
    playerId: s.player.id,
    emoji: s.player.emoji,
    color: s.mp.color,
    target: game.defaultTarget === null ? null : (s.mp.target ?? game.defaultTarget),
  }));
}

/** The options a new game starts with: Flip 7's edition and Brutal Mode; none for the other games. */
export function playAgainSettings(b: MatchBundle): Record<string, unknown> {
  if (b.match.gameKey !== 'flip7') return {};
  const r = rulesOf(b.match.settings);
  return r.edition === 'vengeance' ? { edition: r.edition, brutal: r.brutal } : { edition: r.edition };
}

/** FR-22 AC-9: what a table game keeps for the next one: the layout, and each seat's rotation. */
export interface TableSnapshot {
  layout?: LayoutId;
  /** By seat (the saved seat order). */
  rotations?: Rotation[];
  /** The seat that went first in the game's first round. */
  firstSeat?: number;
}

export interface TableReplay {
  players: TablePlayer[];
  /** Who goes first: the next seat for Play again, the same seat for Change setup. */
  starter: string;
  layout?: LayoutId;
  rotations?: Record<string, Rotation>;
}

/**
 * A finished table game's players (saved ids; guests as their guest profiles), in seat order, with
 * its layout and rotations. `next`: the seat after the game's first player goes first.
 */
export function tableReplay(b: MatchBundle, next: boolean): TableReplay | null {
  const seats = b.seats;
  const keep = seats.map((s, i) => ({ s, i })).filter(({ s }) => s.player.deletedAt === null);
  if (keep.length === 0) return null;
  const snap = deckSettings(b.match).table ?? {};
  const players: TablePlayer[] = keep.map(({ s }) => ({ id: s.player.id, name: s.player.name, emoji: s.player.emoji, color: s.mp.color as PaletteColor }));
  const first = snap.firstSeat ?? 0;
  // The first kept seat at or after the wanted one (a deleted player's turn passes on).
  const want = next ? (first + 1) % seats.length : first;
  const at = keep.find(({ i }) => i >= want) ?? keep[0]!;
  // Rotations only carry over when every seat is still there (the layout depends on the count).
  const whole = keep.length === seats.length;
  const rotations = whole && snap.rotations?.length === seats.length ? Object.fromEntries(keep.map(({ s, i }) => [s.player.id, snap.rotations![i]!])) : undefined;
  return { players, starter: at.s.player.id, layout: whole ? snap.layout : undefined, rotations };
}
