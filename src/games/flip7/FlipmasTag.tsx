import { NoWrap } from '../../components/NoWrap';
import type { Match } from '../../domain/types';
import { editionOf } from './scoring';

/** A small tag on 12 Days of Flipmas games, in Results and History (FR-8 AC-10). Nothing for Classic or other games. */
export function FlipmasTag({ match }: { match: Match }) {
  if (match.gameKey !== 'flip7' || editionOf(match.settings) !== 'flipmas') return null;
  return (
    <NoWrap
      aria-label="12 Days of Flipmas edition"
      className="inline-flex h-6 shrink-0 items-center rounded-full border-[1.5px] border-border px-2 text-[12px] font-extrabold text-text"
    >
      Flipmas
    </NoWrap>
  );
}
