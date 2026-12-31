import type { BaseRecord } from '../types';
import type { DeckColor } from './palette';

/** FR-21: one kind of card in a deck, e.g. "+4" in gold, 3 copies. A count of 0 keeps it listed but out of the deck. */
export interface CardType {
  id: string;
  /** 1–4 characters, e.g. "0", "−5", "+4", "×2", "½", "A♠", "Wild". */
  label: string;
  color: DeckColor;
  /** 0–99. */
  count: number;
}

/** FR-21 AC-5: a saved custom deck. Presets (AC-3) have the same shape but aren't stored. */
export interface Deck extends BaseRecord {
  name: string;
  /** In display order. */
  cards: CardType[];
}

/** One physical card while playing: which type it is, plus a unique id for this copy. */
export interface Card {
  /** Unique within a shuffled deck, e.g. "<typeId>#2". */
  id: string;
  label: string;
  color: DeckColor;
}

export const MAX_LABEL = 4;
export const MAX_COUNT = 99;
export const MAX_CARDS = 500;
export const MAX_NAME = 30;
