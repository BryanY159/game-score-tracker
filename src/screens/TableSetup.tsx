import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '../components/Button';
import { BottomToolbar } from '../components/BottomToolbar';
import { GameHeader } from '../components/GameChrome';
import { CancelIcon, PlusIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { PlayerPill } from '../components/PlayerPill';
import { db } from '../db/schema';
import { listPlayersFrequent } from '../db/repos/players';
import { assignColor, PALETTE } from '../domain/colors';
import type { TablePlayer } from '../domain/decks/tableSession';
import type { PaletteColor } from '../domain/types';
import { AddChip, GuestSheet } from './GameSetup';

export const TABLE_MIN = 2;
export const TABLE_MAX = 4;

/**
 * FR-21 AC-7: pick 2–4 players (saved profiles or guests) and who goes first. Seats are
 * clockwise in the order added. Guests exist only for this table: nothing is saved.
 */
export function TableSetup({
  deckName,
  onBack,
  onDone,
  initial,
}: {
  deckName: string;
  onBack: () => void;
  onDone: (players: TablePlayer[], starter: string) => void;
  /** Change setup (FR-12 AC-3): the last game's players, seats and first player, all editable. */
  initial?: { players: TablePlayer[]; starter: string };
}) {
  const saved = useLiveQuery(() => listPlayersFrequent(db), []);
  const [players, setPlayers] = useState<TablePlayer[]>(() => initial?.players.slice(0, TABLE_MAX) ?? []);
  const [starter, setStarter] = useState<string | null>(initial?.starter ?? null);
  const [guestOpen, setGuestOpen] = useState(false);
  const full = players.length >= TABLE_MAX;
  const first = starter && players.some((p) => p.id === starter) ? starter : (players[0]?.id ?? null);

  function add(p: { id: string; name: string; emoji: string; color: PaletteColor }) {
    setPlayers((l) => {
      if (l.length >= TABLE_MAX) return l;
      // Distinct colors where possible, so the areas tell apart at a glance.
      const color = (assignColor(
        p.color,
        PALETTE,
        l.map((x) => x.color),
      ) ?? p.color) as PaletteColor;
      return [...l, { ...p, color }];
    });
  }
  const available = (saved ?? []).filter((p) => !players.some((x) => x.id === p.id));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
      <GameHeader title="Table" sub={deckName} onBack={onBack} />
      <div className="flex flex-1 flex-col gap-[18px] px-4 pb-6">
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[17px] font-extrabold">Players, clockwise</h2>
          {players.length === 0 && <p className="m-0 rounded-[20px] bg-surface px-4 py-5 text-center text-[15px] text-text-2">Add 2 to 4 players below.</p>}
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {players.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <button type="button" className="min-w-0 flex-1 text-left" aria-label={`${p.name} goes first`} aria-pressed={p.id === first} onClick={() => setStarter(p.id)}>
                  <PlayerPill name={p.name} emoji={p.emoji} color={p.color} sub={p.id === first ? 'Goes first' : 'Tap to go first'} />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => setPlayers((l) => l.filter((x) => x.id !== p.id))}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-text"
                >
                  <CancelIcon width={18} height={18} />
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[17px] font-extrabold">Add players</h2>
          <div className="flex flex-wrap gap-2">
            {available.map((p) => (
              <AddChip
                key={p.id}
                player={p}
                disabled={full}
                onClick={() =>
                  add({
                    id: p.id,
                    name: p.name,
                    emoji: p.emoji,
                    color: p.color,
                  })
                }
              />
            ))}
            <button
              type="button"
              disabled={full}
              onClick={() => setGuestOpen(true)}
              className="flex h-11 items-center gap-1.5 rounded-[22px] border-[1.5px] border-dashed border-text-2 px-3.5 text-[15px] font-bold text-text disabled:opacity-40"
            >
              <PlusIcon width={16} height={16} />
              <NoWrap>Guest</NoWrap>
            </button>
          </div>
          {full && <p className="m-0 text-[14px] text-text-2">The table has room for {TABLE_MAX} players.</p>}
        </section>
      </div>
      <BottomToolbar>
        <Button className="flex-1" disabled={players.length < TABLE_MIN} onClick={() => onDone(players, first!)}>
          Next: seats
        </Button>
      </BottomToolbar>
      {guestOpen && (
        <GuestSheet
          note="Guests are only for this table. Nothing is saved."
          onClose={() => setGuestOpen(false)}
          onAdd={(name) => {
            add({
              id: `guest-${crypto.randomUUID()}`,
              name,
              emoji: '🙂',
              color: PALETTE[players.length % PALETTE.length]!,
            });
            setGuestOpen(false);
          }}
        />
      )}
    </div>
  );
}
