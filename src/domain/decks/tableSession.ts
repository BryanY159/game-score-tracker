import type { PaletteColor } from '../types';
import type { LayoutId, Rotation } from './seating';
import type { TableState } from './table';
import type { RulesState } from './rules/engine';

/** One player at the table. Guests live only here: the table writes nothing to the database. */
export interface TablePlayer {
  id: string;
  name: string;
  emoji: string;
  color: PaletteColor;
}

/**
 * FR-21 AC-18: the table is mirrored to sessionStorage on every action, so an iOS reload brings
 * it back. It's cleared when you leave. Never written to the database, backups or history.
 */
export interface TableSession {
  v: 1;
  deckId: string;
  players: TablePlayer[];
  rotations: Record<string, Rotation>;
  /** FR-21 AC-8: the table layout picked in Seats (absent: the first for the player count). */
  layout?: LayoutId;
  phase: 'seats' | 'play';
  state: TableState;
  /** FR-22: a deck with rules on plays this state instead (`state` is then unused). */
  rules?: RulesState;
  /** Who went first in the first round (Play again: the next player goes first, FR-12 AC-3). */
  firstStarter?: string;
  /** When play started, for the saved game's length (FR-22 AC-9). */
  startedAt?: number;
}

export const SESSION_KEY = 'game-night:table';

export function loadSession(deckId: string, store: Storage = sessionStorage): TableSession | null {
  try {
    const raw = store.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as TableSession;
    return s.v === 1 && s.deckId === deckId ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: TableSession, store: Storage = sessionStorage) {
  try {
    store.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // Storage full or disabled: play goes on, only the reload copy is lost.
  }
}

export function clearSession(store: Storage = sessionStorage) {
  try {
    store.removeItem(SESSION_KEY);
  } catch {
    /* nothing to clear */
  }
}
