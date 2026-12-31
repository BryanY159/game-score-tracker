import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Button, IconButton } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DeckCard } from '../components/DeckCard';
import { GameHeader } from '../components/GameChrome';
import { NoWrap } from '../components/NoWrap';
import { Sheet } from '../components/Sheet';
import { PlusIcon } from '../components/Icons';
import { db } from '../db/schema';
import { createDeck, deleteDeck, listDecks } from '../db/repos/decks';
import { copyName, duplicateCards, sampleCard, totalCards } from '../domain/decks/build';
import { PRESET_PREFIX, PRESETS } from '../domain/decks/presets';
import type { CardType } from '../domain/decks/types';

/** What a list row needs, for saved decks and presets alike. */
export interface DeckRow {
  /** A saved deck's id, or "preset:<key>". */
  id: string;
  name: string;
  cards: CardType[];
  preset: boolean;
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** FR-21 AC-4: the Decks list. Separate from the game picker; nothing here goes to History or Stats. */
export function Decks() {
  const navigate = useNavigate();
  const saved = useLiveQuery(() => listDecks(db), []);
  const [menu, setMenu] = useState<DeckRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DeckRow | null>(null);
  const rows: DeckRow[] = [
    ...PRESETS.map((p) => ({ id: `${PRESET_PREFIX}${p.key}`, name: p.name, cards: p.cards, preset: true })),
    ...(saved ?? []).map((d) => ({ id: d.id, name: d.name, cards: d.cards, preset: false })),
  ];

  async function duplicate(row: DeckRow) {
    setMenu(null);
    await createDeck(db, { name: copyName(row.name), cards: duplicateCards(row.cards) });
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col pb-10">
      <GameHeader title="Decks" />
      <div className="flex flex-col gap-2 px-4">
        <Button size="lg" icon={<PlusIcon />} onClick={() => navigate('/decks/new')}>
          New deck
        </Button>
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Decks">
          {rows.map((row) => {
            const sample = sampleCard(row.cards);
            return (
              <li key={row.id} className="flex flex-col gap-2 rounded-[20px] border-[1.5px] border-border py-2.5 pr-2 pl-3" data-deck-row={row.name}>
                <div className="flex items-center gap-3">
                  {sample ? <DeckCard label={sample.label} color={sample.color} size="sm" aria-hidden="true" /> : <span className="h-11 w-8 shrink-0 rounded-lg bg-surface" />}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <NoWrap truncate className="text-[17px] font-extrabold">
                      {row.name}
                    </NoWrap>
                    <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text-2">
                      <NoWrap className="tabular">{plural(totalCards(row.cards), 'card')}</NoWrap>
                      {row.preset && <NoWrap className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-extrabold text-text">Preset</NoWrap>}
                    </span>
                  </div>
                  <IconButton label={`More for ${row.name}`} onClick={() => setMenu(row)}>
                    <span aria-hidden="true" className="text-xl leading-none font-extrabold">
                      ⋯
                    </span>
                  </IconButton>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" aria-label={`Play ${row.name}`} disabled={!sample} onClick={() => navigate(`/decks/${row.id}/play`)}>
                    Play
                  </Button>
                  <Button variant="outline" className="flex-1" aria-label={`Table with ${row.name}`} disabled={!sample} onClick={() => navigate(`/decks/${row.id}/table`)}>
                    Table
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)} closeLabel="Close">
          <div className="flex flex-col gap-2 pb-2">
            {!menu.preset && (
              <Button variant="secondary" onClick={() => navigate(`/decks/${menu.id}/edit`)}>
                Edit
              </Button>
            )}
            <Button variant="secondary" onClick={() => duplicate(menu)}>
              Duplicate
            </Button>
            {!menu.preset && (
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirmDelete(menu);
                  setMenu(null);
                }}
              >
                Delete
              </Button>
            )}
          </div>
        </Sheet>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${confirmDelete.name}?`}
          body="The deck is removed from this device. Other devices keep it until you merge."
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            await deleteDeck(db, confirmDelete.id);
            setConfirmDelete(null);
          }}
        />
      )}
    </div>
  );
}
