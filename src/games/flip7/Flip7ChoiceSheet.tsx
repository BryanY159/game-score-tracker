import { useMemo, useRef, useState } from 'react';
import { NoWrap } from '../../components/NoWrap';
import { Sheet } from '../../components/Sheet';
import { Avatar } from '../../components/PlayerPill';
import type { Seat } from '../../db/repos/matches';
import { COLOR_HEX } from '../../domain/colors';
import { ordinal } from '../../domain/placement';
import { num } from '../../domain/targets';
import { key, useShortcuts } from '../../hooks/useShortcuts';
import { penaltyOrder, standingsAfter, statusAfter, statusText, type ChoiceContext } from './brutalChoice';
import type { Flip7Choice } from './scoring';

const SHOWN = 3;
const ring = '0 0 0 3px var(--bg), 0 0 0 5px var(--text)';
const same = (a: Flip7Choice | null, b: Flip7Choice | null) =>
  !!a && !!b && a.type === b.type && (a.type === 'bonus' || (b.type === 'penalty' && a.targetPlayerId === b.targetPlayerId));

/**
 * FR-8 AC-16 (changed 2026-12-27): Brutal Mode's Flip 7 choice, made at Confirm round (and from
 * the Rounds editor). Options: +15 for the player who flipped 7, then −15 for the three other
 * players with the highest projected totals, then "More players…" for the rest. Picking one
 * previews the standings after this round (FR-11 order) and whether the game ends.
 * iPad keyboard: arrows move between options, Enter selects, ⌘Enter confirms, Esc closes.
 */
export function Flip7ChoiceSheet({
  flipper,
  seats,
  context,
  initial = null,
  action,
  onConfirm,
  onClose,
}: {
  flipper: string;
  seats: Seat[];
  context: ChoiceContext;
  /** The choice already saved (the Rounds editor); null: nothing selected. */
  initial?: Flip7Choice | null;
  /** The confirm button's action, after the choice: "confirm round" or "save". */
  action: string;
  onConfirm: (choice: Flip7Choice) => void;
  onClose: () => void;
}) {
  const seatOf = (id: string) => seats.find((s) => s.player.id === id)!;
  const nameOf = (id: string) => seatOf(id).player.name;
  const order = useMemo(() => penaltyOrder(context, flipper), [context, flipper]);
  const [choice, setChoice] = useState<Flip7Choice | null>(initial);
  const [more, setMore] = useState(() => initial?.type === 'penalty' && order.indexOf(initial.targetPlayerId) >= SHOWN);
  const rows = standingsAfter(context, flipper, choice);
  const status = statusText(statusAfter(rows), flipper, nameOf);
  const me = seatOf(flipper);

  const grid = useRef<HTMLDivElement>(null);
  const move = (by: number) => {
    const buttons = [...(grid.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[i < 0 ? (by > 0 ? 0 : buttons.length - 1) : (i + by + buttons.length) % buttons.length]!.focus({ focusVisible: true } as FocusOptions);
  };
  const confirm = () => choice && onConfirm(choice);
  useShortcuts('Flip 7 choice', [
    {
      keys: '← → ↑ ↓',
      label: 'Move between options',
      match: (e) => ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].some((k) => key(k)(e)),
      run: (e) => move(e.key === 'ArrowUp' ? -2 : e.key === 'ArrowDown' ? 2 : e.key === 'ArrowLeft' ? -1 : 1),
    },
    // Enter presses the focused option or button itself; listed here for the ? overlay.
    { keys: 'Enter', label: 'Select the option with the focus ring', match: () => false, run: () => {} },
    { keys: '⌘Enter', label: 'Confirm the round with this choice', match: (e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey), run: confirm, enabled: !!choice, whileTyping: true },
  ]);

  const options: { choice: Flip7Choice; id: string; label: string }[] = [
    { choice: { type: 'bonus' }, id: flipper, label: '+15' },
    ...(more ? order : order.slice(0, SHOWN)).map((id) => ({ choice: { type: 'penalty', targetPlayerId: id } as Flip7Choice, id, label: '−15' })),
  ];
  const chosenId = choice?.type === 'penalty' ? choice.targetPlayerId : flipper;

  return (
    <Sheet
      title={`${me.player.name} flipped 7!`}
      heading={
        <>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl" style={{ background: COLOR_HEX[me.mp.color] }} aria-hidden="true">
            {me.player.emoji}
          </span>
          <NoWrap truncate>{me.player.name}</NoWrap>
          <NoWrap className="shrink-0">flipped 7!</NoWrap>
        </>
      }
      subtitle="Pick one to see the standings after this round"
      closeLabel="Close"
      onClose={onClose}
      bodyClassName="flex flex-col gap-3 overflow-hidden"
      footer={
        <button
          type="button"
          onClick={confirm}
          disabled={!choice}
          className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-[22px] bg-btn px-4 text-[16px] font-extrabold text-btn-text disabled:opacity-40"
        >
          {choice ? (
            <span className="flex min-w-0 items-center">
              <NoWrap className="shrink-0">{choice.type === 'bonus' ? '+15' : '−15'} to&nbsp;</NoWrap>
              <NoWrap truncate>{nameOf(chosenId)}</NoWrap>
              <NoWrap className="shrink-0">&nbsp;· {action}</NoWrap>
            </span>
          ) : (
            <NoWrap>Pick an option</NoWrap>
          )}
        </button>
      }
    >
      <div ref={grid} className="grid shrink-0 grid-cols-2 gap-2" role="group" aria-label="Flip 7 options">
        {options.map((o) => {
          const s = seatOf(o.id);
          const on = same(choice, o.choice);
          return (
            <button
              key={`${o.choice.type}-${o.id}`}
              type="button"
              aria-pressed={on}
              aria-label={`${o.label} ${s.player.name}`}
              onClick={() => setChoice(o.choice)}
              className="flex h-12 min-w-0 items-center gap-2 rounded-3xl pr-3 pl-1.5 text-left text-white"
              style={{ background: COLOR_HEX[s.mp.color], boxShadow: on ? ring : undefined }}
            >
              <Avatar emoji={s.player.emoji} size={34} />
              <NoWrap className="tabular shrink-0 text-[16px] font-extrabold">{o.label}</NoWrap>
              <NoWrap truncate className="text-[16px] font-bold">
                {s.player.name}
              </NoWrap>
            </button>
          );
        })}
        {!more && order.length > SHOWN && (
          <button
            type="button"
            onClick={() => setMore(true)}
            className="flex h-12 items-center justify-center rounded-3xl border-[1.5px] border-text bg-bg px-3 text-[16px] font-bold text-text"
          >
            <NoWrap>More players…</NoWrap>
          </button>
        )}
      </div>
      <p className="m-0 shrink-0 text-[16px] font-extrabold" role="status" data-choice-status="">
        <NoWrap truncate className="block">
          {status}
        </NoWrap>
      </p>
      <ol className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto p-0" aria-label="Standings after this round" data-testid="choice-standings">
        {rows.map((r) => {
          const s = seatOf(r.playerId);
          const you = r.playerId === flipper;
          return (
            <li
              key={r.playerId}
              data-player={s.player.name}
              aria-label={`${ordinal(r.place)}, ${s.player.name}${you ? ' (you)' : ''}, ${num(r.total)}${r.delta > 0 ? `, up ${r.delta}` : r.delta < 0 ? `, down ${-r.delta}` : ''}`}
              className={`flex h-9 shrink-0 items-center gap-2 rounded-xl px-2 ${you ? 'bg-surface font-extrabold' : ''}`}
            >
              <NoWrap className="tabular w-9 shrink-0 text-[14px] text-text-2">{ordinal(r.place)}</NoWrap>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px]" style={{ background: COLOR_HEX[s.mp.color] }} aria-hidden="true">
                {s.player.emoji}
              </span>
              <NoWrap truncate className="min-w-0 flex-1 text-[16px]">
                {s.player.name}
                {you ? ' (you)' : ''}
              </NoWrap>
              <NoWrap className="tabular w-14 shrink-0 text-right text-[17px] font-extrabold" data-total="">
                {num(r.total)}
              </NoWrap>
              <NoWrap className={`tabular w-11 shrink-0 text-right text-[13px] font-extrabold ${r.delta > 0 ? 'text-green' : 'text-red'}`} data-delta="">
                {r.delta > 0 ? `▲${r.delta}` : r.delta < 0 ? `▼${-r.delta}` : ''}
              </NoWrap>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
