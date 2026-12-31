import { DECK_COLOR_NAME, DECK_COLORS, DECK_HEX, labelColor, needsOutline, type DeckColor } from '../domain/decks/palette';

/**
 * The deck card palette (§6) as a 6-column grid of swatches, each at least 44 pt, with a check on
 * the selected one. Separate from the player color picker. White, cream and charcoal get an outline
 * so they show on light and dark sheets.
 */
export function DeckColorGrid({
  value,
  onChange,
  colors = DECK_COLORS,
  label = 'Color',
}: {
  value: DeckColor;
  onChange: (c: DeckColor) => void;
  colors?: DeckColor[];
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-2" data-testid="deck-color-grid">
      {colors.map((c) => {
        const on = value === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={DECK_COLOR_NAME[c]}
            onClick={() => onChange(c)}
            className="flex h-11 min-w-11 items-center justify-center rounded-[12px]"
            style={{
              background: DECK_HEX[c],
              boxShadow: [needsOutline(c) || c === 'charcoal' ? 'inset 0 0 0 1.5px var(--border)' : '', on ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : ''].filter(Boolean).join(', ') || undefined,
            }}
          >
            {on && (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={labelColor(c)} strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M5 12l5 5L19 7" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
