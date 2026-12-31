import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GameHeader } from '../components/GameChrome';
import { CancelIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { TableArea } from '../components/TableArea';
import { useDeck } from '../hooks/useDeck';
import { useLandscape } from '../hooks/useLandscape';
import { useWakeLock } from '../hooks/useWakeLock';
import { tableLayout, turn, type Rotation } from '../domain/decks/seating';
import { randomSeed } from '../domain/decks/shuffle';
import { acceptTap, startTable, table, UNDO_LABEL, type TableAction } from '../domain/decks/table';
import { clearSession, loadSession, saveSession, type TableSession } from '../domain/decks/tableSession';
import type { CardType } from '../domain/decks/types';
import { TableSetup } from './TableSetup';

/** FR-21 AC-7 to AC-19: `/decks/:deckId/table`. */
export function TableRoute() {
  const { deckId } = useParams();
  const deck = useDeck(deckId);
  if (deck === undefined) return null;
  if (deck === null)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <GameHeader title="Deck not found" backTo="/decks" />
      </div>
    );
  return <TableScreen key={deckId} deckId={deckId!} name={deck.name} types={deck.cards} />;
}

function TableScreen({ deckId, name, types }: { deckId: string; name: string; types: CardType[] }) {
  const navigate = useNavigate();
  const landscape = useLandscape();
  // AC-18: an iOS reload brings the table back from this session's copy.
  const [session, setSession] = useState<TableSession | null>(() => loadSession(deckId));
  const [leaving, setLeaving] = useState(false);
  useWakeLock(!!session);
  useEffect(() => {
    if (session) saveSession(session);
  }, [session]);

  if (!session)
    return (
      <TableSetup
        deckName={name}
        onBack={() => navigate('/decks')}
        onDone={(players, starter) => {
          const layout = tableLayout(players.length, landscape);
          const rotations = Object.fromEntries(layout.slots.map((s) => [players[s.seat]!.id, s.facing])) as Record<string, Rotation>;
          setSession({
            v: 1,
            deckId,
            players,
            rotations,
            phase: 'seats',
            state: startTable(
              types,
              players.map((p) => p.id),
              starter,
              randomSeed(),
            ),
          });
        }}
      />
    );

  const leave = () => {
    clearSession();
    navigate('/decks');
  };
  return (
    <>
      <Board session={session} setSession={setSession} landscape={landscape} onLeave={() => setLeaving(true)} />
      {leaving && <ConfirmDialog title="Leave the table?" body="Nothing is saved." confirmLabel="Leave" onCancel={() => setLeaving(false)} onConfirm={leave} />}
    </>
  );
}

function Board({ session, setSession, landscape, onLeave }: { session: TableSession; setSession: (s: TableSession) => void; landscape: boolean; onLeave: () => void }) {
  const { players, rotations, phase, state } = session;
  const layout = tableLayout(players.length, landscape);
  const seats = phase === 'seats';
  const lastTap = useRef<number | null>(null);
  const act = (a: TableAction) => {
    const next = table(state, a);
    if (next !== state) setSession({ ...session, state: next });
  };
  const newest = (id: string): string | null => {
    const l = state.last;
    if (!l || (l.kind !== 'draw' && l.kind !== 'deal' && l.kind !== 'give')) return null;
    const who = l.kind === 'draw' ? l.by : l.to;
    return who === id ? (state.hands[id]!.at(-1)?.id ?? null) : null;
  };

  return (
    <div className="pt-safe pb-safe fixed inset-0 flex flex-col bg-bg">
      <h1 className="sr-only">{seats ? 'Seats' : 'Table'}</h1>
      <div
        className="relative grid flex-1 gap-2 p-2"
        style={{
          gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
          gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
        }}
      >
        {layout.slots.map((slot) => {
          const p = players[slot.seat]!;
          const active = !seats && state.active === p.id;
          const status = state.out[p.id] ? 'Out' : active ? 'Your turn' : 'Waiting';
          let footer: ReactNode = null;
          if (!seats && state.last && state.last.by === p.id)
            footer = (
              <button type="button" onClick={() => act({ type: 'undo' })} className="h-11 shrink-0 rounded-[22px] bg-btn px-4 text-[15px] font-extrabold text-btn-text">
                <NoWrap>{UNDO_LABEL[state.last.kind]}</NoWrap>
              </button>
            );
          return (
            <div key={p.id} style={{ gridRow: slot.row, gridColumn: slot.col }} className="min-h-0 min-w-0">
              <TableArea
                player={p}
                rotation={rotations[p.id] ?? slot.facing}
                active={active}
                status={seats ? undefined : status}
                hand={state.hands[p.id]!}
                newest={newest(p.id)}
                footer={footer}
                onTap={
                  active
                    ? (now) => {
                        if (!acceptTap(lastTap.current, now)) return;
                        lastTap.current = now;
                        act({ type: 'draw', by: p.id });
                      }
                    : undefined
                }
                onHold={active ? () => act({ type: 'goOut', by: p.id }) : undefined}
                overlay={
                  seats ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
                      <button
                        type="button"
                        aria-label={`Turn ${p.name}'s area`}
                        onClick={() =>
                          setSession({
                            ...session,
                            rotations: {
                              ...rotations,
                              [p.id]: turn(rotations[p.id] ?? slot.facing),
                            },
                          })
                        }
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-btn text-btn-text"
                      >
                        <RotateIcon />
                      </button>
                      <NoWrap className="text-[15px] font-extrabold">Turn until it faces you</NoWrap>
                    </div>
                  ) : null
                }
              />
            </div>
          );
        })}
        <div
          className="pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2"
          style={{
            left: `${layout.center.x * 100}%`,
            top: `${layout.center.y * 100}%`,
          }}
        >
          <button
            type="button"
            aria-label="Leave the table"
            onClick={onLeave}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface text-text ring-4 ring-bg"
          >
            <CancelIcon width={20} height={20} />
          </button>
          {seats && (
            <button
              type="button"
              onClick={() => setSession({ ...session, phase: 'play' })}
              className="pointer-events-auto h-14 rounded-full bg-btn px-6 text-[17px] font-extrabold text-btn-text ring-4 ring-bg"
            >
              <NoWrap>Start</NoWrap>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function RotateIcon() {
  return (
    <svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </svg>
  );
}
