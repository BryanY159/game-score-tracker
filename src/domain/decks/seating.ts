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
  /** The two copies of center content (End round, notes) face these edges. */
  centerFacings?: [Rotation, Rotation];
  /** CSS grid track sizes; equal shares when absent. */
  rowSizes?: string;
  colSizes?: string;
  slots: AreaSlot[];
  /** The center button cluster, as a fraction of the screen: where the areas meet. */
  center: { x: number; y: number };
}

/** FR-21 AC-8 (2026-12-31): the layouts the Seats step offers for each player count. */
export type LayoutId = 'sides' | 'ends' | 'strips' | 'around';
export const LAYOUT_LABEL: Record<LayoutId, string> = { sides: 'Long sides', ends: 'Short ends', strips: 'Strips', around: 'Around' };
export function layoutsFor(players: number): LayoutId[] {
  return players === 2 ? ['sides', 'ends'] : players === 3 ? ['strips', 'around'] : ['sides', 'around'];
}
/** The layout to use: the one asked for if this player count offers it, else the first. */
export const layoutFor = (players: number, id?: LayoutId | null): LayoutId => (id && layoutsFor(players).includes(id) ? id : layoutsFor(players)[0]!);

/** Portrait layouts beyond FR-21's: areas at the short ends (top and bottom) too. */
function portraitExtra(players: number, id: LayoutId): TableLayout {
  const { left, right, top, bottom } = FACING;
  if (players === 2)
    // Short ends: top and bottom halves, each the full width.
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
    // Around: a band at each short end, one full-width middle area facing the right long side.
    return {
      rows: 3,
      cols: 1,
      center: { x: 0.5, y: 1 / 3 },
      slots: [
        { seat: 0, row: 1, col: 1, facing: top },
        { seat: 1, row: 2, col: 1, facing: right },
        { seat: 2, row: 3, col: 1, facing: bottom },
      ],
    };
  void id;
  // Around: a band at each short end, two tall middle areas facing the long sides. Clockwise from the top.
  return {
    rows: 3,
    cols: 2,
    rowSizes: 'minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1fr)',
    center: { x: 0.5, y: 0.5 },
    slots: [
      { seat: 0, row: 1, col: 1, cols: 2, facing: top },
      { seat: 1, row: 2, col: 2, facing: right },
      { seat: 2, row: 3, col: 1, cols: 2, facing: bottom },
      { seat: 3, row: 2, col: 1, facing: left },
    ],
  };
}

/**
 * A portrait layout turned a quarter turn clockwise for landscape: the short ends become the left
 * and right edges. Turning keeps the seats clockwise, and every area keeps facing its own edge.
 */
export function turnLayout(l: TableLayout): TableLayout {
  const R = l.rows;
  const sizes = (n: number, v?: string) => v ?? `repeat(${n}, minmax(0, 1fr))`;
  const rowTracks = sizes(R, l.rowSizes);
  // Reverse the row tracks: the top row ends up in the right column.
  const reversed = l.rowSizes ? l.rowSizes.split(/\s+(?=minmax)/).reverse().join(' ') : rowTracks;
  return {
    rows: l.cols,
    cols: R,
    rowSizes: l.colSizes,
    colSizes: l.rowSizes ? reversed : undefined,
    center: { x: 1 - l.center.y, y: l.center.x },
    centerFacings: centerFacings(l).map((f) => ((f + 90) % 360) as Rotation) as [Rotation, Rotation],
    slots: l.slots.map((s) => ({
      seat: s.seat,
      row: s.col,
      rows: s.cols,
      col: R - (s.row + (s.rows ?? 1) - 1) + 1,
      cols: s.rows,
      facing: ((s.facing + 90) % 360) as Rotation,
    })),
  };
}

/** CSS grid placement for an area. */
export function slotStyle(s: AreaSlot): { gridRow: string; gridColumn: string } {
  return { gridRow: `${s.row} / span ${s.rows ?? 1}`, gridColumn: `${s.col} / span ${s.cols ?? 1}` };
}
export function gridStyle(l: TableLayout): { gridTemplateRows: string; gridTemplateColumns: string } {
  return { gridTemplateRows: l.rowSizes ?? `repeat(${l.rows}, minmax(0, 1fr))`, gridTemplateColumns: l.colSizes ?? `repeat(${l.cols}, minmax(0, 1fr))` };
}

export function tableLayout(players: number, landscape: boolean, id?: LayoutId | null): TableLayout {
  const which = layoutFor(players, id);
  if (which === 'ends' || which === 'around') {
    const p: TableLayout = { ...portraitExtra(players, which), centerFacings: [FACING.top, FACING.bottom] };
    return landscape ? turnLayout(p) : p;
  }
  return { ...baseLayout(players, landscape), centerFacings: landscape ? [FACING.top, FACING.bottom] : [FACING.left, FACING.right] };
}
export const centerFacings = (l: TableLayout): [Rotation, Rotation] => l.centerFacings ?? [FACING.left, FACING.right];
/** The center copies stack along the line between the edges they face. */
export const centerColumn = (l: TableLayout): boolean => centerFacings(l)[0] === FACING.top || centerFacings(l)[0] === FACING.bottom;
/** Each player's default rotation in a layout. */
export function defaultRotations(l: TableLayout, ids: readonly string[]): Record<string, Rotation> {
  return Object.fromEntries(l.slots.map((s) => [ids[s.seat]!, s.facing]));
}

/** FR-21's layouts: Long sides (2 and 4 players) and Strips (3). */
function baseLayout(players: number, landscape: boolean): TableLayout {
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

/** FR-21 AC-8: the last layout used for each player count, the default next time. */
const LAYOUT_KEY = 'game-night:table-layouts';
export function rememberedLayout(players: number, store: Storage | undefined = globalThis.localStorage): LayoutId {
  try {
    const all = JSON.parse(store?.getItem(LAYOUT_KEY) ?? '{}') as Record<string, LayoutId>;
    return layoutFor(players, all[String(players)]);
  } catch {
    return layoutFor(players);
  }
}
export function rememberLayout(players: number, id: LayoutId, store: Storage | undefined = globalThis.localStorage) {
  try {
    const all = JSON.parse(store?.getItem(LAYOUT_KEY) ?? '{}') as Record<string, LayoutId>;
    store?.setItem(LAYOUT_KEY, JSON.stringify({ ...all, [String(players)]: id }));
  } catch {
    // Storage off: the default is just the first layout next time.
  }
}
