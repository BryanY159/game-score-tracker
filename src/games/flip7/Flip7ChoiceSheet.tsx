import { useRef } from 'react';
import { NoWrap } from '../../components/NoWrap';
import { Sheet } from '../../components/Sheet';
import { Avatar } from '../../components/PlayerPill';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { num, signed } from '../../domain/targets';
import { key, useShortcuts } from '../../hooks/useShortcuts';

/**
 * FR-8 AC-16: in Brutal Mode a Flip 7 asks what it does: take +15 (showing the
 * round score that gives), or give −15 to any other player, busted or not.
 * iPad keyboard: Enter takes +15; the arrow keys move between the players and
 * Enter gives the −15 to the one with the focus ring.
 */
export function Flip7ChoiceSheet({
  name,
  withBonus,
  others,
  onBonus,
  onPenalty,
  onClose,
}: {
  name: string;
  /** This player's round score if they take the +15. */
  withBonus: number;
  others: { seat: Seat; total: number }[];
  onBonus: () => void;
  onPenalty: (playerId: string) => void;
  onClose: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const move = (by: number) => {
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[i < 0 ? (by > 0 ? 0 : buttons.length - 1) : (i + by + buttons.length) % buttons.length]!.focus({ focusVisible: true } as FocusOptions);
  };
  useShortcuts('Flip 7 choice', [
    { keys: 'Enter', label: 'Take +15', match: key('Enter'), run: onBonus },
    { keys: '← → ↑ ↓', label: 'Choose a player to give −15', match: (e) => ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].some((k) => key(k)(e)), run: (e) => move(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1) },
  ]);
  return (
    <Sheet title={`${name} flipped 7!`} closeLabel="Close" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={onBonus} className="flex h-14 items-center justify-between gap-3 rounded-2xl bg-btn px-4 text-btn-text">
          <NoWrap className="text-[17px] font-extrabold">Take +15</NoWrap>
          <NoWrap className="tabular text-[15px] font-bold">Round {signed(withBonus)}</NoWrap>
        </button>
        <section className="flex flex-col gap-2" aria-label="Give −15 to">
          <h3 className="m-0 text-[15px] font-extrabold">Give −15 to:</h3>
          <div ref={list} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {others.map(({ seat, total }) => (
              <button
                key={seat.mp.id}
                type="button"
                onClick={() => onPenalty(seat.player.id)}
                aria-label={`Give −15 to ${seat.player.name}, total ${num(total)}`}
                className="flex h-12 items-center gap-2.5 rounded-3xl pr-4 pl-1.5 text-left text-white"
                style={{ background: COLOR_HEX[seat.mp.color] }}
              >
                <Avatar emoji={seat.player.emoji} size={36} />
                <NoWrap truncate className="flex-1 text-base font-bold">
                  {seat.player.name}
                </NoWrap>
                <NoWrap className="tabular text-[18px] font-extrabold">{num(total)}</NoWrap>
              </button>
            ))}
          </div>
        </section>
      </div>
    </Sheet>
  );
}
