import { describe, expect, it } from 'vitest';
import { FACING, tableLayout, turn } from './seating';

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
