import { useLayoutEffect, useRef, useState } from 'react';
import { CountUp } from '../../components/CountUp';
import { CrownIcon } from '../../components/Icons';
import { NoWrap } from '../../components/NoWrap';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { flip7Score, hasFlip7, isEntered, type Flip7Raw } from './scoring';
import type { Badge } from './badges';
import { num, signed } from '../../domain/targets';

type PillProps = {
  /** This round's points, round-level (a Brutal −15 included); defaults to the entry's own score. */
  points?: number;
  /** FR-8 AC-17: the total from confirmed rounds; `total` is then the projected total. Defaults to `total`. */
  banked?: number;
  /** FR-8 AC-14: the rank, the AC-12 status, or "Flip 7 · choose" (AC-16). */
  badge?: Badge | null;
  seat: Seat;
  raw: Flip7Raw;
  total: number;
  crownPop?: boolean;
  /** Being entered: the light ring, and the round chip turns solid white. */
  active: boolean;
  disabled: boolean;
};

/**
 * One player in the round, one column (2–3 players on the iPhone, every count on the iPad; mockup
 * Flip7Cards). The same pill as the two-column tile, wider: the name with the round chip under it on
 * the left, the badge with the total under it on the right (2026-12-27).
 */
export function Flip7Row({
  target,
  showTarget,
  compact,
  onSelect,
  ...pill
}: PillProps & { target: number; showTarget: boolean; compact: boolean; onSelect: () => void }) {
  return <Flip7Pill {...pill} layout="row" compact={compact} sub={showTarget ? `to ${target}` : ''} onSelect={onSelect} />;
}

/**
 * FR-8 AC-14: the half-width pill for 4 or more players on the iPhone. About
 * 56 pt tall. The whole pill is the button and selects that player for the
 * card selector.
 */
export function Flip7Tile({ onOpen, badge, ...pill }: PillProps & { badge: Badge | null; onOpen: () => void }) {
  return <Flip7Pill {...pill} badge={badge} layout="tile" onSelect={onOpen} />;
}

/** Sizes of the two layouts. Everything else (structure, colors, ring, chip, badge, marker, fit rule) is shared. */
const SIZES = {
  row: {
    pill: 'gap-2 rounded-[24px] pr-3 pl-1.5',
    // 60 pt; 52 on short screens (iPhone SE, 8), where 3 pills and the "more to beat" strip must fit unscrolled.
    height: (compact: boolean) => (compact ? 'h-14' : 'h-[60px] [@media(max-height:700px)]:h-[52px]'),
    stack: 'gap-1 [@media(max-height:700px)]:gap-0.5',
    // The badge's own height has room around its text; on short screens it sits right on the total.
    right: 'gap-1 [@media(max-height:700px)]:gap-0',
    emoji: 'h-9 w-9 text-xl',
    name: 'text-base leading-tight',
    chip: 'h-[26px] min-w-[44px] px-2 text-[14px] [@media(max-height:700px)]:h-6',
    total: 'text-2xl [@media(max-height:700px)]:text-[22px]',
  },
  tile: {
    pill: 'gap-2 rounded-[20px] pr-2.5 pl-1.5',
    height: () => 'h-14',
    stack: '',
    right: '',
    emoji: 'h-8 w-8 text-[17px]',
    name: 'text-[14px] leading-tight',
    chip: 'h-[22px] min-w-[38px] px-1.5 text-[12px]',
    total: 'text-[21px]',
  },
} as const;

/**
 * The Flip 7 pill. The whole pill is one button: tapping it, the round chip included, selects the
 * player for the card selector (FR-8 AC-7). The chip only shows the round score.
 *
 * - **row:** `[emoji] [name / chip] … [badge / "138 →" total]`, both stacks centered in the pill.
 * - **tile:** `[emoji] [name … badge / chip … "138 →" total]` (unchanged since 2026-12-26).
 *
 * Fit (NFR-6): if a pill can't hold everything, the small "138 →" goes first, for that pill only;
 * then the name truncates. The chip and the big total never shrink, wrap or cut off.
 */
function Flip7Pill({
  layout,
  compact = false,
  sub = '',
  onSelect,
  seat,
  raw,
  total,
  badge = null,
  crownPop = false,
  active,
  disabled,
  points,
  banked,
}: PillProps & { layout: 'row' | 'tile'; compact?: boolean; sub?: string; onSelect: () => void }) {
  const z = SIZES[layout];
  const name = seat.player.name;
  const pts = points ?? flip7Score(raw);
  const entry = chipText(raw, pts);
  const before = banked ?? total;
  const moved = total !== before;
  const marker = `${num(before)} →`;
  const body = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(true);
  // Measured from widths that don't depend on whether the marker is showing, so it can't flip back and forth.
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const w = (sel: string) => el.querySelector<HTMLElement>(sel)?.offsetWidth ?? 0;
    const measure = () => {
      const line = w('[data-probe]') + 4 + w('[data-value]'); // "138 →", 4 pt, the total
      if (layout === 'tile') {
        // The tile's bottom row: the chip on the left, the total on the right.
        const row = el.querySelector<HTMLElement>('[data-bottom-row]')!;
        setFits(line + 4 <= row.clientWidth - w('[data-round-chip]') + 0.5); // + the 4 pt gap after the chip
        return;
      }
      // The row: the full name (and its labels), or the chip, beside the badge or the total line.
      const nameLine = el.querySelector<HTMLElement>('[data-name-line]')!;
      const kids = [...nameLine.children] as HTMLElement[];
      const full = kids.reduce((sum, k) => sum + (k.hasAttribute('data-name') ? k.scrollWidth : k.offsetWidth), 0) + 6 * (kids.length - 1);
      const left = Math.max(full, w('[data-round-chip]'));
      setFits(left + 8 + Math.max(w('[data-badge]'), line) <= el.clientWidth + 0.5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of el.querySelectorAll('[data-value], [data-round-chip], [data-probe], [data-badge], [data-name]')) ro.observe(c);
    return () => ro.disconnect();
  }, [layout, before, total, entry, name, sub]);

  const chip = (
    // The round chip: display only (no keypad in Flip 7). Solid white while this player is being entered.
    <span
      data-round-chip=""
      className={`tabular flex shrink-0 items-center justify-center rounded-full font-extrabold ${z.chip} ${
        active ? 'bg-white text-[#1F2430]' : 'border-[1.5px] border-white/70 bg-white/18 text-white'
      }`}
    >
      {entry}
    </span>
  );
  // Inline on one line, so the small marker and the big total share a baseline, 4 pt apart.
  const totalLine = (
    <span data-total-line="" className="relative flex shrink-0 items-baseline justify-end whitespace-nowrap">
      {moved && fits && (
        <span data-marker="" data-nowrap="" aria-hidden="true" className="tabular mr-1 text-[11px] font-semibold whitespace-nowrap text-white/80">
          {marker}
        </span>
      )}
      <CountUp value={total} data-nowrap="" className={`tabular leading-none font-extrabold whitespace-nowrap ${z.total}`} aria-label={`${name} total`} />
      {/* An invisible copy, to measure whether the marker fits. */}
      <span data-marker="" data-probe="" aria-hidden="true" className="tabular invisible absolute right-0 bottom-0 text-[11px] font-semibold whitespace-nowrap">
        {marker}
      </span>
    </span>
  );
  const nameText = (
    <NoWrap truncate data-name="" className={`font-bold ${z.name} ${layout === 'tile' ? 'flex-1' : ''}`}>
      {name}
    </NoWrap>
  );

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={active}
      aria-label={pillLabel(name, raw, before, total, badge)}
      className={`flex w-full min-w-0 items-center text-left text-white disabled:opacity-100 ${z.pill} ${z.height(compact)}`}
      style={{
        background: COLOR_HEX[seat.mp.color],
        boxShadow: active ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
      }}
    >
      <span className={`flex shrink-0 items-center justify-center rounded-full bg-white/22 ${z.emoji}`} aria-hidden="true">
        {seat.player.emoji}
      </span>
      {layout === 'tile' ? (
        <span ref={body} className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1">
            {nameText}
            {badge && <PillBadge badge={badge} pop={crownPop} />}
          </span>
          <span data-bottom-row="" className="flex min-w-0 items-center justify-between gap-1">
            {chip}
            {totalLine}
          </span>
        </span>
      ) : (
        <span ref={body} className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span data-name-col="" className={`flex min-w-0 flex-col items-start ${z.stack}`}>
            <span data-name-line="" className="flex max-w-full min-w-0 items-baseline gap-1.5">
              {nameText}
              {hasFlip7(raw) && badge?.label !== 'Flip 7 · choose' && <NoWrap className="shrink-0 text-[12px] font-extrabold">Flip 7</NoWrap>}
              {sub && <NoWrap className="shrink-0 text-[12px]">{sub}</NoWrap>}
            </span>
            {chip}
          </span>
          <span data-total-area="" className={`flex shrink-0 flex-col items-end ${z.right}`}>
            {badge && <PillBadge badge={badge} pop={crownPop} />}
            {totalLine}
          </span>
        </span>
      )}
    </button>
  );
}

/**
 * FR-8 AC-14: a pill's badge. Rank: white on a dark translucent chip, with the
 * crown on 1st. Status: "Needs 45" and "12 more" the same way; "Leading" dark on
 * white with the crown.
 */
export function PillBadge({ badge, pop = false }: { badge: Badge; pop?: boolean }) {
  const light = badge.kind === 'status' && badge.tone === 'light';
  return (
    <span
      data-badge={badge.kind}
      className={`flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] leading-none font-extrabold ${light ? 'bg-white text-[#1F2430]' : 'bg-black/30 text-white'}`}
    >
      {badge.crown && (
        <span className={pop ? 'crown-pop' : ''}>
          <CrownIcon width={12} height={12} role="img" aria-label="Leader" />
        </span>
      )}
      <NoWrap>{badge.label}</NoWrap>
    </span>
  );
}

/** The round chip: "+26", "−3" (Brutal), "Bust", or "–" when nothing is entered. A −15 shows even on a busted player. */
function chipText(raw: Flip7Raw, pts: number): string {
  if (raw.bust) return pts ? signed(pts) : 'Bust';
  return isEntered(raw) || pts ? signed(pts) : '–';
}

/**
 * FR-8 AC-17: "Bryan, total 138, 169 with this round, 4th". With nothing entered
 * (or an entry that changes nothing), just the total and the badge.
 */
function pillLabel(name: string, raw: Flip7Raw, banked: number, total: number, badge: Badge | null): string {
  const parts = [`${name}, total ${num(banked)}`];
  if (total !== banked) parts.push(`${num(total)} with this round`);
  else if (raw.bust) parts.push('bust this round');
  if (badge) parts.push(badge.label);
  return parts.join(', ');
}
