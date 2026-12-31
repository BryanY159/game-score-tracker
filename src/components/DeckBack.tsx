import { NoWrap } from './NoWrap';

/** FR-21: the face-down deck. Neutral charcoal (a button, never a player color), with an optional line of text. */
/** `text` lines are stacked, each on one line (NFR-6), e.g. ["Empty", "Shuffle in"]. */
export function DeckBack({ width, height, text = [] }: { width: number; height: number; text?: string[] }) {
  return (
    <span
      data-deck-back=""
      className="relative flex shrink-0 flex-col items-center justify-center gap-1 rounded-[18px] bg-btn text-btn-text"
      style={{ width, height, boxShadow: 'inset 0 0 0 5px var(--btn), inset 0 0 0 6.5px rgba(255,255,255,0.35)' }}
    >
      {text.map((t, i) => (
        <NoWrap key={t} className={`px-2 font-extrabold ${i === 0 ? 'text-[17px]' : 'text-[14px] opacity-80'}`}>
          {t}
        </NoWrap>
      ))}
    </span>
  );
}
