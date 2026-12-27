import { useRef } from 'react';
import { NoWrap } from '../../components/NoWrap';
import { Sheet } from '../../components/Sheet';
import { Avatar } from '../../components/PlayerPill';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { signed } from '../../domain/targets';
import { key, useShortcuts } from '../../hooks/useShortcuts';
import { canTransfer, hasHand } from './transfer';
import type { Flip7Raw } from './scoring';

/**
 * FR-8 AC-18: "Transfer [Name]'s hand". Every other player in seat order, with their hand's score this
 * round ("+41", "Bust" or "—"). Picking one moves or swaps the hands; a player is dimmed when neither
 * has a hand. iPad keyboard: the arrows and Enter pick a player, Esc closes.
 */
export function TransferSheet({
  from,
  seats,
  raws,
  points,
  onPick,
  onClose,
}: {
  from: string;
  seats: Seat[];
  raws: Record<string, Flip7Raw>;
  /** Each player's round score as entered. */
  points: Record<string, number>;
  onPick: (playerId: string) => void;
  onClose: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const name = seats.find((s) => s.player.id === from)!.player.name;
  const move = (by: number) => {
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[i < 0 ? (by > 0 ? 0 : buttons.length - 1) : (i + by + buttons.length) % buttons.length]!.focus({ focusVisible: true } as FocusOptions);
  };
  useShortcuts('Transfer', [
    { keys: '↑ ↓', label: 'Move between players', match: (e) => ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].some((k) => key(k)(e)), run: (e) => move(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1) },
    // Enter presses the focused player itself; listed for the ? overlay.
    { keys: 'Enter', label: 'Transfer to the player with the focus ring', match: () => false, run: () => {} },
  ]);
  return (
    <Sheet title={`Transfer ${name}'s hand`} closeLabel="Close" onClose={onClose}>
      <div ref={list} className="flex flex-col gap-2" role="group" aria-label="Transfer to">
        {seats
          .filter((s) => s.player.id !== from)
          .map((s) => {
            const r = raws[s.player.id]!;
            const pts = points[s.player.id] ?? 0;
            const score = r.bust && !pts ? 'Bust' : hasHand(r) ? signed(pts) : '—';
            const ok = canTransfer(raws, from, s.player.id);
            return (
              <button
                key={s.mp.id}
                type="button"
                disabled={!ok}
                onClick={() => onPick(s.player.id)}
                aria-label={`${s.player.name}, ${score === '—' ? 'no cards' : score}`}
                className="flex h-12 shrink-0 items-center gap-2.5 rounded-3xl pr-4 pl-1.5 text-left text-white disabled:opacity-40"
                style={{ background: COLOR_HEX[s.mp.color] }}
              >
                <Avatar emoji={s.player.emoji} size={36} />
                <NoWrap truncate className="flex-1 text-base font-bold">
                  {s.player.name}
                </NoWrap>
                <NoWrap className="tabular text-[17px] font-extrabold">{score}</NoWrap>
              </button>
            );
          })}
      </div>
    </Sheet>
  );
}
