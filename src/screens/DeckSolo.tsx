import { useReducer, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BottomToolbar } from '../components/BottomToolbar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DeckBack } from '../components/DeckBack';
import { DeckCard } from '../components/DeckCard';
import { GameHeader, ToolButton } from '../components/GameChrome';
import { ShuffleIcon, UndoIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { useDeck } from '../hooks/useDeck';
import { recent, solo, startSolo, type SoloAction, type SoloState } from '../domain/decks/solo';
import { randomSeed } from '../domain/decks/shuffle';
import type { CardType } from '../domain/decks/types';
import { sortHand, type HandOrder } from '../domain/decks/handOrder';

/** FR-21 AC-6: `/decks/:deckId/play`. One shared pile; nothing is saved. */
export function DeckSoloRoute() {
  const { deckId } = useParams();
  const deck = useDeck(deckId);
  if (deck === undefined) return null;
  if (deck === null)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <GameHeader title="Deck not found" backTo="/decks" />
      </div>
    );
  return <DeckSolo key={deckId} name={deck.name} types={deck.cards} handOrder={deck.handOrder} />;
}

function DeckSolo({ name, types, handOrder }: { name: string; types: CardType[]; handOrder: HandOrder }) {
  const [state, dispatch] = useReducer((s: SoloState, a: SoloAction) => solo(s, a, types), undefined, () => startSolo(types, randomSeed()));
  const [confirmReset, setConfirmReset] = useState(false);
  const top = state.pile[state.pile.length - 1];
  // The top card is shown big and is always the newest flip; the strip follows the hand order (AC-20).
  const strip = sortHand(recent(state).slice(1), types, handOrder);
  const empty = state.deck.length === 0;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
      <GameHeader title={name} sub="Solo" backTo="/decks" />
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 pb-4">
        <div className="flex items-center justify-center gap-5">
          <button
            type="button"
            aria-label={empty ? 'Deck empty. Shuffle in the flipped cards' : 'Flip the top card'}
            onClick={() => dispatch({ type: empty ? 'shuffleIn' : 'flip' })}
            disabled={empty && !state.pile.length}
            className="rounded-[18px] disabled:opacity-40"
          >
            <DeckBack width={120} height={168} text={empty ? ['Empty', 'Shuffle in'] : []} />
          </button>
          <div className="flex h-[168px] w-[120px] items-center justify-center rounded-[18px] border-2 border-dashed border-border" aria-live="polite" aria-label="Face-up pile">
            {top && <DeckCard key={top.id + state.pile.length} label={top.label} color={top.color} size="lg" className="deck-flip" aria-label={`Flipped ${top.label}`} />}
          </div>
        </div>
        <section className="flex w-full flex-col items-center gap-2" aria-label="Recent flips">
          <NoWrap className="text-[13px] font-bold text-text-2">{strip.length ? 'Before that' : top ? 'First flip' : 'Tap the deck to flip a card'}</NoWrap>
          <div className="flex h-[44px] items-center gap-1.5" data-testid="recent-strip">
            {strip.map((c, i) => (
              <DeckCard key={`${c.id}-${i}`} label={c.label} color={c.color} size="sm" />
            ))}
          </div>
        </section>
      </main>
      <BottomToolbar>
        <ToolButton icon={<UndoIcon />} label="Undo" disabled={!state.pile.length} onClick={() => dispatch({ type: 'undo' })} />
        <ToolButton icon={<ShuffleIcon />} label="Shuffle in" disabled={!state.pile.length} onClick={() => dispatch({ type: 'shuffleIn' })} />
        <ToolButton icon={<ResetIcon />} label="Reset" onClick={() => (state.pile.length ? setConfirmReset(true) : dispatch({ type: 'reset' }))} />
      </BottomToolbar>
      {confirmReset && (
        <ConfirmDialog
          title="Reset the deck?"
          body="Every card goes back and the full deck is shuffled."
          confirmLabel="Reset"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            dispatch({ type: 'reset' });
            setConfirmReset(false);
          }}
        />
      )}
    </div>
  );
}

function ResetIcon() {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}
