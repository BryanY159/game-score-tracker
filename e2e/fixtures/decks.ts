import type { CardType, Deck } from '../../src/domain/decks/types';
import { DECK_COLORS, type DeckColor } from '../../src/domain/decks/palette';

/** Synthetic decks only (CLAUDE.md). Generic number and symbol cards, based on no commercial game. */
const T = Date.UTC(2026, 11, 1);
let n = 0;
const typeId = () => `t-${++n}`;
export const ct = (label: string, color: DeckColor, count = 1): CardType => ({ id: typeId(), label, color, count });
export function deck(id: string, name: string, cards: CardType[]): Deck {
  return { id, name, cards, createdAt: T, updatedAt: T, deletedAt: null };
}

/** 0–9 in two colors plus a few symbol cards with 3–4 character labels. 26 cards. */
export const NUMBERS = deck('00000000-0000-4000-9000-000000000001', 'Numbers and symbols', [
  ...Array.from({ length: 10 }, (_, i) => ct(String(i), i % 2 ? 'blue' : 'teal', 2)),
  ct('Wild', 'purple', 2),
  ct('−10', 'red'),
  ct('+12', 'gold'),
  ct('×2', 'orange', 2),
]);
/** A small deck that forces a reshuffle quickly (table tests). */
export const TINY = deck('00000000-0000-4000-9000-000000000002', 'Tiny', [ct('A', 'red'), ct('B', 'blue'), ct('C', 'green'), ct('D', 'gold')]);
/** 495 cards: the editor is 5 short of the 500 cap. */
export const NEAR_CAP = deck('00000000-0000-4000-9000-000000000003', 'Almost full', [ct('1', 'red', 99), ct('2', 'blue', 99), ct('3', 'green', 99), ct('4', 'gold', 99), ct('5', 'pink', 99)]);

/** One card in every deck palette color (§6), with 1–4 character labels, to check label contrast. */
export const RAINBOW = deck('00000000-0000-4000-9000-000000000004', 'Every color', DECK_COLORS.map((c, i) => ct(['1', '−12', '+7', 'Wild'][i % 4]!, c)));

export const DECKS = { decks: [NUMBERS, TINY] };
