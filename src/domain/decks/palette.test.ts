import { describe, expect, it } from 'vitest';
import { COLOR_HEX, PALETTE } from '../colors';
import { contrast, DARK_LABEL, DECK_COLORS, DECK_HEX, DECK_HUES, labelColor, needsOutline } from './palette';

describe('deck card palette (spec §6)', () => {
  it('24 colors: 20 hues and 4 neutrals, all distinct', () => {
    expect(DECK_COLORS).toHaveLength(24);
    expect(DECK_HUES).toHaveLength(20);
    expect(new Set(Object.values(DECK_HEX)).size).toBe(24);
  });
  it('the 8 player-palette keys keep their exact colors, so older decks look the same', () => {
    for (const c of PALETTE) expect(DECK_HEX[c]).toBe(COLOR_HEX[c]);
  });
  it('every label reaches 3:1 against its card', () => {
    for (const c of DECK_COLORS) expect(contrast(DECK_HEX[c], labelColor(c)), c).toBeGreaterThanOrEqual(3);
  });
  it('white labels where they reach 3:1, dark ones on the light colors', () => {
    const dark = DECK_COLORS.filter((c) => labelColor(c) === DARK_LABEL);
    expect(dark.sort()).toEqual(['cream', 'gold', 'greenLight', 'limeLight', 'orangeLight', 'skyLight', 'tealLight', 'white'].sort());
    expect(labelColor('red')).toBe('#FFFFFF');
    expect(labelColor('charcoal')).toBe('#FFFFFF');
  });
  it('contrast matches the WCAG formula', () => {
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#EAB308', '#FFFFFF')).toBeCloseTo(1.92, 2);
  });
  it('only white and cream need an outline', () => {
    expect(DECK_COLORS.filter(needsOutline)).toEqual(['white', 'cream']);
  });
});
