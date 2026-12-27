import { rankTargetGame } from '../../domain/targets';
import { hasFlip7, roundScores, type Flip7Choice, type Flip7Raw, type Flip7Rules } from './scoring';

/**
 * FR-8 AC-16 (changed 2026-12-27): Brutal Mode's Flip 7 choice is made at Confirm round,
 * on a sheet that previews the standings after this round for each option.
 */

/** Players whose Brutal Flip 7 still needs a choice, in seat order. */
export function pendingChoices(ids: string[], raws: Record<string, Flip7Raw>, rules: Flip7Rules): string[] {
  if (!(rules.edition === 'vengeance' && rules.brutal)) return [];
  return ids.filter((id) => isPending(raws[id]!, rules));
}

export function isPending(raw: Flip7Raw, rules: Flip7Rules): boolean {
  return rules.edition === 'vengeance' && rules.brutal && raw.mode === 'cards' && hasFlip7(raw) && !raw.flip7Choice;
}

export interface StandingRow {
  playerId: string;
  total: number;
  target: number;
  place: number;
  /** +15 for whoever gains from the option, −15 for whoever loses, else 0. */
  delta: number;
}

export interface ChoiceContext {
  ids: string[];
  /** Totals from the other confirmed rounds. */
  banked: Record<string, number>;
  targets: Record<string, number>;
  /** This round's entries; other players' choices already made are included. */
  raws: Record<string, Flip7Raw>;
  rules: Flip7Rules;
}

const totalsWith = (c: ChoiceContext, raws: Record<string, Flip7Raw>) => {
  const pts = roundScores(c.ids.map((id) => ({ playerId: id, raw: raws[id]! })), c.rules);
  return Object.fromEntries(c.ids.map((id) => [id, (c.banked[id] ?? 0) + pts[id]!]));
};

/** The round's entries with `flipper`'s choice applied (null: still pending). */
export function withChoice(raws: Record<string, Flip7Raw>, flipper: string, choice: Flip7Choice | null): Record<string, Flip7Raw> {
  return { ...raws, [flipper]: { ...raws[flipper]!, flip7Choice: choice ?? undefined } };
}

/** Everyone as they'd stand after this round with the option applied, in FR-11 order. */
export function standingsAfter(c: ChoiceContext, flipper: string, choice: Flip7Choice | null): StandingRow[] {
  const before = totalsWith(c, withChoice(c.raws, flipper, null));
  const after = totalsWith(c, withChoice(c.raws, flipper, choice));
  return rankTargetGame(c.ids.map((id) => ({ playerId: id, total: after[id]!, target: c.targets[id]! }))).rows.map((r) => ({
    playerId: r.playerId,
    total: r.total,
    target: r.target,
    place: r.place,
    delta: after[r.playerId]! - before[r.playerId]!,
  }));
}

/** The −15 options: everyone else by projected total (no bonus or penalty yet), highest first; seat order breaks ties. */
export function penaltyOrder(c: ChoiceContext, flipper: string): string[] {
  const t = totalsWith(c, withChoice(c.raws, flipper, null));
  return c.ids.filter((id) => id !== flipper).sort((a, b) => t[b]! - t[a]! || c.ids.indexOf(a) - c.ids.indexOf(b));
}

export type ChoiceStatus = { kind: 'ends'; winnerId: string } | { kind: 'tie' } | { kind: 'continues'; target: number | null };

/** FR-11: does the game end after this round, and who wins? */
export function statusAfter(rows: StandingRow[]): ChoiceStatus {
  if (!rows.some((r) => r.total >= r.target)) {
    const targets = new Set(rows.map((r) => r.target));
    return { kind: 'continues', target: targets.size === 1 ? rows[0]!.target : null };
  }
  const ranking = rankTargetGame(rows);
  if (ranking.unresolvedTie.length) return { kind: 'tie' };
  return { kind: 'ends', winnerId: ranking.rows[0]!.playerId };
}

export function statusText(s: ChoiceStatus, flipper: string, nameOf: (id: string) => string): string {
  if (s.kind === 'tie') return 'Tie · play another round';
  if (s.kind === 'continues') return `Game continues · no one reaches ${s.target === null ? 'their target' : s.target}`;
  return `Game ends · ${s.winnerId === flipper ? 'you win' : `${nameOf(s.winnerId)} wins`}`;
}

/** The Rounds editor's choice sheet: totals from the other confirmed rounds, and each player's target. */
export function editorStandings(seats: { player: { id: string }; mp: { target?: number | null } }[], rounds: { id: string; confirmed: boolean; entries: { playerId: string; score: number }[] }[], editing: { id: string }, defaultTarget: number) {
  const banked: Record<string, number> = {};
  for (const r of rounds) if (r.confirmed && r.id !== editing.id) for (const e of r.entries) banked[e.playerId] = (banked[e.playerId] ?? 0) + e.score;
  const targets = Object.fromEntries(seats.map((s) => [s.player.id, s.mp.target ?? defaultTarget]));
  return { banked, targets };
}
