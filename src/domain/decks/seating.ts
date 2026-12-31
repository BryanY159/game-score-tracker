/**
 * FR-21 AC-8: where each player's area goes, and which way it faces by default.
 * Areas sit along the screen's long edges: left and right on a phone in portrait,
 * top and bottom on an iPad in landscape. Seats are clockwise (looking down at the
 * screen, its top as north), so turns go around the table.
 */
export type Rotation = 0 | 90 | 180 | 270;

/** Facing an edge: 0 faces the bottom edge (upright), 90 the left, 180 the top, 270 the right. */
export const FACING: Record<'bottom' | 'left' | 'top' | 'right', Rotation> = {
  bottom: 0,
  left: 90,
  top: 180,
  right: 270,
};

export interface AreaSlot {
  /** Index into the clockwise seat order. */
  seat: number;
  /** CSS grid placement: [row, column, rowSpan, colSpan] in a `rows × cols` grid. */
  row: number;
  col: number;
  rows?: number;
  cols?: number;
  facing: Rotation;
}

export interface TableLayout {
  rows: number;
  cols: number;
  slots: AreaSlot[];
  /** The center button cluster, as a fraction of the screen: where the areas meet. */
  center: { x: number; y: number };
}

export function tableLayout(players: number, landscape: boolean): TableLayout {
  const { left, right, top, bottom } = FACING;
  if (!landscape) {
    if (players === 2)
      return {
        rows: 1,
        cols: 2,
        center: { x: 0.5, y: 0.5 },
        slots: [
          { seat: 0, row: 1, col: 1, facing: left },
          { seat: 1, row: 1, col: 2, facing: right },
        ],
      };
    if (players === 3)
      // Three strips: upper left, right, lower left — clockwise in that order.
      return {
        rows: 3,
        cols: 1,
        center: { x: 0.5, y: 1 / 3 },
        slots: [
          { seat: 0, row: 1, col: 1, facing: left },
          { seat: 1, row: 2, col: 1, facing: right },
          { seat: 2, row: 3, col: 1, facing: left },
        ],
      };
    // 2×2: top-left, top-right, bottom-right, bottom-left.
    return {
      rows: 2,
      cols: 2,
      center: { x: 0.5, y: 0.5 },
      slots: [
        { seat: 0, row: 1, col: 1, facing: left },
        { seat: 1, row: 1, col: 2, facing: right },
        { seat: 2, row: 2, col: 2, facing: right },
        { seat: 3, row: 2, col: 1, facing: left },
      ],
    };
  }
  if (players === 2)
    return {
      rows: 2,
      cols: 1,
      center: { x: 0.5, y: 0.5 },
      slots: [
        { seat: 0, row: 1, col: 1, facing: top },
        { seat: 1, row: 2, col: 1, facing: bottom },
      ],
    };
  if (players === 3)
    // Three columns facing top, bottom, top. Clockwise: top-left, top-right, then bottom.
    return {
      rows: 1,
      cols: 3,
      center: { x: 1 / 3, y: 0.5 },
      slots: [
        { seat: 0, row: 1, col: 1, facing: top },
        { seat: 2, row: 1, col: 2, facing: bottom },
        { seat: 1, row: 1, col: 3, facing: top },
      ],
    };
  return {
    rows: 2,
    cols: 2,
    center: { x: 0.5, y: 0.5 },
    slots: [
      { seat: 0, row: 1, col: 1, facing: top },
      { seat: 1, row: 1, col: 2, facing: top },
      { seat: 2, row: 2, col: 2, facing: bottom },
      { seat: 3, row: 2, col: 1, facing: bottom },
    ],
  };
}

/** The Seats step's rotate arrow: a quarter turn clockwise. */
export const turn = (r: Rotation): Rotation => ((r + 90) % 360) as Rotation;
