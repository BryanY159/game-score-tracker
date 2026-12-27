import { useLayoutEffect, useRef, useState } from 'react';
import { CountUp } from '../../components/CountUp';
import { CrownIcon } from '../../components/Icons';
import { NoWrap } from '../../components/NoWrap';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { flip7Score, hasFlip7, isEntered, type Flip7Raw } from './scoring';
import type { Badge } from './badges';
import { num, signed } from '../../domain/targets';

/**
 * One player in the round (mockup Flip7Cards). The whole pill is one button:
 * tapping it, the round chip included, selects the player for the card selector
 * (FR-8 AC-7). The chip only shows the round score.
 */
export function Flip7Row({
  seat,
  raw,
  total,
  target,
  showTarget,
  active,
  compact,
  onSelect,
  disabled,
  badge = null,
  crownPop = false,
  points,
  banked,
}: {
  /** This round's points, round-level (a Brutal −15 included); defaults to the entry's own score. */
  points?: number;
  /** FR-8 AC-17: the total from confirmed rounds; `total` is then the projected total. Defaults to `total`. */
  banked?: number;
  /** FR-8 AC-14: the rank, or the "more to win" status while anyone is projected over. */
  badge?: Badge | null;
  seat: Seat;
  raw: Flip7Raw;
  total: number;
  target: number;
  showTarget: boolean;
  active: boolean;
  compact: boolean;
  onSelect: () => void;
  disabled: boolean;
  crownPop?: boolean;
}) {
  const name = seat.player.name;
  const pts = points ?? flip7Score(raw);
  const entry = chipText(raw, pts);
  const sub = showTarget ? `to ${target}` : '';
  const before = banked ?? total;
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={active}
      aria-label={pillLabel(name, raw, before, total, badge)}
      className={`flex w-full items-center gap-2 rounded-[24px] pr-3 pl-1.5 text-left text-white disabled:opacity-100 ${compact ? 'h-12' : 'h-[52px] [@media(max-height:700px)]:h-12'}`}
      style={{
        background: COLOR_HEX[seat.mp.color],
        boxShadow: active ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
      }}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/22 text-xl" aria-hidden="true">
        {seat.player.emoji}
      </span>
      <span data-name-col="" className="flex min-w-[72px] flex-1 flex-col leading-[1.15]">
        <span className="flex min-w-0 items-center gap-1.5">
          <NoWrap truncate className="text-base font-bold">
            {name}
          </NoWrap>
          {badge && <PillBadge badge={badge} pop={crownPop} />}
          {hasFlip7(raw) && badge?.label !== 'Flip 7 · choose' && <NoWrap className="text-[12px] font-extrabold">Flip 7</NoWrap>}
        </span>
        {sub && <NoWrap className="text-[12px]">{sub}</NoWrap>}
      </span>
      <ChipAndTotal name={name} entry={entry} active={active} banked={before} total={total} size="row" />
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

/**
 * FR-8 AC-14: the half-width pill for 4 or more players on the iPhone. About
 * 56 pt tall. The whole pill is the button and selects that player for the
 * card selector.
 */
export function Flip7Tile({
  seat,
  raw,
  total,
  badge,
  crownPop = false,
  active,
  disabled,
  onOpen,
  points,
  banked,
}: {
  points?: number;
  /** FR-8 AC-17: the total from confirmed rounds; `total` is then the projected total. */
  banked?: number;
  seat: Seat;
  raw: Flip7Raw;
  total: number;
  badge: Badge | null;
  crownPop?: boolean;
  /** Being entered: the light ring, and the round chip turns solid white. */
  active: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  const name = seat.player.name;
  const pts = points ?? flip7Score(raw);
  const entry = chipText(raw, pts);
  const before = banked ?? total;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      aria-pressed={active}
      aria-label={pillLabel(name, raw, before, total, badge)}
      className="flex h-14 w-full min-w-0 items-center gap-2 rounded-[20px] pr-2.5 pl-1.5 text-left text-white disabled:opacity-100"
      style={{
        background: COLOR_HEX[seat.mp.color],
        boxShadow: active ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
      }}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/22 text-[17px]" aria-hidden="true">
        {seat.player.emoji}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1">
          <NoWrap truncate className="flex-1 text-[14px] leading-tight font-bold">
            {name}
          </NoWrap>
          {badge && <PillBadge badge={badge} pop={crownPop} />}
        </span>
        <ChipAndTotal name={name} entry={entry} active={active} banked={before} total={total} size="tile" />
      </span>
    </button>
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

/**
 * The round chip, then the total. While the projected total differs from the banked
 * one, the banked total shows small before it: "138 → 169" (FR-8 AC-17). If that
 * doesn't fit on the line, only the small part is hidden (NFR-6): the chip and the
 * big total never shrink, wrap or cut off.
 */
function ChipAndTotal({ name, entry, active, banked, total, size }: { name: string; entry: string; active: boolean; banked: number; total: number; size: 'row' | 'tile' }) {
  const row = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(true);
  const moved = total !== banked;
  // Measured from widths that don't depend on whether the marker is showing, so it can't flip back and forth.
  useLayoutEffect(() => {
    const el = row.current;
    const p = probe.current;
    if (!el || !p) return;
    const measure = () => {
      const need = p.offsetWidth; // the marker and its gap
      const shown = el.querySelector<HTMLElement>('[data-marker]:not([data-probe])');
      const shownWidth = shown ? shown.offsetWidth + 4 : 0;
      let slack: number;
      if (size === 'tile') {
        // The tile's bottom row has a fixed width: chip, then the total on the right.
        const chip = el.querySelector<HTMLElement>('[data-round-chip]')!;
        const big = el.querySelector<HTMLElement>('[data-value]')!;
        slack = el.clientWidth - chip.offsetWidth - big.offsetWidth - 4;
      } else {
        // A full-width row: the marker is the lowest priority, so it shows only while the whole name
        // (and its badge) still fits beside it.
        const nameCol = el.parentElement?.querySelector<HTMLElement>('[data-name-col]');
        const nameEl = nameCol?.querySelector<HTMLElement>('[data-user-text]');
        const top = nameEl?.parentElement;
        if (!nameCol || !nameEl || !top) slack = Infinity;
        else {
          const gap = parseFloat(getComputedStyle(top).columnGap || '0');
          const others = [...top.children].filter((c) => c !== nameEl).reduce((a, c) => a + (c as HTMLElement).offsetWidth + gap, 0);
          slack = nameCol.offsetWidth + shownWidth - (nameEl.scrollWidth + others);
        }
      }
      setFits(need <= slack + 0.5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    for (const c of el.querySelectorAll('[data-value], [data-round-chip]')) ro.observe(c);
    return () => ro.disconnect();
  }, [size, banked, total, entry]);
  const marker = `${num(banked)} →`;
  const chip =
    size === 'row'
      ? `tabular flex h-8 min-w-[52px] shrink-0 items-center justify-center rounded-2xl px-2.5 text-[15px] font-extrabold ${
          active ? 'border-2 border-white bg-white text-[#1F2430]' : 'border-[1.5px] border-white/70 bg-white/18 text-white'
        }`
      : `tabular flex h-[22px] min-w-[38px] shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-extrabold ${
          active ? 'bg-white text-[#1F2430]' : 'border-[1.5px] border-white/70 bg-white/18 text-white'
        }`;
  return (
    <span ref={row} className={`relative flex items-center ${size === 'row' ? 'shrink-0 gap-2' : 'min-w-0 flex-1 justify-between gap-1'}`}>
      {/* The round chip: display only (no keypad in Flip 7). Solid white while this player is being entered. */}
      <span data-round-chip="" className={chip}>
        {entry}
      </span>
      <span className="flex shrink-0 items-baseline justify-end gap-1">
        {moved && fits && (
          <span data-marker="" data-nowrap="" aria-hidden="true" className="tabular text-[11px] font-semibold whitespace-nowrap text-white/80">
            {marker}
          </span>
        )}
        <CountUp
          value={total}
          data-nowrap=""
          className={size === 'row' ? 'tabular min-w-12 text-right text-2xl font-extrabold whitespace-nowrap' : 'tabular text-[21px] leading-none font-extrabold whitespace-nowrap'}
          aria-label={`${name} total`}
        />
      </span>
      {/* An invisible copy, to measure whether the marker fits. */}
      <span ref={probe} data-marker="" data-probe="" aria-hidden="true" className="tabular invisible absolute top-0 left-0 pr-1 text-[11px] font-semibold whitespace-nowrap">
        {marker}
      </span>
    </span>
  );
}
