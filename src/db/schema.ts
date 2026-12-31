import Dexie, { type EntityTable } from 'dexie';
import type { Match, MatchPlayer, Player, Round, Settings, TurnLog } from '../domain/types';
import type { BackupFile } from '../domain/backup/format';
import type { Deck } from '../domain/decks/types';

export interface StoredBackup {
  id: string;
  createdAt: number;
  /** Why it was made, e.g. "Before merging a file". */
  reason: string;
  file: BackupFile;
}

export const DB_NAME = 'game-score-tracker';

export class ScoreDb extends Dexie {
  players!: EntityTable<Player, 'id'>;
  matches!: EntityTable<Match, 'id'>;
  matchPlayers!: EntityTable<MatchPlayer, 'id'>;
  rounds!: EntityTable<Round, 'id'>;
  turnLogs!: EntityTable<TurnLog, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  /** FR-21 custom decks. Exported and merged like players. */
  decks!: EntityTable<Deck, 'id'>;
  /** Automatic backups made before a merge (FR-16 AC-3). This device only; not exported. */
  backups!: EntityTable<StoredBackup, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      players: 'id, name, updatedAt',
      matches: 'id, gameKey, status, startedAt, updatedAt',
      matchPlayers: 'id, matchId, playerId, updatedAt',
      rounds: 'id, matchId, [matchId+number], updatedAt',
      turnLogs: 'id, matchId, updatedAt',
      settings: 'id',
    });
    // v2 (M11): automatic backups before a merge. Existing data is untouched.
    this.version(2).stores({ backups: 'id, createdAt' });
    // v3 (M15, 2026-12-31): custom decks (FR-21). Existing data is untouched.
    this.version(3).stores({ decks: 'id, updatedAt' });
  }
}

export const TABLES = ['players', 'matches', 'matchPlayers', 'rounds', 'turnLogs', 'settings', 'decks'] as const;

export const db = new ScoreDb();
