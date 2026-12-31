import type { BaseRecord } from '../types';
import type { DeckColor } from './palette';
import type { HandOrder } from './handOrder';
import type { ActionSpec, CardKind, DeckRules, Modifier } from './rules/model';

/** FR-21: one kind of card in a deck, e.g. "+4" in gold, 3 copies. A count of 0 keeps it listed but out of the deck. */
export interface CardType {
  id: string;
  /** 1–4 characters, e.g. "0", "−5", "+4", "×2", "½", "A♠", "Wild". */
  label: string;
  color: DeckColor;
  /** 0–99. */
  count: number;
  /** FR-22 AC-2. Missing on older decks, which means Number (`kindOf`). */
  kind?: CardKind;
  /** Number: −99 to 999. Missing means the label's number, or 0 (`pointsOf`). */
  points?: number;
  mod?: Modifier;
  action?: ActionSpec;
}

/** FR-21 AC-5: a saved custom deck. Presets (AC-3) have the same shape but aren't stored. */
export interface Deck extends BaseRecord {
  name: string;
  /** In display order. */
  cards: CardType[];
  /** AC-20. Missing on older decks, which means Draw order (`handOrderOf`). */
  handOrder?: HandOrder;
  /** FR-22. `null` or missing: no rules (the FR-21 table). */
  rules?: DeckRules | null;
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
