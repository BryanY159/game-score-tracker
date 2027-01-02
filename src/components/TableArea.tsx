import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { COLOR_HEX } from '../domain/colors';
import type { Rotation } from '../domain/decks/seating';
import type { TablePlayer } from '../domain/decks/tableSession';
import type { Card } from '../domain/decks/types';
import type { Verdict } from '../domain/decks/rules/regret';
import { logLayout, useLayoutDebug } from '../debug/layoutDebug';
import { areaLook, type AreaTone } from './areaTone';
import { DeckCard } from './DeckCard';
import { NoWrap } from './NoWrap';

/** FR-21 AC-12: hold this long on empty space to go out. */
export const HOLD_OUT_MS = 600;
/** The ring appears this far into a press. Letting go once it shows cancels: no draw, no out. */
export const RING_AFTER_MS = 150;
const MOVE_SLOP = 10;
/** Areas shorter than this (in their own frame) put Undo in the header. */
/** FR-21 AC-8: under this facing width the header stacks the name over the status. */
export const NARROW_AREA = 180;
const SHORT_AREA = 260;
/** A press on a card longer than this is a hold, not a tap. */
const CARD_TAP_MS = 500;
/** Room inside the scrolling hand for the lifted card and the outlines (3 pt + 2 pt offset). */
const HAND_PAD = 6;
/** Table cards: 64 × 88 pt, shrinking to 44 pt wide as the hand grows (AC-9). */
const CARD = { w: 64, h: 88, gap: 6, min: 44 / 64 };
/** FR-22 AC-8: the Resolving slot's card, a little larger than a full-size hand card. */
const SLOT_CARD_W = 72;
/** At least this wide (in the area's own frame), the slot sits beside the hand; narrower, above it. */
const SLOT_BESIDE = 300;

/** FR-22 AC-8: the action card being resolved, with its effect and what's needed. */
export interface ResolvingCard {
  card: Card;
  /** The effect, short: "Swap", "Draw 2". */
  title: string;
  /** A combo card's step: "Step 2 of 3" (2026-12-31). */
  of?: string;
  /** What's needed or what happened: "Hold a player", "On Bo". */
  step: string;
  badge?: string;
  /** Set while it slides away: to the discard pile, or into a hand. */
  leaving?: 'discard' | 'hand';
}

/** Largest scale (down to the 44 pt minimum) at which `n` cards fit in `w × h`; past that the hand scrolls. */
/** The widest status tag an area shows (FR-21, FR-22): the stacked/row choice allows for it. */
const WIDEST_STATUS = 'Pick a player';

export function handScale(n: number, w: number, h: number): number {
  if (!n || w <= 0 || h <= 0) return 1;
  for (let s = 1; s > CARD.min; s -= 0.025) {
    const cw = CARD.w * s;
    const gap = CARD.gap * s;
    const cols = Math.max(1, Math.floor((w + gap) / (cw + gap)));
    const rows = Math.ceil(n / cols);
    if (rows * (CARD.h * s + gap) - gap <= h) return s;
  }
  return CARD.min;
}

/** Turns a screen point into the rotated area's own coordinates (for the hold ring under the finger). */
function localPoint(el: HTMLElement, rotation: Rotation, clientX: number, clientY: number, w: number, h: number) {
  const r = el.getBoundingClientRect();
  const dx = clientX - (r.left + r.width / 2);
  const dy = clientY - (r.top + r.height / 2);
  const t = (rotation * Math.PI) / 180;
  return {
    x: w / 2 + dx * Math.cos(t) + dy * Math.sin(t),
    y: h / 2 - dx * Math.sin(t) + dy * Math.cos(t),
  };
}

/**
 * FR-21 AC-9: one player's area. Rotated to face its player; the active area has the selection
 * ring and a lighter background, and nothing is dimmed. Tap empty space to draw, hold to go out.
 */
export function TableArea({
  player,
  rotation,
  active,
  status,
  hand,
  newest,
  onTap,
  onHold,
  footer,
  overlay,
  onCard,
  liftedId,
  targetLabel,
  onTarget,
  info,
  info2,
  picking = false,
  badgeOf,
  pickable,
  resolving,
  tone,
  verdict,
}: {
  player: TablePlayer;
  rotation: Rotation;
  active: boolean;
  /** Your turn / Waiting / Out / Pick a player; none during the Seats step. */
  status?: string;
  hand: Card[];
  /** The card that just landed, highlighted for about a second. */
  newest: string | null;
  /** A tap on empty space, with the event's own timestamp (for the 500 ms gate). */
  onTap?: (at: number) => void;
  onHold?: () => void;
  /** A row under the hand: the labeled Undo button. Kept out of the header, which is narrow in 3-player strips. */
  footer?: ReactNode;
  /** Over the hand: the Seats step's arrow, the "Dealt 2 by Sam" note, the center menu. */
  overlay?: ReactNode;
  onCard?: (id: string) => void;
  liftedId?: string | null;
  /** "Hold to deal 2": the whole area is a target. */
  targetLabel?: string;
  onTarget?: () => void;
  /** FR-22 AC-8: lines under the header (totals, bust reason, shields, the modifier note). */
  info?: ReactNode;
  /** A second info row, under the first (a bust note with its score, 2026-12-31). */
  info2?: ReactNode;
  /** FR-22: this area's cards are being picked (swap, discard): they're outlined as targets. */
  picking?: boolean;
  /** FR-22: the corner badge of a card that also counts as a number. */
  badgeOf?: (c: Card) => string | undefined;
  /** While picking, only these cards can be tapped (Shields can't be stolen, for example). */
  pickable?: (c: Card) => boolean;
  /** FR-22 AC-8: the Resolving slot, beside the hand (or above it in a narrow area). */
  resolving?: ResolvingCard | null;
  /** 2027-01-02: the player is out (stayed or put out) or busted: the area is tinted (see areaLook). */
  tone?: AreaTone | null;
  /** 2027-01-02: the regret tracker's verdict on this player's stay, as a chip under the hand. */
  verdict?: Verdict | null;
}) {
  const look = areaLook(tone, active);
  const cell = useRef<HTMLDivElement>(null);
  const handBox = useRef<HTMLDivElement>(null);
  const handWrap = useRef<HTMLDivElement>(null);
  const [wrap, setWrap] = useState({ w: 0, h: 0 });
  const wrapH = wrap.h;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [handSize, setHandSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      if (cell.current) setSize({ w: cell.current.clientWidth, h: cell.current.clientHeight });
      if (handBox.current) setHandSize({ w: handBox.current.clientWidth, h: handBox.current.clientHeight });
      const hw = handWrap.current;
      if (hw) setWrap((s) => (s.w === hw.clientWidth && s.h === hw.clientHeight ? s : { w: hw.clientWidth, h: hw.clientHeight }));
    };
    // Measure before the first paint too: until the observer's first callback the rotated frame
    // has no size, and its cards would sit off-screen for a frame.
    measure();
    const ro = new ResizeObserver(measure);
    if (cell.current) ro.observe(cell.current);
    if (handBox.current) ro.observe(handBox.current);
    if (handWrap.current) ro.observe(handWrap.current);
    return () => ro.disconnect();
  }, []);
  // Also before every paint: a layout switch resizes the cell in the same render, and the observer
  // only reports it a frame later, so for a frame the rotated frame kept its old size and its labels
  // spilled out (2026-12-31). Only a real change sets state, so this settles at once. No deps on
  // purpose: the cell's size comes from the parent's grid, not from a prop here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = cell.current;
    if (!el) return;
    const next = { w: el.clientWidth, h: el.clientHeight };
    setSize((s) => (s.w === next.w && s.h === next.h ? s : next));
  });
  const sideways = rotation === 90 || rotation === 270;
  const w = sideways ? size.h : size.w;
  const h = sideways ? size.w : size.h;
  // A short area (4 players on a phone) can't spare a row for Undo: it takes the status tag's place,
  // which its label already explains ("Undo out"). Tall areas keep both.
  const inHeader = !!footer && h < SHORT_AREA;
  // The regret tracker's chip (2027-01-02): under the hand, or at the end of the info row in a short
  // area, where a row of its own would take the hand's room.
  const chipInInfo = !!verdict && !!info && h < SHORT_AREA;
  // Also stacked when the name would otherwise truncate (a long name beside a status and Undo).
  // 2026-12-31 flutter fix: the choice comes from the unstacked row's own width, measured off-screen
  // from its content alone, so the choice can't change what it's based on (no back and forth).
  const nameRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLSpanElement>(null);
  const [need, setNeed] = useState(0);
  useLayoutEffect(() => {
    const m = measureRef.current;
    if (!m) return;
    // Layout widths, in the rotated frame's own terms.
    const footW = inHeader && footRef.current ? footRef.current.offsetWidth + 8 : 0;
    const next = Math.ceil(m.scrollWidth + footW + 24);
    if (next !== need) setNeed(next);
  }, [player.name, status, inHeader, footer, need]);
  const narrow = w > 0 && (w < NARROW_AREA || need > w);
  const scale = handScale(hand.length, handSize.w - 2 * HAND_PAD, handSize.h - 2 * HAND_PAD);
  // The Resolving slot sits beside the hand when there's room across, else above it. Its card is a
  // little larger than the hand's, but never taller than the room it has: the hand always keeps its space.
  const beside = w >= SLOT_BESIDE;
  const slotRoom = beside ? wrapH : wrapH / 2;
  // Sized from the hand row's whole box, which the slot can't change (2027-01-02 flicker fix): sized
  // from the hand's own scale, the slot narrowed the hand, which shrank its scale, which shrank the
  // slot, which widened the hand again, a pixel back and forth for as long as the slot showed.
  const wrapScale = handScale(hand.length, wrap.w - 2 * HAND_PAD, wrap.h - 2 * HAND_PAD);
  const slotW = Math.max(36, Math.min(SLOT_CARD_W, CARD.w * wrapScale * 1.15, (slotRoom * 44) / 60));
  // The layout choices this area made, as one class: the flicker test (2027-01-02) watches it, and
  // Layout debug logs each switch and resize.
  const layoutClass = [narrow ? 'stacked' : 'row', inHeader ? 'undo-head' : 'undo-foot', beside ? 'beside' : 'above', chipInInfo ? 'chip-info' : 'chip-foot'].join(' ');
  const debug = useLayoutDebug();
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current !== null && seen.current !== layoutClass) logLayout(player.name, 'switch', `${seen.current} → ${layoutClass}`);
    seen.current = layoutClass;
  }, [layoutClass, player.name]);
  const seenSize = useRef<string | null>(null);
  useEffect(() => {
    const now = `${Math.round(w)}×${Math.round(h)} hand ${Math.round(handSize.w)}×${Math.round(handSize.h)}`;
    if (seenSize.current !== null && seenSize.current !== now) logLayout(player.name, 'resize', now);
    seenSize.current = now;
  }, [w, h, handSize.w, handSize.h, player.name]);

  // Tap to draw; hold 0.6 s to go out, with a ring filling under the finger.
  const press = useRef<{
    x: number;
    y: number;
    id: number;
    timers: ReturnType<typeof setTimeout>[];
    /** The ring is showing (a hold, not a tap). */
    holding: boolean;
  } | null>(null);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const cancel = () => {
    press.current?.timers.forEach(clearTimeout);
    press.current = null;
    setRing(null);
  };
  useEffect(() => cancel, []);
  const inner = useRef<HTMLDivElement>(null);
  const cardDown = useRef<number | null>(null);
  const live = !!(onTap || onHold);

  const nameEl = (
    <NoWrap ref={nameRef} truncate className={`min-w-0 font-extrabold ${narrow ? 'max-w-full text-[17px]' : 'text-[19px]'}`}>
      {player.name}
    </NoWrap>
  );
  // The unstacked header row, measured off-screen (never shown, never read out).
  const measurer = (
    <div ref={measureRef} aria-hidden="true" className="invisible pointer-events-none absolute top-0 left-0 flex w-max items-center gap-2 whitespace-nowrap" data-measure="">
      <span className="h-10 w-10 shrink-0" />
      <span className="text-[19px] font-extrabold">{player.name}</span>
      {/* 2027-01-02 flicker fix: as wide as the widest status the area can show, not the one showing,
          so a status change (Pick a player → Your turn while an automatic pick shows) can't switch
          the area between stacked and row. */}
      {status && !inHeader && (
        <span className="grid">
          {[status, WIDEST_STATUS].map((t, i) => (
            <span key={i} className="rounded-full px-2.5 py-1 text-[13px] font-extrabold [grid-area:1/1]">
              {t}
            </span>
          ))}
        </span>
      )}
    </div>
  );
  const statusEl =
    status &&
    (inHeader ? (
      <span data-status="" className="sr-only">
        {status}
      </span>
    ) : (
      <NoWrap
        data-status=""
        className={`shrink-0 rounded-full font-extrabold ${narrow ? 'px-2 py-0.5 text-[12px]' : 'px-2.5 py-1 text-[13px]'} ${look.tag}`}
      >
        {status}
      </NoWrap>
    ));

  return (
    <div
      ref={cell}
      className="relative h-full w-full min-w-0 overflow-hidden rounded-[24px]"
      data-area={player.name}
      data-layout-class={layoutClass}
      style={{
        boxShadow: active ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
        ...(debug ? { outline: '2px dashed var(--color-blue)', outlineOffset: -2 } : {}),
      }}
    >
      <div
        ref={inner}
        data-rotation={rotation}
        {...(tone ? { 'data-tone': tone } : {})}
        className="absolute top-1/2 left-1/2 flex flex-col gap-2 p-3 transition-[background-color] duration-150 select-none"
        style={{
          width: w,
          height: h,
          transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
          background: look.background,
          // Tailwind's text-text-2 reads --color-text-2, which resolves at the root: set both here.
          ['--text-2' as string]: look.note,
          ['--color-text-2' as string]: look.note,
          touchAction: 'none',
          WebkitTouchCallout: 'none',
        }}
        onPointerDown={(e) => {
          if (!live || targetLabel) return;
          // Cards and buttons have their own taps; holding a card does nothing.
          if ((e.target as HTMLElement).closest('button, [data-deck-card]')) return;
          cancel();
          const p = localPoint(inner.current!, rotation, e.clientX, e.clientY, w, h);
          const ringAt = setTimeout(() => {
            if (press.current) press.current.holding = true;
            setRing(p);
          }, RING_AFTER_MS);
          const outAt = setTimeout(() => {
            cancel();
            onHold?.();
          }, HOLD_OUT_MS);
          press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, timers: [ringAt, outAt], holding: false };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_SLOP) cancel();
        }}
        onPointerUp={(e) => {
          const p = press.current;
          if (!p || p.id !== e.pointerId) return;
          const holding = p.holding;
          cancel();
          if (!holding) onTap?.(e.timeStamp);
        }}
        onPointerCancel={cancel}
        onPointerLeave={cancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[22px]" style={{ background: COLOR_HEX[player.color] }} aria-hidden="true">
            {player.emoji}
          </span>
          {/* A narrow area (under ~180 pt across) stacks the name over the status, so the name keeps its room. */}
          {narrow ? (
            <div className="flex min-w-0 flex-col items-start gap-0.5" data-stacked="">
              {nameEl}
              {statusEl}
            </div>
          ) : (
            <>
              {nameEl}
              {statusEl}
            </>
          )}
          {inHeader && (
            <>
              <span className="flex-1" />
              <span ref={footRef} className="flex shrink-0">
                {footer}
              </span>
            </>
          )}
        </div>
        {measurer}
        {info && (
          // A fixed height: a Shield's emoji or a badge can't make this row (and the hand under it) jump.
          <div className="-mt-1 flex h-6 min-w-0 shrink-0 items-center gap-2 overflow-hidden leading-none" data-info="">
            {info}
            {chipInInfo && (
              <>
                <span className="flex-1" />
                <VerdictChip v={verdict!} compact />
              </>
            )}
          </div>
        )}
        {info2 && (
          <div className="-mt-1 flex h-6 min-w-0 shrink-0 items-center gap-2 overflow-hidden leading-none" data-info2="">
            {info2}
          </div>
        )}
        <div ref={handWrap} className={`flex min-h-0 min-w-0 flex-1 gap-2 ${beside ? 'flex-row' : 'flex-col'}`}>
          {resolving && <ResolvingSlot r={resolving} cardW={slotW} />}
          {/* Never sideways: a scrollbar coming and going can't resize the hand (2026-12-31 flutter fix). */}
          <div
            ref={handBox}
            className="relative min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label={`${player.name}'s hand`}
            role="group"
          >
            <div
              className="flex flex-wrap content-start transition-opacity duration-150"
              data-hand-cards=""
              style={{ gap: CARD.gap * scale, padding: HAND_PAD, opacity: look.handOpacity }}
            >
              {hand.map((c) => {
                const lifted = c.id === liftedId;
                const canPick = picking && (!pickable || pickable(c));
                const tappable = !!onCard && (!picking || canPick);
                return (
                  <DeckCard
                    key={c.id}
                    label={c.label}
                    color={c.color}
                    scale={(scale * CARD.w) / 44}
                    badge={badgeOf?.(c)}
                    className={c.id === newest ? 'deck-flip deck-newest' : ''}
                    role={tappable ? 'button' : undefined}
                    aria-label={`Card ${c.label}`}
                    aria-pressed={tappable ? lifted : undefined}
                    aria-disabled={onCard && !tappable ? true : undefined}
                    onPointerDown={(e) => (cardDown.current = e.timeStamp)}
                    onClick={
                      tappable
                        ? (e) => {
                            // Holding a card does nothing (AC-12): a long press isn't a tap.
                            if (cardDown.current !== null && e.timeStamp - cardDown.current > CARD_TAP_MS) return;
                            onCard!(c.id);
                          }
                        : undefined
                    }
                    style={{
                      outline: lifted ? '3px solid var(--text)' : canPick ? '3px solid var(--color-blue)' : undefined,
                      opacity: picking && !canPick ? 0.45 : undefined,
                      outlineOffset: 2,
                      transition: 'transform 120ms',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
        {((verdict && !chipInInfo) || (footer && !inHeader)) && (
          <div className="flex shrink-0 items-center justify-between gap-2">
            {verdict && !chipInInfo ? <VerdictChip v={verdict} /> : <span />}
            {footer && !inHeader && <div className="flex shrink-0 justify-end gap-2">{footer}</div>}
          </div>
        )}
        {ring && <HoldRing x={ring.x} y={ring.y} />}
        {/* Below the header, so the name and status stay readable. */}
        {overlay && <div className="pointer-events-none absolute inset-x-3 top-[60px] bottom-3">{overlay}</div>}
      </div>
      {/* The out and bust border, inset 1.5 pt; the targeting ring and label draw over it. */}
      <div
        aria-hidden="true"
        data-tone-border=""
        className="pointer-events-none absolute inset-0 rounded-[24px] transition-[box-shadow] duration-150"
        style={{ boxShadow: look.border ? `inset 0 0 0 1.5px ${look.border}` : 'none' }}
      />
      {targetLabel && onTarget && (
        <HoldTarget label={`${player.name}: ${targetLabel}`} text={targetLabel} rotation={rotation} onPick={onTarget} away={resolving ? awayFrom(rotation, beside) : null} />
      )}
    </div>
  );
}

/**
 * Picking a player (2026-12-31): hold the area for 0.6 s, with the same ring as staying; letting go
 * early cancels, and a tap does nothing. The keyboard (Enter or Space) still picks at once.
 */
/**
 * Where the target's label goes when this area also shows its Resolving slot (2026-12-31): over the
 * hand, so the slot's step stays readable. The slot is first in the rotated frame (left of the hand,
 * or above it), so the label goes to the frame's far end, in screen terms.
 */
function awayFrom(rotation: Rotation, beside: boolean): string {
  const ROW: Record<Rotation, string> = { 0: 'justify-end pr-6', 180: 'justify-start pl-6', 90: 'items-end pb-6', 270: 'items-start pt-6' };
  const COL: Record<Rotation, string> = { 0: 'items-end pb-6', 180: 'items-start pt-6', 90: 'justify-start pl-6', 270: 'justify-end pr-6' };
  return (beside ? ROW : COL)[rotation];
}
function HoldTarget({ label, text, rotation, onPick, away }: { label: string; text: string; rotation: Rotation; onPick: () => void; away?: string | null }) {
  const press = useRef<{ x: number; y: number; id: number; timers: ReturnType<typeof setTimeout>[] } | null>(null);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const cancel = () => {
    press.current?.timers.forEach(clearTimeout);
    press.current = null;
    setRing(null);
  };
  useEffect(() => cancel, []);
  return (
    <button
      type="button"
      aria-label={label}
      data-hold-target=""
      onClick={(e) => {
        if (e.detail === 0) onPick();
      }}
      onPointerDown={(e) => {
        cancel();
        const box = e.currentTarget.getBoundingClientRect();
        const at = { x: e.clientX - box.left, y: e.clientY - box.top };
        const ringAt = setTimeout(() => setRing(at), RING_AFTER_MS);
        const pickAt = setTimeout(() => {
          cancel();
          onPick();
        }, HOLD_OUT_MS);
        press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, timers: [ringAt, pickAt] };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_SLOP) cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`absolute inset-0 z-10 flex rounded-[24px] select-none ${away ?? ''} ${away?.startsWith('justify') ? 'items-center' : away ? 'justify-center' : 'items-center justify-center'}`}
      style={{ boxShadow: 'inset 0 0 0 4px var(--color-blue)', touchAction: 'none', WebkitTouchCallout: 'none' }}
    >
      <span className="rounded-full bg-blue px-4 py-2 text-[17px] font-extrabold text-white" style={{ transform: `rotate(${rotation}deg)` }}>
        <NoWrap>{text}</NoWrap>
      </span>
      {ring && <HoldRing x={ring.x} y={ring.y} />}
    </button>
  );
}

/**
 * FR-22 AC-8: the card being resolved, with its effect and the step under it. It pops in, and slides
 * up toward the table's center (the discard pile) or down into a hand as it goes. Reduce Motion: none.
 */
function ResolvingSlot({ r, cardW }: { r: ResolvingCard; cardW: number }) {
  const anim = r.leaving ? (r.leaving === 'hand' ? 'resolve-to-hand' : 'resolve-to-discard') : 'resolve-in';
  return (
    <div
      role="status"
      aria-label={`Resolving ${r.card.label}: ${r.of ? `${r.of} · ` : ''}${r.title} · ${r.step}`}
      data-resolving={r.card.label}
      {...(r.leaving ? { 'data-leaving': r.leaving } : {})}
      className="flex min-w-0 shrink-0 items-center gap-2"
      style={{ paddingInline: HAND_PAD }}
    >
      <DeckCard key={`${r.card.id}-${r.leaving ?? ''}`} label={r.card.label} color={r.card.color} scale={cardW / 44} badge={r.badge} className={anim} aria-hidden="true" />
      <div className="flex min-w-0 flex-col items-start">
        {r.of && (
          <NoWrap className="text-[12px] leading-tight font-extrabold text-text-2" data-resolving-of="">
            {r.of}
          </NoWrap>
        )}
        <NoWrap className="text-[15px] font-extrabold" data-resolving-title="">
          {r.title}
        </NoWrap>
        <NoWrap truncate data-user-text="" className="max-w-full text-[13px] font-bold text-text-2" data-resolving-step="">
          {r.step}
        </NoWrap>
      </div>
    </div>
  );
}

/** The ring that fills while holding to go out (AC-12). With Reduce Motion it shows full at once. */
function HoldRing({ x, y }: { x: number; y: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFull(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <svg data-hold-ring="" width={76} height={76} viewBox="0 0 76 76" aria-hidden="true" className="pointer-events-none absolute" style={{ left: x - 38, top: y - 38 }}>
      <circle cx={38} cy={38} r={r} fill="none" stroke="var(--border)" strokeWidth={6} />
      <circle
        cx={38}
        cy={38}
        r={r}
        fill="none"
        stroke="var(--text)"
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={full ? 0 : c}
        transform="rotate(-90 38 38)"
        style={{ transition: `stroke-dashoffset ${HOLD_OUT_MS - RING_AFTER_MS}ms linear` }}
      />
    </svg>
  );
}

/**
 * The regret tracker's chip (2027-01-02): a copy of the card, small, and the emoji. Amber for a
 * Regret, green for a Good call; no text except Last round, when it's from the round before.
 */
function VerdictChip({ v, compact = false }: { v: Verdict; compact?: boolean }) {
  const regret = v.kind === 'regret';
  const name = `${regret ? 'Regret' : 'Good call'}: ${v.card.label}${v.last ? ', last round' : ''}`;
  return (
    <span
      role="img"
      aria-label={name}
      data-verdict={v.kind}
      {...(v.last ? { 'data-verdict-last': '' } : {})}
      className={`flex ${compact ? 'h-6' : 'h-7'} shrink-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-1 ${regret ? 'bg-gold text-black' : 'bg-green text-white'}`}
    >
      <DeckCard label={v.card.label} color={v.card.color} scale={compact ? 0.33 : 0.4} aria-hidden="true" />
      <span className="text-[15px] leading-none" aria-hidden="true">
        {regret ? '😩' : '😌'}
      </span>
      {v.last && (
        <NoWrap className="text-[12px] font-extrabold" aria-hidden="true">
          Last round
        </NoWrap>
      )}
    </span>
  );
}
