import type { PaletteColor } from '../types';
import type { CardType } from './types';

/** FR-21 AC-3: built-in decks. Defined in code, never stored; they can be played and duplicated. */
export interface Preset {
  /** Used in routes: `/decks/preset:standard52/play`. */
  key: string;
  name: string;
  cards: CardType[];
}

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: [string, string, PaletteColor][] = [
  ['♠', 's', 'blue'],
  ['♥', 'h', 'red'],
  ['♣', 'c', 'green'],
  ['♦', 'd', 'orange'],
];

export const STANDARD_52: Preset = {
  key: 'standard52',
  name: 'Standard 52',
  cards: SUITS.flatMap(([suit, s, color]) => RANKS.map((rank) => ({ id: `std-${rank}${s}`, label: `${rank}${suit}`, color, count: 1 }))),
};

export const PRESETS: Preset[] = [STANDARD_52];

export const PRESET_PREFIX = 'preset:';
export function presetById(id: string): Preset | null {
  return id.startsWith(PRESET_PREFIX) ? (PRESETS.find((p) => p.key === id.slice(PRESET_PREFIX.length)) ?? null) : null;
}
