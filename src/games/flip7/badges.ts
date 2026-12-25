import { rankTargetGame } from '../../domain/targets';
import { ordinal } from '../../domain/placement';
import type { Projection, Standing } from './projection';

/**
 * Flip 7 pill badges (FR-8 AC-14). Rows stay in seat order; standings show as a
 * rank badge (1st with the crown, ties share a rank: 1st, 1st, 3rd). While anyone
 * is projected past their target (AC-12), the badge shows that player's short
 * status instead: "Needs 45", "12 more", "Winning" or "Leading". Busted players
 * then have no badge.
 */
export type Badge =
  | { kind: 'rank'; label: string; crown: boolean }
  | { kind: 'status'; label: string; tone: 'dark' | 'light'; crown: boolean };

/** Competition ranks by the FR-11 order (margin past own target, then total). */
export function ranks(players: { playerId: string; total: number; target: number }[]): Record<string, number> {
  return Object.fromEntries(rankTargetGame(players).rows.map((r) => [r.playerId, r.place]));
}

export function shortStatus(s: Standing | undefined): string | null {
  if (!s || s.kind === 'bust') return null;
  if (s.kind === 'leader') return 'Leading';
  if (s.win === 0) return 'Winning';
  return s.entered ? `${s.win} more` : `Needs ${s.win}`;
}

/**
 * The badge for one player. `rank` is null before any round is confirmed (no
 * standings yet). `projection` is the live AC-12 projection, or null.
 */
export function badgeFor(playerId: string, rank: number | null, projection: Projection | null): Badge | null {
  if (projection) {
    const label = shortStatus(projection.standings[playerId]);
    if (!label) return null;
    const leading = label === 'Leading';
    return { kind: 'status', label, tone: leading ? 'light' : 'dark', crown: leading };
  }
  if (rank === null) return null;
  return { kind: 'rank', label: ordinal(rank), crown: rank === 1 };
}

/** The panel strip: "12 more to beat Kylie · 11 more ties", split so only the name can truncate. */
export function stripParts(s: Standing | undefined, leaderName: string): { before: string; name?: string; after?: string } | null {
  if (!s || s.kind === 'bust') return null;
  if (s.kind === 'leader') return { before: 'Leading' };
  if (s.win === 0) return { before: 'Winning' };
  const after = s.tie === null ? undefined : s.tie === 0 ? ' · tied now' : ` · ${s.tie} more ties`;
  return { before: `${s.win} more to beat `, name: leaderName, after };
}
