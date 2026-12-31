import { useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { DECK_HEX, labelColor, needsOutline, type DeckColor } from '../domain/decks/palette';

/** Width × height of each size, in pt. The label is 22 pt for 1–2 characters and 16 pt for 3–4 at `md` (spec §6). */
const SIZES = {
  sm: { w: 32, h: 44, big: 15, small: 11, r: 8 },
  md: { w: 44, h: 60, big: 22, small: 16, r: 10 },
  lg: { w: 120, h: 168, big: 56, small: 40, r: 18 },
} as const;
export type DeckCardSize = keyof typeof SIZES;

/** "10♥" is three characters; emoji count as one. */
export function labelLength(label: string): number {
  return [...label].length;
}

/**
 * FR-21: one card. A rounded tile in a deck palette color with a bold label (white, or dark on the
 * light colors, §6) and a 1.5 pt inner border: white, or the Border token on white and cream cards.
 * Labels never wrap (NFR-6): 3–4 characters use the smaller size. An empty label shows a faint "?".
 */
export function DeckCard({
  label,
  color,
  size = 'md',
  scale = 1,
  className = '',
  style,
  badge,
  ...rest
}: {
  label: string;
  color: DeckColor;
  size?: DeckCardSize;
  /** Table hands shrink as they grow (FR-21 AC-9). */
  scale?: number;
  /** FR-22 AC-2: an action that also counts as a number shows its Number value in the corner. */
  badge?: string;
} & HTMLAttributes<HTMLSpanElement>) {
  const z = SIZES[size];
  const font = (labelLength(label) <= 2 ? z.big : z.small) * scale;
  const text = useRef<HTMLSpanElement>(null);
  // A label that's still too wide for the card (e.g. "WWWW") shrinks to fit, never clipping or wrapping.
  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    el.style.fontSize = `${font}px`;
    const room = z.w * scale - 6 * scale;
    if (el.scrollWidth > room) el.style.fontSize = `${Math.floor((font * room) / el.scrollWidth)}px`;
  }, [label, font, z.w, scale]);
  return (
    <span
      data-deck-card=""
      data-nowrap=""
      className={`tabular relative inline-flex shrink-0 items-center justify-center overflow-hidden leading-none font-extrabold whitespace-nowrap ${className}`}
      style={{
        width: z.w * scale,
        height: z.h * scale,
        borderRadius: z.r * scale,
        background: DECK_HEX[color],
        color: labelColor(color),
        boxShadow: `inset 0 0 0 ${Math.max(1, 1.5 * scale)}px ${needsOutline(color) ? 'var(--border)' : 'rgba(255,255,255,0.85)'}`,
        fontSize: font,
        letterSpacing: labelLength(label) >= 4 ? '-0.03em' : undefined,
        // Suits and other symbols as plain text in the label color, not color emoji (♠ ♥ ♣ ♦).
        fontVariantEmoji: 'text',
        ...style,
      }}
      {...rest}
    >
      <span ref={text} className="whitespace-nowrap" style={{ fontFamily: 'var(--font-deck-card, var(--font-sans))' }}>
        {label || <span className="opacity-45">?</span>}
      </span>
      {badge !== undefined && (
        <span
          data-badge=""
          aria-hidden="true"
          className="absolute flex items-center justify-center rounded-full bg-bg leading-none font-extrabold whitespace-nowrap text-text"
          style={{
            top: 2 * scale,
            left: 2 * scale,
            minWidth: Math.max(12, (size === 'lg' ? 30 : 16) * scale),
            height: Math.max(12, (size === 'lg' ? 30 : 16) * scale),
            padding: `0 ${2 * scale}px`,
            fontSize: Math.max(8, (size === 'lg' ? 18 : 10) * scale),
            letterSpacing: '-0.03em',
          }}
        >
          {badge}
        </span>
      )}
    </span>
  );
}
