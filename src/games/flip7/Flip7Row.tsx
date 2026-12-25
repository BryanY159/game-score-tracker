import { CountUp } from '../../components/CountUp';
import { CrownIcon } from '../../components/Icons';
import { NoWrap } from '../../components/NoWrap';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { flip7Score, hasFlip7, isEntered, type Flip7Raw } from './scoring';
import type { Badge } from './badges';
import { num, signed } from '../../domain/targets';

/**
 * One player in the round (mockups Flip7Cards, Flip7Keypad). Tapping the pill
 * selects the player for the card selector; the outlined round-score chip opens
 * the keypad for them (FR-8 AC-7).
 */
export function Flip7Row({
  seat,
  raw,
  total,
  target,
  showTarget,
  active,
  typing,
  compact,
  onSelect,
  onType,
  disabled,
  badge = null,
  crownPop = false,
  points,
}: {
  /** This round's points, round-level (a Brutal −15 included); defaults to the entry's own score. */
  points?: number;
  /** FR-8 AC-14: the rank, or the "more to win" status while anyone is projected over. */
  badge?: Badge | null;
  seat: Seat;
  raw: Flip7Raw;
  total: number;
  target: number;
  showTarget: boolean;
  active: boolean;
  /** The keypad is open for this player: the chip is shown filled. */
  typing: boolean;
  compact: boolean;
  onSelect: () => void;
  onType: () => void;
  disabled: boolean;
  crownPop?: boolean;
}) {
  const name = seat.player.name;
  const pts = points ?? flip7Score(raw);
  const entry = chipText(raw, pts);
  const sub = showTarget ? `to ${target}` : '';
  return (
    <div
      className={`flex w-full items-center gap-2 rounded-[24px] pr-3 pl-1.5 text-white ${compact ? 'h-12' : 'h-[52px] [@media(max-height:700px)]:h-12'}`}
      style={{
        background: COLOR_HEX[seat.mp.color],
        boxShadow: active ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        aria-pressed={active}
        aria-label={`${name}, this round ${entry}, total ${total}${badge ? `, ${badge.label}` : ''}`}
        className="flex h-11 min-w-0 flex-1 items-center gap-2 text-left text-white"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/22 text-xl" aria-hidden="true">
          {seat.player.emoji}
        </span>
        <span className="flex min-w-0 flex-col leading-[1.15]">
          <span className="flex min-w-0 items-center gap-1.5">
            <NoWrap truncate className="text-base font-bold">
              {name}
            </NoWrap>
            {badge && <PillBadge badge={badge} pop={crownPop} />}
            {hasFlip7(raw) && <NoWrap className="text-[12px] font-extrabold">Flip 7</NoWrap>}
          </span>
          {sub && <NoWrap className="text-[12px]">{sub}</NoWrap>}
        </span>
      </button>
      <button
        type="button"
        onClick={onType}
        disabled={disabled}
        aria-label={`Type ${name}'s round score`}
        className="flex h-11 shrink-0 items-center"
      >
        <span
          className={`tabular flex h-8 min-w-[52px] items-center justify-center rounded-2xl px-2.5 text-[15px] font-extrabold ${
            typing ? 'border-2 border-white bg-white text-[#1F2430]' : 'border-[1.5px] border-white/70 bg-white/18 text-white'
          }`}
        >
          {entry}
        </span>
      </button>
      <CountUp
        value={total}
        data-nowrap=""
        className="tabular min-w-12 text-right text-2xl font-extrabold whitespace-nowrap"
        aria-label={`${name} total`}
      />
    </div>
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
 * 56 pt tall. The whole pill is the button (the round chip is under 44 pt) and
 * opens that player's keypad.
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
}: {
  points?: number;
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
  const spoken = raw.bust ? (pts ? `bust ${num(pts)}` : 'bust') : isEntered(raw) || pts ? num(pts) : 'not entered';
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${name}, round ${spoken}, total ${total}${badge ? `, ${badge.label}` : ''}`}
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
        <span className="flex items-center justify-between gap-1">
          <span
            className={`tabular flex h-[22px] min-w-[38px] items-center justify-center rounded-full px-1.5 text-[12px] font-extrabold ${
              active ? 'bg-white text-[#1F2430]' : 'border-[1.5px] border-white/70 bg-white/18 text-white'
            }`}
          >
            {entry}
          </span>
          <CountUp value={total} data-nowrap="" className="tabular text-[21px] leading-none font-extrabold whitespace-nowrap" aria-label={`${name} total`} />
        </span>
      </span>
    </button>
  );
}

/** The round chip: "+26", "−3" (Brutal), "Bust", or "–" when nothing is entered. A −15 shows even on a busted player. */
function chipText(raw: Flip7Raw, pts: number): string {
  if (raw.bust) return pts ? signed(pts) : 'Bust';
  return isEntered(raw) || pts ? signed(pts) : '–';
}
