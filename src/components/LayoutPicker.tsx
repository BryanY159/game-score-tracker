import { NoWrap } from './NoWrap';
import { LAYOUT_LABEL, layoutsFor, tableLayout, type LayoutId, type TableLayout } from '../domain/decks/seating';

/** Fractions of each grid track, from `minmax(0, Nfr)` sizes (equal when absent). */
function tracks(n: number, sizes?: string): number[] {
  const fr = sizes ? [...sizes.matchAll(/([\d.]+)fr/g)].map((m) => Number(m[1])) : Array<number>(n).fill(1);
  const sum = fr.reduce((a, b) => a + b, 0);
  return fr.map((f) => f / sum);
}

/** A small drawing of a layout: one rounded block per area, a dot on the edge it faces. */
export function LayoutThumb({ layout, w, h }: { layout: TableLayout; w: number; h: number }) {
  const rows = tracks(layout.rows, layout.rowSizes);
  const cols = tracks(layout.cols, layout.colSizes);
  const gap = 2;
  const at = (fr: number[], i: number, len: number) => fr.slice(0, i).reduce((a, b) => a + b, 0) * len;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      {layout.slots.map((s) => {
        const x = at(cols, s.col - 1, w) + gap / 2;
        const y = at(rows, s.row - 1, h) + gap / 2;
        const sw = at(cols, s.col - 1 + (s.cols ?? 1), w) - at(cols, s.col - 1, w) - gap;
        const sh = at(rows, s.row - 1 + (s.rows ?? 1), h) - at(rows, s.row - 1, h) - gap;
        // The facing edge: bottom 0, left 90, top 180, right 270.
        const [dx, dy] = s.facing === 0 ? [0.5, 0.85] : s.facing === 90 ? [0.15, 0.5] : s.facing === 180 ? [0.5, 0.15] : [0.85, 0.5];
        return (
          <g key={s.seat}>
            <rect x={x} y={y} width={sw} height={sh} rx={3} fill="var(--surface)" stroke="currentColor" strokeWidth={1.5} />
            <circle cx={x + sw * dx} cy={y + sh * dy} r={2} fill="currentColor" />
          </g>
        );
      })}
    </svg>
  );
}

/** FR-21 AC-8 (2026-12-31): the Seats step's layout picker, for the current player count only. */
export function LayoutPicker({ players, landscape, value, onChange }: { players: number; landscape: boolean; value: LayoutId; onChange: (id: LayoutId) => void }) {
  const [w, h] = landscape ? [30, 22] : [22, 30];
  return (
    <div role="radiogroup" aria-label="Layout" className="flex shrink-0 items-center justify-center gap-2 px-2 pt-2" data-layout-picker="">
      <NoWrap className="text-[13px] font-bold text-text-2">Layout</NoWrap>
      {layoutsFor(players).map((id) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(id)}
            className={`flex h-11 min-w-0 items-center gap-2 rounded-[22px] px-3 text-[15px] font-extrabold ${on ? 'bg-btn text-btn-text' : 'bg-surface text-text'}`}
          >
            <LayoutThumb layout={tableLayout(players, landscape, id)} w={w} h={h} />
            <NoWrap>{LAYOUT_LABEL[id]}</NoWrap>
          </button>
        );
      })}
    </div>
  );
}
