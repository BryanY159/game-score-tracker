import { describe, expect, it } from 'vitest';
import { addRange, copyName, duplicateCards, duplicateType, expandRange, nextColor, newType, rangePreview, roomLeft, sampleCard, setCount, toCards, totalCards, validLabel } from './build';
import type { CardType } from './types';
import { STANDARD_52, presetById } from './presets';

let n = 0;
const id = () => `id${++n}`;
const labels = (r: ReturnType<typeof expandRange>) => (r.ok ? r.labels : r.error);
const t = (label: string, count: number, color: CardType['color'] = 'red'): CardType => ({ id: id(), label, color, count });

describe('Add range (FR-21 AC-5)', () => {
  it('ascending and descending, step 1', () => {
    expect(labels(expandRange({ from: 0, to: 12, step: 1, count: 1, color: 'blue' }, id))).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    expect(labels(expandRange({ from: 3, to: 1, step: 1, count: 1, color: 'blue' }, id))).toEqual(['3', '2', '1']);
  });
  it('steps of 2 and 3, stopping at or before To', () => {
    expect(labels(expandRange({ from: 2, to: 10, step: 2, count: 1, color: 'gold', prefix: '+' }, id))).toEqual(['+2', '+4', '+6', '+8', '+10']);
    expect(labels(expandRange({ from: 0, to: 10, step: 3, count: 1, color: 'gold' }, id))).toEqual(['0', '3', '6', '9']);
  });
  it('negatives with a real minus sign, through 0', () => {
    expect(labels(expandRange({ from: -5, to: 5, step: 5, count: 1, color: 'red' }, id))).toEqual(['−5', '0', '5']);
    expect(labels(expandRange({ from: -1, to: -3, step: 1, count: 1, color: 'red' }, id))).toEqual(['−1', '−2', '−3']);
  });
  it('prefix and suffix', () => {
    expect(labels(expandRange({ from: 2, to: 3, step: 1, count: 1, color: 'red', prefix: '×' }, id))).toEqual(['×2', '×3']);
    expect(labels(expandRange({ from: 1, to: 2, step: 1, count: 1, color: 'red', suffix: 'x' }, id))).toEqual(['1x', '2x']);
  });
  it('refuses labels longer than 4 characters, bad steps and counts', () => {
    expect(expandRange({ from: 9998, to: 10001, step: 1, count: 1, color: 'red' }, id)).toEqual({ ok: false, error: '"10000" is longer than 4 characters.' });
    expect(expandRange({ from: -100, to: -100, step: 1, count: 1, color: 'red', prefix: '+' }, id).ok).toBe(false); // "+−100"
    expect(expandRange({ from: 1, to: 2, step: 0, count: 1, color: 'red' }, id).ok).toBe(false);
    expect(expandRange({ from: 1, to: 2, step: 1, count: 100, color: 'red' }, id).ok).toBe(false);
    expect(expandRange({ from: 1.5, to: 2, step: 1, count: 1, color: 'red' }, id).ok).toBe(false);
  });
  it('a count per value, and one color or a cycle through the 20 deck hues (§6)', () => {
    const one = expandRange({ from: 1, to: 3, step: 1, count: 2, color: 'teal' }, id);
    expect(one.ok && one.types.map((x) => [x.label, x.color, x.count])).toEqual([['1', 'teal', 2], ['2', 'teal', 2], ['3', 'teal', 2]]);
    const cyc = expandRange({ from: 0, to: 9, step: 1, count: 1, color: 'cycle' }, id);
    expect(cyc.ok && cyc.types.map((x) => x.color)).toEqual(['redLight', 'red', 'orangeLight', 'orange', 'gold', 'goldDark', 'limeLight', 'lime', 'greenLight', 'green']);
    const fromPink = expandRange({ from: 0, to: 2, step: 1, count: 1, color: 'cycle', start: 'pinkLight' }, id);
    expect(fromPink.ok && fromPink.types.map((x) => x.color)).toEqual(['pinkLight', 'pink', 'redLight']);
  });
  it('a count of 0 keeps the rows but adds no cards', () => {
    const r = addRange([], { from: 1, to: 3, step: 1, count: 0, color: 'red' }, id);
    expect(r.ok && r.types.length).toBe(3);
    expect(r.ok && totalCards(r.types)).toBe(0);
    expect(r.ok && toCards(r.types)).toEqual([]);
  });
  it('the 500 cap: a range that would pass it is refused', () => {
    const big = [t('A', 99), t('B', 99), t('C', 99), t('D', 99), t('E', 99)]; // 495
    expect(roomLeft(big)).toBe(5);
    expect(addRange(big, { from: 1, to: 5, step: 1, count: 1, color: 'red' }, id).ok).toBe(true);
    expect(addRange(big, { from: 1, to: 6, step: 1, count: 1, color: 'red' }, id)).toEqual({ ok: false, error: '500 cards max.' });
  });
  it('the preview line', () => {
    const r = expandRange({ from: 0, to: 12, step: 1, count: 1, color: 'red' }, id);
    expect(r.ok && rangePreview(r)).toBe('0, 1, 2 … 12 · 13 cards');
    const s = expandRange({ from: 2, to: 4, step: 2, count: 3, color: 'red', prefix: '+' }, id);
    expect(s.ok && rangePreview(s)).toBe('+2, +4 · 6 cards');
  });
});

describe('editing card types', () => {
  it('counts stay within 0–99 and the 500 cap', () => {
    const rows = [t('A', 99), t('B', 99), t('C', 99), t('D', 99), t('E', 99), t('F', 1)];
    expect(setCount(rows, rows[5]!.id, 50).at(-1)!.count).toBe(5); // 496 cards: room for 4 more
    expect(setCount(rows, rows[5]!.id, -3).at(-1)!.count).toBe(0);
    const small = [t('A', 98)];
    expect(setCount(small, small[0]!.id, 200)[0]!.count).toBe(99);
  });
  it('Add card (AC-5a): an empty label, count 1, the next deck hue; count 0 when the deck is full', () => {
    expect(newType([t('A', 1, 'blue')], id)).toMatchObject({ label: '', color: 'purpleLight', count: 1 });
    expect(newType([], id).color).toBe('redLight');
    expect(nextColor([t('A', 1, 'pink')])).toBe('redLight');
    // After a neutral, the hues start again.
    expect(nextColor([t('A', 1, 'charcoal')])).toBe('redLight');
    expect(newType([t('A', 99), t('B', 99), t('C', 99), t('D', 99), t('E', 99), t('F', 5)], id).count).toBe(0);
  });
  it('labels are 1–4 characters (emoji-safe)', () => {
    expect(['0', '13', '−5', '+4', '×2', '½', 'A', 'Wild', '10♥'].every(validLabel)).toBe(true);
    expect(['', '  ', 'Wilds'].some(validLabel)).toBe(false);
  });
  it('duplicating a row or a deck gives new ids; a row copy is capped', () => {
    const rows = [t('A', 3), t('B', 2)];
    const d = duplicateType(rows, rows[0]!.id, id);
    expect(d.map((x) => x.label)).toEqual(['A', 'A', 'B']);
    expect(d[1]!.id).not.toBe(rows[0]!.id);
    const all = duplicateCards(rows, id);
    expect(all.map((x) => x.label)).toEqual(['A', 'B']);
    expect(all.some((x) => rows.some((r) => r.id === x.id))).toBe(false);
    const full = [t('A', 99), t('B', 99), t('C', 99), t('D', 99), t('E', 99), t('F', 3)];
    expect(duplicateType(full, full[5]!.id, id).at(-1)!.count).toBe(2);
    expect(copyName('Standard 52')).toBe('Copy of Standard 52');
    expect(copyName('x'.repeat(40)).length).toBe(30);
  });
  it('cards and the sample card', () => {
    const rows = [t('Z', 0), t('A', 2, 'blue')];
    expect(toCards(rows).map((c) => c.label)).toEqual(['A', 'A']);
    expect(new Set(toCards(rows).map((c) => c.id)).size).toBe(2);
    expect(sampleCard(rows)!.label).toBe('A');
  });
});

describe('presets (FR-21 AC-3)', () => {
  it('Standard 52: 13 ranks in 4 suits, four palette colors', () => {
    expect(totalCards(STANDARD_52.cards)).toBe(52);
    expect(new Set(STANDARD_52.cards.map((c) => c.label)).size).toBe(52);
    expect(new Set(STANDARD_52.cards.map((c) => c.color))).toEqual(new Set(['blue', 'red', 'green', 'orange']));
    expect(STANDARD_52.cards.every((c) => validLabel(c.label))).toBe(true);
    expect(presetById('preset:standard52')).toBe(STANDARD_52);
    expect(presetById('standard52')).toBeNull();
  });
});
