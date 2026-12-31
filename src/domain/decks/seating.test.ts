import { describe, expect, it } from 'vitest';
import { centerColumn, defaultRotations, FACING, layoutsFor, rememberedLayout, rememberLayout, tableLayout, turn, type LayoutId } from './seating';

describe('table layouts (FR-21 AC-8)', () => {
  it('phone: 2 halves facing left and right; 3 strips facing left, right, left; 2×2 with the left areas facing left', () => {
    expect(tableLayout(2, false).slots.map((s) => s.facing)).toEqual([FACING.left, FACING.right]);
    expect(tableLayout(3, false).slots.map((s) => s.facing)).toEqual([FACING.left, FACING.right, FACING.left]);
    const four = tableLayout(4, false);
    for (const s of four.slots) expect(s.facing).toBe(s.col === 1 ? FACING.left : FACING.right);
  });
  it('iPad landscape: the same layouts at the top and bottom edges', () => {
    expect(tableLayout(2, true).slots.map((s) => s.facing)).toEqual([FACING.top, FACING.bottom]);
    for (const s of tableLayout(4, true).slots) expect(s.facing).toBe(s.row === 1 ? FACING.top : FACING.bottom);
    expect(tableLayout(3, true).slots.map((s) => s.facing)).toEqual([FACING.top, FACING.bottom, FACING.top]);
  });
  it('every seat gets one area, and the areas fill the grid', () => {
    for (const land of [false, true])
      for (const n of [2, 3, 4]) {
        const l = tableLayout(n, land);
        expect(l.slots.map((s) => s.seat).sort()).toEqual([...Array(n).keys()]);
        expect(l.rows * l.cols).toBe(n);
        expect(new Set(l.slots.map((s) => `${s.row},${s.col}`)).size).toBe(n);
      }
  });
  it('seats run clockwise around the screen', () => {
    // 2×2: seat order visits top-left, top-right, bottom-right, bottom-left.
    expect(tableLayout(4, false).slots.map((s) => [s.row, s.col])).toEqual([
      [1, 1],
      [1, 2],
      [2, 2],
      [2, 1],
    ]);
    // Landscape 3: top-left (seat 0), top-right (seat 1), then the bottom-facing middle (seat 2).
    const three = tableLayout(3, true).slots;
    expect(three.find((s) => s.seat === 1)).toMatchObject({
      col: 3,
      facing: FACING.top,
    });
    expect(three.find((s) => s.seat === 2)).toMatchObject({
      col: 2,
      facing: FACING.bottom,
    });
  });
  it('the rotate arrow turns a quarter at a time, back round to the start', () => {
    expect([turn(0), turn(90), turn(180), turn(270)]).toEqual([90, 180, 270, 0]);
  });
});

/** Every grid cell a layout covers, once each. */
function cells(n: number, land: boolean, id: LayoutId) {
  const l = tableLayout(n, land, id);
  const out: string[] = [];
  for (const s of l.slots)
    for (let r = s.row; r < s.row + (s.rows ?? 1); r++) for (let c = s.col; c < s.col + (s.cols ?? 1); c++) out.push(`${r},${c}`);
  return { l, out };
}
class Mem implements Storage {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear = () => this.m.clear();
  getItem = (k: string) => this.m.get(k) ?? null;
  key = (i: number) => [...this.m.keys()][i] ?? null;
  removeItem = (k: string) => void this.m.delete(k);
  setItem = (k: string, v: string) => void this.m.set(k, v);
}

describe('more table layouts (FR-21 AC-8, 2026-12-31)', () => {
  it('offers only the layouts for the player count', () => {
    expect(layoutsFor(2)).toEqual(['sides', 'ends']);
    expect(layoutsFor(3)).toEqual(['strips', 'around']);
    expect(layoutsFor(4)).toEqual(['sides', 'around']);
    // A layout another count offers falls back to the first.
    expect(tableLayout(3, false, 'ends')).toEqual(tableLayout(3, false));
  });
  it('every layout seats everyone once and fills its grid exactly, in portrait and landscape', () => {
    for (const land of [false, true])
      for (const n of [2, 3, 4])
        for (const id of layoutsFor(n)) {
          const { l, out } = cells(n, land, id);
          expect(l.slots.map((s) => s.seat).sort()).toEqual([...Array(n).keys()]);
          expect(new Set(out).size).toBe(out.length);
          expect(out.length).toBe(l.rows * l.cols);
        }
  });
  it('default rotations: the top end faces the top edge, the bottom end the bottom, sides their long edge', () => {
    expect(tableLayout(2, false, 'ends').slots.map((s) => [s.row, s.facing])).toEqual([
      [1, FACING.top],
      [2, FACING.bottom],
    ]);
    expect(tableLayout(3, false, 'around').slots.map((s) => s.facing)).toEqual([FACING.top, FACING.right, FACING.bottom]);
    const four = tableLayout(4, false, 'around').slots;
    expect(four.map((s) => s.facing)).toEqual([FACING.top, FACING.right, FACING.bottom, FACING.left]);
    expect(four[0]).toMatchObject({ row: 1, col: 1, cols: 2 });
    expect(four[2]).toMatchObject({ row: 3, col: 1, cols: 2 });
    expect(defaultRotations(tableLayout(2, false, 'ends'), ['a', 'b'])).toEqual({ a: FACING.top, b: FACING.bottom });
  });
  it('iPad landscape turns them a quarter clockwise: the short ends become the side edges', () => {
    const ends = tableLayout(2, true, 'ends');
    expect([ends.rows, ends.cols]).toEqual([1, 2]);
    expect(ends.slots.map((s) => [s.col, s.facing])).toEqual([
      [2, FACING.right],
      [1, FACING.left],
    ]);
    const four = tableLayout(4, true, 'around');
    expect(four.slots.map((s) => s.facing)).toEqual([FACING.right, FACING.bottom, FACING.left, FACING.top]);
    expect(four.slots[0]).toMatchObject({ col: 3, row: 1, rows: 2 });
    expect(four.colSizes).toBeDefined();
    // Center copies face the ends: stacked in portrait, side by side once turned.
    expect(centerColumn(tableLayout(2, false, 'ends'))).toBe(true);
    expect(centerColumn(ends)).toBe(false);
    expect(centerColumn(tableLayout(2, false))).toBe(false);
  });
  it('remembers the last layout per player count as the next default', () => {
    const store = new Mem();
    expect(rememberedLayout(3, store)).toBe('strips');
    rememberLayout(3, 'around', store);
    rememberLayout(2, 'ends', store);
    expect(rememberedLayout(3, store)).toBe('around');
    expect(rememberedLayout(2, store)).toBe('ends');
    expect(rememberedLayout(4, store)).toBe('sides');
    store.setItem('game-night:table-layouts', 'not json');
    expect(rememberedLayout(2, store)).toBe('sides');
  });
});
