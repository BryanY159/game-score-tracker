import { NoWrap } from '../../components/NoWrap';
import type { Match } from '../../domain/types';
import { rulesOf } from './scoring';

/** The edition's tag text: "Flipmas", "Vengeance" or "Vengeance · Brutal"; nothing for Classic or other games. */
export function editionTag(match: Match): string | undefined {
  if (match.gameKey !== 'flip7') return undefined;
  const r = rulesOf(match.settings);
  if (r.edition === 'flipmas') return 'Flipmas';
  if (r.edition === 'vengeance') return r.brutal ? 'Vengeance · Brutal' : 'Vengeance';
  return undefined;
}

/** A small edition tag in Results and History (FR-8 AC-10, AC-15). Nothing for Classic or other games. */
export function FlipmasTag({ match }: { match: Match }) {
  const tag = editionTag(match);
  if (!tag) return null;
  const label = tag === 'Flipmas' ? '12 Days of Flipmas edition' : tag === 'Vengeance' ? 'With a Vengeance edition' : 'With a Vengeance edition, Brutal Mode';
  return (
    <NoWrap
      aria-label={label}
      className="inline-flex h-6 shrink-0 items-center rounded-full border-[1.5px] border-border px-2 text-[12px] font-extrabold text-text"
    >
      {tag}
    </NoWrap>
  );
}
