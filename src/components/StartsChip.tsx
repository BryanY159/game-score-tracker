import { COLOR_HEX } from '../domain/colors';
import type { TablePlayer } from '../domain/decks/tableSession';
import { NoWrap } from './NoWrap';

/**
 * FR-21 AC-16: "Starts: [Name]" in the end-of-round box. Tapping it moves to the next player in
 * turn order, so the group can pick who starts the next round. A neutral chip: only the emoji
 * disc carries the player's color, so it never looks like a player pill (§6).
 */
export function StartsChip({ players, starter, onPick }: { players: TablePlayer[]; starter: string; onPick: (id: string) => void }) {
  const i = Math.max(
    0,
    players.findIndex((p) => p.id === starter),
  );
  const p = players[i]!;
  const next = players[(i + 1) % players.length]!;
  return (
    <button
      type="button"
      data-starts={p.name}
      aria-label={`Starts: ${p.name}. Tap for ${next.name}`}
      onClick={() => onPick(next.id)}
      className="pointer-events-auto flex [block-size:44px] [max-inline-size:240px] items-center gap-2 rounded-[22px] bg-surface [padding-inline:6px_16px] text-text shadow-[0_0_0_1.5px_var(--border)]"
    >
      <span
        className="flex [block-size:32px] [inline-size:32px] shrink-0 items-center justify-center rounded-full text-[17px]"
        style={{ background: COLOR_HEX[p.color] }}
        aria-hidden="true"
      >
        {p.emoji}
      </span>
      <NoWrap className="shrink-0 text-[15px] font-extrabold">Starts:</NoWrap>
      <NoWrap truncate data-user-text="" className="text-[15px] font-extrabold [min-inline-size:0]">
        {p.name}
      </NoWrap>
    </button>
  );
}
