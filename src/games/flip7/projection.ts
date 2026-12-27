import { flip7Score, isEntered, type Flip7Raw } from './scoring';

/**
 * FR-8 AC-12: live "more to win". Each player's projected total is their total
 * before this round plus what's entered for them now. Once anyone is projected
 * at or past their own target, the projected leader is picked by the FR-11 rule
 * (largest margin past own target, then higher total), and everyone else is
 * told how many more round points they need to beat that leader.
 */
export interface ProjectionRow {
  playerId: string;
  name: string;
  /** Total before this round. */
  total: number;
  target: number;
  raw: Flip7Raw;
  /** This round's points (round-level, FR-8 AC-15); defaults to the entry's own Classic score. */
  points?: number;
}

export type Standing =
  | { kind: 'leader' }
  | { kind: 'bust' }
  | { kind: 'chasing'; soFar: number; entered: boolean; win: number; tie: number | null };

export interface Projection {
  leaderId: string;
  leaderName: string;
  standings: Record<string, Standing>;
}

interface Score {
  total: number;
  target: number;
}

/** FR-11 AC-1 order: larger margin past own target first, then the higher total. */
const better = (a: Score, b: Score) => b.total - b.target - (a.total - a.target) || b.total - a.total;

/**
 * Round points `me` still needs to beat `leader` (both projected), and to tie, if a tie is possible.
 * With x more points, me's margin and total both rise by x. At equal margins the higher target
 * means the higher total, so: my target higher → matching the margin wins; lower → one more;
 * equal → matching the margin ties (FR-11 AC-4: play another round), one more wins.
 */
export function neededToBeat(me: Score, leader: Score): { win: number; tie: number | null } {
  const gap = leader.total - leader.target - (me.total - me.target);
  if (me.target > leader.target) return { win: gap, tie: null };
  if (me.target < leader.target) return { win: gap + 1, tie: null };
  return { win: gap + 1, tie: gap >= 0 ? gap : null };
}

export function projectRound(rows: ProjectionRow[]): Projection | null {
  const projected = rows.map((r) => {
    const pts = r.points ?? flip7Score(r.raw);
    return { ...r, soFar: pts, projected: r.total + pts };
  });
  if (!projected.some((p) => p.projected >= p.target)) return null;
  // Ties at the top keep seat order, so the leader doesn't flicker.
  const leader = [...projected].sort((a, b) => better({ total: a.projected, target: a.target }, { total: b.projected, target: b.target }))[0]!;
  const standings: Record<string, Standing> = {};
  for (const p of projected) {
    if (p.raw.bust) standings[p.playerId] = { kind: 'bust' };
    else if (p.playerId === leader.playerId) standings[p.playerId] = { kind: 'leader' };
    else {
      const need = neededToBeat({ total: p.projected, target: p.target }, { total: leader.projected, target: leader.target });
      standings[p.playerId] = { kind: 'chasing', soFar: p.soFar, entered: isEntered(p.raw), win: Math.max(0, need.win), tie: need.tie };
    }
  }
  return { leaderId: leader.playerId, leaderName: leader.name, standings };
}

/**
 * FR-8 AC-17: each player's projected total, the banked total (confirmed rounds)
 * plus this round's round-level points as entered now (cards, modifiers, Gift Card,
 * ÷2 and minus cards, the Flip 7 bonus and any Brutal −15 received). A bust adds 0,
 * or its minus cards in Brutal Mode. Nothing entered adds nothing.
 */
export function projectedTotals(banked: Record<string, number>, points: Record<string, number>, ids: string[]): Record<string, number> {
  return Object.fromEntries(ids.map((id) => [id, (banked[id] ?? 0) + (points[id] ?? 0)]));
}
