import type { Match, MatchPlayer, Player, Round, Settings, TurnLog } from '../types';
import type { Deck } from '../decks/types';

/**
 * Bump when the export layout changes; restore refuses files from a newer app.
 * v2 (2026-12-31): adds `decks` (FR-21). A v1 file reads as having no decks.
 * v3 (2026-12-31): decks may carry card kinds, hand order and rules (FR-22). Older decks read with
 * the defaults: Number cards, Draw order, no rules.
 */
export const SCHEMA_VERSION = 3;
export const APP_ID = 'game-score-tracker';

export interface BackupTables {
  players: Player[];
  matches: Match[];
  matchPlayers: MatchPlayer[];
  rounds: Round[];
  turnLogs: TurnLog[];
  settings: Settings[];
  decks: Deck[];
}

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: number;
  tables: BackupTables;
}

export const TABLE_NAMES = ['players', 'matches', 'matchPlayers', 'rounds', 'turnLogs', 'settings', 'decks'] as const;
/** Tables added after v1, with the version that added them: older files get them empty. */
const ADDED_IN: Partial<Record<(typeof TABLE_NAMES)[number], number>> = { decks: 2 };

export class BackupFormatError extends Error {}

/** Checks a parsed file before anything is changed (FR-15 AC-2). */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupFormatError("This file isn't a backup from this app.");
  }
  const d = data as Partial<BackupFile>;
  if (!d || typeof d !== 'object' || d.app !== APP_ID || typeof d.schemaVersion !== 'number' || !d.tables) {
    throw new BackupFormatError("This file isn't a backup from this app.");
  }
  if (d.schemaVersion > SCHEMA_VERSION) {
    throw new BackupFormatError('This backup is from a newer version of the app. Update the app, then try again.');
  }
  for (const name of TABLE_NAMES) {
    const tables = d.tables as unknown as Record<string, unknown>;
    if (tables[name] === undefined && d.schemaVersion < (ADDED_IN[name] ?? 1)) tables[name] = [];
    const rows = tables[name];
    if (!Array.isArray(rows)) throw new BackupFormatError(`The backup is missing ${name}.`);
    for (const r of rows as Record<string, unknown>[]) {
      if (!r || typeof r.id !== 'string' || typeof r.createdAt !== 'number' || typeof r.updatedAt !== 'number') {
        throw new BackupFormatError('The backup is damaged: a record is missing its id or dates.');
      }
    }
  }
  // Decks are restored as they were; reads fill in what older ones leave out (`normalizeDeck`).
  return d as BackupFile;
}

/** Counts shown before a restore (and later a merge). */
export function summarize(tables: BackupTables): { games: number; players: number } {
  return {
    games: tables.matches.filter((m) => m.status === 'finished' && m.deletedAt === null).length,
    players: tables.players.filter((p) => !p.isGuest && p.deletedAt === null).length,
  };
}

export function backupFileName(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  // ".backup.json" is git-ignored, so a backup can't be committed by accident (R-10).
  return `game-scores-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.backup.json`;
}
