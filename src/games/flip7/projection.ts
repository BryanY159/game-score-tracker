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
  const projected = rows.map((r) => ({ ...r, soFar: flip7Score(r.raw), projected: r.total + flip7Score(r.raw) }));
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

/** The short line on a player's pill: "Needs 37 to win", "11 more to win", "Winning", "Leading". */
export function pillLine(s: Standing | undefined): string | null {
  if (!s || s.kind === 'bust') return null;
  if (s.kind === 'leader') return 'Leading';
  if (s.win === 0) return 'Winning';
  return s.entered ? `${s.win} more to win` : `Needs ${s.win} to win`;
}

/** The full line in the card selector and keypad: "Jordan · 26 so far · 11 more to beat Alex · 10 more ties". */
export function headerLine(name: string, s: Standing | undefined, leaderName: string): string | null {
  if (!s || s.kind === 'bust') return null;
  if (s.kind === 'leader') return `${name} · leading`;
  const parts = [name, `${s.soFar} so far`, s.win === 0 ? 'winning' : `${s.win} more to beat ${leaderName}`];
  if (s.win > 0 && s.tie !== null) parts.push(s.tie === 0 ? 'tied now' : `${s.tie} more ties`);
  return parts.join(' · ');
}
