import type { Player } from './types';

/**
 * FR-2 AC-5, FR-3 AC-7: "regular players first". Tune these two in one place.
 * - RECENT_WINDOW_HOURS: anyone who finished a game this recently goes first.
 * - HALF_LIFE_DAYS: each finished game adds 0.5 ^ (days since it / HALF_LIFE_DAYS)
 *   to a player's score, so it counts 1 when new and ½ after this many days.
 */
export const RECENT_WINDOW_HOURS = 72;
export const HALF_LIFE_DAYS = 180;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** One player's seat in one finished game, at the game's end time. */
export interface Play {
  playerId: string;
  endedAt: number;
}

const byName = (a: Player, b: Player) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/**
 * Orders players: (1) played in the last RECENT_WINDOW_HOURS, by total games then most
 * recent; (2) everyone else with games, by the decayed score, then total games, then A–Z;
 * (3) no finished games, A–Z. Linear in the number of plays, so 500+ games stay fast.
 */
export function frequentOrder(players: Player[], plays: Play[], now: number): Player[] {
  const stats = new Map<string, { games: number; last: number; score: number }>();
  for (const p of plays) {
    const s = stats.get(p.playerId) ?? { games: 0, last: -Infinity, score: 0 };
    s.games += 1;
    s.last = Math.max(s.last, p.endedAt);
    s.score += 0.5 ** (Math.max(0, now - p.endedAt) / DAY / HALF_LIFE_DAYS);
    stats.set(p.playerId, s);
  }
  const recentSince = now - RECENT_WINDOW_HOURS * HOUR;
  const recent: Player[] = [];
  const regular: Player[] = [];
  const none: Player[] = [];
  for (const p of players) {
    const s = stats.get(p.id);
    if (!s) none.push(p);
    else if (s.last >= recentSince) recent.push(p);
    else regular.push(p);
  }
  const st = (p: Player) => stats.get(p.id)!;
  recent.sort((a, b) => st(b).games - st(a).games || st(b).last - st(a).last || byName(a, b));
  // Scores within a hair of each other count as tied (floating point), so the tie-breaks apply.
  const byScore = (a: Player, b: Player) => (Math.abs(st(b).score - st(a).score) < 1e-9 ? 0 : st(b).score - st(a).score);
  regular.sort((a, b) => byScore(a, b) || st(b).games - st(a).games || byName(a, b));
  none.sort(byName);
  return [...recent, ...regular, ...none];
}
