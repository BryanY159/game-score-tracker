/**
 * Deck card palette (spec §6, 2026-12-31): 10 hues in a lighter and a darker shade, plus
 * 4 neutrals. Separate from the player palette. The 8 player-palette keys keep their exact
 * colors, so older decks look the same.
 */
export type DeckColor =
  | 'redLight'
  | 'red'
  | 'orangeLight'
  | 'orange'
  | 'gold'
  | 'goldDark'
  | 'limeLight'
  | 'lime'
  | 'greenLight'
  | 'green'
  | 'tealLight'
  | 'teal'
  | 'skyLight'
  | 'sky'
  | 'blueLight'
  | 'blue'
  | 'purpleLight'
  | 'purple'
  | 'pinkLight'
  | 'pink'
  | 'white'
  | 'cream'
  | 'gray'
  | 'charcoal';

export const DECK_HEX: Record<DeckColor, string> = {
  redLight: '#EF4444',
  red: '#C0392B',
  orangeLight: '#F97316',
  orange: '#C2410C',
  gold: '#EAB308',
  goldDark: '#A16207',
  limeLight: '#84CC16',
  lime: '#4D7C0F',
  greenLight: '#22C55E',
  green: '#15803D',
  tealLight: '#14B8A6',
  teal: '#0F766E',
  skyLight: '#0EA5E9',
  sky: '#0369A1',
  blueLight: '#3B82F6',
  blue: '#1D4ED8',
  purpleLight: '#8B5CF6',
  purple: '#6D28D9',
  pinkLight: '#EC4899',
  pink: '#BE185D',
  white: '#FFFFFF',
  cream: '#F5ECD7',
  gray: '#6B7280',
  charcoal: '#1F2430',
};

export const DECK_COLOR_NAME: Record<DeckColor, string> = {
  redLight: 'Light red',
  red: 'Red',
  orangeLight: 'Light orange',
  orange: 'Orange',
  gold: 'Yellow',
  goldDark: 'Dark yellow',
  limeLight: 'Light lime',
  lime: 'Lime',
  greenLight: 'Light green',
  green: 'Green',
  tealLight: 'Light teal',
  teal: 'Teal',
  skyLight: 'Light sky',
  sky: 'Sky',
  blueLight: 'Light blue',
  blue: 'Blue',
  purpleLight: 'Light purple',
  purple: 'Purple',
  pinkLight: 'Light pink',
  pink: 'Pink',
  white: 'White',
  cream: 'Cream',
  gray: 'Gray',
  charcoal: 'Charcoal',
};

/** The 20 hue colors, lighter then darker per hue: Add card and "Cycle colors" step through these. */
export const DECK_HUES: DeckColor[] = [
  'redLight',
  'red',
  'orangeLight',
  'orange',
  'gold',
  'goldDark',
  'limeLight',
  'lime',
  'greenLight',
  'green',
  'tealLight',
  'teal',
  'skyLight',
  'sky',
  'blueLight',
  'blue',
  'purpleLight',
  'purple',
  'pinkLight',
  'pink',
];
/** Grid order: the hues (each column pair is a hue), then the neutrals. */
export const DECK_COLORS: DeckColor[] = [...DECK_HUES, 'white', 'cream', 'gray', 'charcoal'];

export const isDeckColor = (c: unknown): c is DeckColor => typeof c === 'string' && c in DECK_HEX;

/** The dark label color (the Text token in light mode). */
export const DARK_LABEL = '#1F2430';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio between two #RRGGBB colors. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The label is large and bold, so 3:1 is enough (§6): white when it reaches that, else dark. */
export function labelColor(c: DeckColor): string {
  return contrast(DECK_HEX[c], '#FFFFFF') >= 3 ? '#FFFFFF' : DARK_LABEL;
}

/** White and cream would vanish on a light background, so they get a border-token outline. */
export const needsOutline = (c: DeckColor): boolean => c === 'white' || c === 'cream';
