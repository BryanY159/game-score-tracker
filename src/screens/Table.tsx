import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getMatchBundle, type MatchBundle } from '../db/repos/matches';
import { tableReplay, type TableReplay } from '../games/playAgain';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GameHeader } from '../components/GameChrome';
import { CancelIcon, HomeIcon } from '../components/Icons';
import { DeckCard } from '../components/DeckCard';
import { LayoutPicker } from '../components/LayoutPicker';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { NoWrap } from '../components/NoWrap';
import { TableArea } from '../components/TableArea';
import { useDeck } from '../hooks/useDeck';
import { useLandscape } from '../hooks/useLandscape';
import { useWakeLock } from '../hooks/useWakeLock';
import { centerColumn, centerFacings, defaultRotations, gridStyle, layoutFor, rememberedLayout, rememberLayout, slotStyle, tableLayout, turn, type LayoutId, type Rotation } from '../domain/decks/seating';
import { randomSeed } from '../domain/decks/shuffle';
import { acceptTap, canTarget, everyoneOut, nextStarter, noCardsLeft, startTable, table, UNDO_LABEL, type TableAction } from '../domain/decks/table';
import { StartsChip } from '../components/StartsChip';
import { clearSession, loadSession, saveSession, type TablePlayer, type TableSession } from '../domain/decks/tableSession';
import type { CardType } from '../domain/decks/types';
import { sortHand, type HandOrder } from '../domain/decks/handOrder';
import { TableSetup } from './TableSetup';
import { ChoiceDialog } from '../components/ChoiceDialog';
import { saveDeckGame } from '../db/repos/deckGames';
import { db } from '../db/schema';
import { RulesBoard } from './RulesBoard';
import { rulesOf, usesRules, type DeckRules } from '../domain/decks/rules/model';
import { startRules } from '../domain/decks/rules/engine';

/** FR-21 AC-7 to AC-19: `/decks/:deckId/table`. */
export function TableRoute() {
  const { deckId } = useParams();
  const deck = useDeck(deckId);
  // FR-12 AC-3 (2027-01-02): Results' Play again (?again=<matchId>) and Change setup (&setup=1).
  const [params] = useSearchParams();
  const againId = params.get('again');
  const again = useLiveQuery(async () => (againId ? ((await getMatchBundle(db, againId)) ?? null) : null), [againId]);
  if (deck === undefined || (againId && again === undefined)) return null;
  if (deck === null)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <GameHeader title="Deck not found" backTo="/decks" />
      </div>
    );
  const from = again && again.match.gameKey === 'deck' ? again : null;
  return (
    <TableScreen
      key={deckId}
      deckId={deckId!}
      name={deck.name}
      types={deck.cards}
      handOrder={deck.handOrder}
      rules={usesRules(deck) ? rulesOf(deck) : null}
      again={from ? { bundle: from, setup: params.get('setup') === '1' } : null}
    />
  );
}

function TableScreen({
  deckId,
  name,
  types,
  handOrder,
  rules,
  again,
}: {
  deckId: string;
  name: string;
  types: CardType[];
  handOrder: HandOrder;
  rules: DeckRules | null;
  again: { bundle: MatchBundle; setup: boolean } | null;
}) {
  const navigate = useNavigate();
  const landscape = useLandscape();
  // Play again: the next seat goes first. Change setup: the same first player, then Seats.
  const [replay] = useState<TableReplay | null>(() => (again ? tableReplay(again.bundle, !again.setup) : null));
  const start = (players: TablePlayer[], starter: string, phase: TableSession['phase'], layout?: LayoutId, rots?: Record<string, Rotation>): TableSession => {
    const id = layout ?? rememberedLayout(players.length);
    const ids = players.map((p) => p.id);
    const rotations = rots ?? defaultRotations(tableLayout(players.length, landscape, id), ids);
    const seed = randomSeed();
    return {
      v: 1,
      deckId,
      players,
      rotations,
      layout: id,
      phase,
      firstStarter: starter,
      state: startTable(types, ids, starter, seed),
      ...(rules ? { rules: startRules(types, ids, starter, seed), startedAt: Date.now() } : {}),
    };
  };
  // AC-18: an iOS reload brings the table back from this session's copy.
  const [session, setSession] = useState<TableSession | null>(() => {
    if (replay && !again!.setup && replay.players.length >= 2) return start(replay.players, replay.starter, 'play', replay.layout, replay.rotations);
    const s = loadSession(deckId);
    // A copy from before the deck's rules were turned on or off starts over.
    return s && !!s.rules === !!rules ? s : null;
  });
  // Once started (or set up), the address drops ?again so a reload uses the session copy.
  useEffect(() => {
    if (again) navigate(`/decks/${deckId}/table`, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [leaving, setLeaving] = useState(false);
  useWakeLock(!!session);
  useEffect(() => {
    if (session) saveSession(session);
  }, [session]);

  if (!session)
    return (
      <TableSetup
        deckName={name}
        initial={replay ? { players: replay.players, starter: replay.starter } : undefined}
        onBack={() => navigate('/decks')}
        onDone={(players, starter) => {
          // Change setup with the same players in the same seats: the layout and rotations carry over.
          const same = !!replay && players.length === replay.players.length && players.every((p, i) => p.id === replay.players[i]!.id);
          setSession(start(players, starter, 'seats', same ? replay.layout : undefined, same ? replay.rotations : undefined));
        }}
      />
    );

  const leave = () => {
    clearSession();
    navigate('/decks');
  };
  // FR-22 AC-9: save a rules game, at its end or ended early, then show its results.
  const save = async (endedEarly: boolean) => {
    const r = session.rules!;
    const id = await saveDeckGame(db, {
      deckId,
      deckName: name,
      rules: rules!,
      players: session.players,
      rounds: r.rounds,
      startedAt: session.startedAt ?? Date.now(),
      endedAt: Date.now(),
      endedEarly,
      // Kept for Play again (FR-12 AC-3): the layout, each seat's rotation and who went first.
      table: {
        layout: layoutFor(session.players.length, session.layout),
        rotations: session.players.map((p) => session.rotations[p.id] ?? 0),
        firstSeat: Math.max(0, session.players.findIndex((p) => p.id === (session.firstStarter ?? session.players[0]!.id))),
      },
    });
    clearSession();
    navigate(`/play/${id}/results`, { replace: true });
  };
  const played = !!session.rules?.rounds.length;
  const over = !!session.rules?.gameOver;
  return (
    <>
      {rules && session.rules && session.phase === 'play' ? (
        <RulesBoard session={session} setSession={setSession} landscape={landscape} onLeave={() => setLeaving(true)} types={types} handOrder={handOrder} rules={rules} onResults={() => void save(false)} />
      ) : (
        <Board session={session} setSession={setSession} landscape={landscape} onLeave={() => setLeaving(true)} types={types} handOrder={handOrder} />
      )}
      {leaving &&
        (rules && played ? (
          // AC-9: a rules game with a scored round can be saved; the round in play isn't.
          <ChoiceDialog
            title="Leave the game?"
            body={over ? 'The game is over. Save it to History?' : 'Rounds played so far can be saved to History. The round in play is not saved.'}
            choices={[
              { label: over ? 'Save' : 'Save as ended early', onClick: () => void save(!over) },
              { label: 'Discard', onClick: leave, secondary: true },
            ]}
            cancelLabel="Keep playing"
            onCancel={() => setLeaving(false)}
          />
        ) : (
          <ConfirmDialog title="Leave the table?" body="Nothing is saved." confirmLabel="Leave" onCancel={() => setLeaving(false)} onConfirm={leave} />
        ))}
    </>
  );
}

type Mode =
  | null
  /** A card lifted out of the active hand (AC-13). */
  | { kind: 'lift'; card: string }
  /** The center deck menu, shown in the active area (AC-14). */
  | { kind: 'menu' }
  /** Picking a player: other areas show "Hold to …". */
  | { kind: 'give'; card: string }
  | { kind: 'deal'; n: 1 | 2 | 3 }
  | { kind: 'putOut' };

/** AC-14: dealt cards land one at a time, this far apart (instant with Reduce Motion). */
export const DEAL_GAP_MS = 150;
export const NOTE_MS = 2000;

function Board({
  session,
  setSession,
  landscape,
  onLeave,
  types,
  handOrder,
}: {
  session: TableSession;
  setSession: (s: TableSession) => void;
  landscape: boolean;
  onLeave: () => void;
  types: CardType[];
  handOrder: HandOrder;
}) {
  const { players, rotations, phase, state } = session;
  const layoutId = layoutFor(players.length, session.layout);
  const layout = tableLayout(players.length, landscape, layoutId);
  const seats = phase === 'seats';
  // FR-21 AC-8: a new layout resets each area to face its own edge; the last one used is the next default.
  const pickLayout = (id: LayoutId) => {
    rememberLayout(players.length, id);
    setSession({ ...session, layout: id, rotations: defaultRotations(tableLayout(players.length, landscape, id), players.map((p) => p.id)) });
  };
  const reduced = useReducedMotion();
  const lastTap = useRef<number | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  // Short-lived notes and the paced deal. Set from the action handlers, never from effects.
  const [dealt, setDealt] = useState<{ to: string; n: number; by: string; hidden: number } | null>(null);
  const [reshuffled, setReshuffled] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms));
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '';

  const act = (a: TableAction) => {
    const next = table(state, a);
    setMode(null);
    if (next === state) return;
    setSession({ ...session, state: next });
    if (a.type === 'setStarter') return;
    const l = next.last;
    if (l?.reshuffled) {
      setReshuffled(true);
      later(NOTE_MS, () => setReshuffled(false));
    }
    if (l?.kind === 'deal' && l.to && l.n) {
      const n = l.n;
      const to = l.to;
      const hidden = reduced ? 0 : n - 1;
      setDealt({ to, n, by: nameOf(l.by!), hidden });
      for (let k = 1; k <= hidden; k++) later(k * DEAL_GAP_MS, () => setDealt((d) => (d ? { ...d, hidden: hidden - k } : d)));
      later(hidden * DEAL_GAP_MS + NOTE_MS, () => setDealt(null));
    } else setDealt(null);
  };

  const out = everyoneOut(state);
  const picking = mode?.kind === 'give' || mode?.kind === 'deal' || mode?.kind === 'putOut';
  const target = (id: string): string | undefined => {
    if (!picking || !canTarget(state, id)) return undefined;
    if (mode.kind === 'give') return id === state.active ? undefined : 'Hold to give';
    if (mode.kind === 'deal') return `Hold to deal ${mode.n}`;
    return 'Hold to put out';
  };
  const onTarget = (id: string) => {
    const by = state.active!;
    if (mode?.kind === 'give') act({ type: 'give', by, card: mode.card, to: id });
    else if (mode?.kind === 'deal') act({ type: 'deal', by, n: mode.n, to: id });
    else if (mode?.kind === 'putOut') act({ type: 'putOut', by, to: id });
  };
  /** The hand as shown: cards still on their way in a paced deal stay hidden. */
  const shown = (id: string) => {
    const h = state.hands[id]!;
    return dealt && dealt.to === id && dealt.hidden ? h.slice(0, h.length - dealt.hidden) : h;
  };
  const newest = (id: string): string | null => {
    const l = state.last;
    if (!l || (l.kind !== 'draw' && l.kind !== 'deal' && l.kind !== 'give')) return null;
    const who = l.kind === 'draw' ? l.by : l.to;
    return who === id ? (shown(id).at(-1)?.id ?? null) : null;
  };

  // The center pair: one copy facing each long edge (AC-17); the end of round shows once (AC-16).
  let side: ((facing: Rotation) => ReactNode) | null = null;
  if (!seats && out)
    side = () => (
      <div className="flex flex-col items-center gap-2 rounded-[20px] bg-bg p-3 shadow-[0_0_0_1.5px_var(--border)]">
        <NoWrap className="text-[15px] font-extrabold">Everyone's out</NoWrap>
        <StartsChip players={players} starter={nextStarter(state)} onPick={(id) => act({ type: 'setStarter', id })} />
        <button type="button" onClick={() => act({ type: 'endRound' })} className="pointer-events-auto [block-size:44px] rounded-[22px] bg-btn px-5 text-[17px] font-extrabold text-btn-text">
          <NoWrap>End round</NoWrap>
        </button>
      </div>
    );
  else if (!seats && state.last?.kind === 'endRound')
    side = () => (
      <button type="button" onClick={() => act({ type: 'undo' })} className="pointer-events-auto [block-size:44px] rounded-[22px] bg-btn px-4 text-[15px] font-extrabold text-btn-text ring-4 ring-bg">
        <NoWrap>{UNDO_LABEL.endRound}</NoWrap>
      </button>
    );
  else if (!seats && (reshuffled || noCardsLeft(state))) {
    const text = reshuffled ? 'Reshuffled' : 'No cards left';
    side = () => (
      <NoWrap role="status" className="block rounded-full bg-btn px-3 py-1.5 text-[15px] font-extrabold text-btn-text ring-4 ring-bg">
        {text}
      </NoWrap>
    );
  }
  const facings = centerFacings(layout);
  // 2026-12-31: the end-of-round box (and Undo end round) shows once, facing the next round's starter.
  const faceOf = (id: string): Rotation => rotations[id] ?? layout.slots.find((sl) => players[sl.seat]!.id === id)?.facing ?? facings[0];
  const once: Rotation | null = seats ? null : out ? faceOf(nextStarter(state)) : state.last?.kind === 'endRound' ? faceOf(state.starter) : null;

  return (
    <div className="pt-safe pb-safe fixed inset-0 flex flex-col bg-bg">
      <h1 className="sr-only">{seats ? 'Seats' : 'Table'}</h1>
      {seats && <LayoutPicker players={players.length} landscape={landscape} value={layoutId} onChange={pickLayout} />}
      <div className="relative grid min-h-0 flex-1 gap-2 p-2" style={gridStyle(layout)} data-table-layout={layoutId}>
        {layout.slots.map((slot) => {
          const p = players[slot.seat]!;
          const active = !seats && state.active === p.id;
          const status = state.out[p.id] ? 'Out' : active ? (picking ? 'Pick a player' : 'Your turn') : 'Waiting';
          let footer: ReactNode = null;
          if (!seats && state.last && state.last.by === p.id && !mode)
            footer = (
              <button type="button" onClick={() => act({ type: 'undo' })} className="h-11 shrink-0 rounded-[22px] bg-btn px-4 text-[15px] font-extrabold text-btn-text">
                <NoWrap>{UNDO_LABEL[state.last.kind]}</NoWrap>
              </button>
            );
          let overlay: ReactNode = null;
          if (seats)
            overlay = (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
                <button
                  type="button"
                  aria-label={`Turn ${p.name}'s area`}
                  onClick={() => setSession({ ...session, rotations: { ...rotations, [p.id]: turn(rotations[p.id] ?? slot.facing) } })}
                  className="pointer-events-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-btn text-btn-text"
                >
                  <RotateIcon />
                </button>
                <NoWrap className="text-[15px] font-extrabold">Turn until it faces you</NoWrap>
              </div>
            );
          else if (active && mode?.kind === 'lift') {
            const card = state.hands[p.id]!.find((c) => c.id === mode.card);
            overlay = card ? (
              <Panel label={`Card ${card.label}`}>
                {/* 44 pt tall, like the buttons: even wrapped onto two rows, the panel fits a short area (4 players on a phone). */}
                <DeckCard label={card.label} color={card.color} size="sm" aria-hidden="true" />
                <PanelButton onClick={() => act({ type: 'discard', by: p.id, card: card.id })}>Discard</PanelButton>
                <PanelButton disabled={!state.seats.some((id) => id !== p.id && canTarget(state, id))} onClick={() => setMode({ kind: 'give', card: card.id })}>
                  Give
                </PanelButton>
                <CloseButton label="Put the card back" onClick={() => setMode(null)} />
              </Panel>
            ) : null;
          } else if (active && mode?.kind === 'menu')
            overlay = (
              <Panel label="Deck">
                {([1, 2, 3] as const).map((n) => (
                  <PanelButton key={n} disabled={noCardsLeft(state)} onClick={() => setMode({ kind: 'deal', n })}>
                    {`Deal ${n}`}
                  </PanelButton>
                ))}
                <PanelButton onClick={() => setMode({ kind: 'putOut' })}>Put out</PanelButton>
                <PanelButton onClick={() => act({ type: 'skip', by: p.id })}>Skip</PanelButton>
                <CloseButton label="Close the deck menu" onClick={() => setMode(null)} />
              </Panel>
            );
          else if (dealt && dealt.to === p.id)
            overlay = (
              <div className="absolute inset-x-0 bottom-0 flex justify-center">
                <NoWrap role="status" className="rounded-full bg-btn px-3 py-1.5 text-[15px] font-extrabold text-btn-text">
                  {`Dealt ${dealt.n} by ${dealt.by}`}
                </NoWrap>
              </div>
            );
          const free = active && !mode;
          return (
            <div key={p.id} style={slotStyle(slot)} className="min-h-0 min-w-0">
              <TableArea
                player={p}
                rotation={rotations[p.id] ?? slot.facing}
                active={active}
                status={seats ? undefined : status}
                tone={!seats && state.out[p.id] ? 'out' : null}
                hand={sortHand(shown(p.id), types, handOrder)}
                newest={newest(p.id)}
                footer={footer}
                liftedId={active && mode?.kind === 'lift' ? mode.card : null}
                onCard={free || (active && mode?.kind === 'lift') ? (id) => setMode(mode?.kind === 'lift' && mode.card === id ? null : { kind: 'lift', card: id }) : undefined}
                onTap={
                  free
                    ? (now) => {
                        if (!acceptTap(lastTap.current, now)) return;
                        lastTap.current = now;
                        act({ type: 'draw', by: p.id });
                      }
                    : active && mode?.kind === 'lift'
                      ? () => setMode(null)
                      : undefined
                }
                onHold={free ? () => act({ type: 'goOut', by: p.id }) : undefined}
                overlay={overlay}
                targetLabel={target(p.id)}
                onTarget={() => onTarget(p.id)}
              />
            </div>
          );
        })}
        <div
          className="pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2"
          style={{ left: `${layout.center.x * 100}%`, top: `${layout.center.y * 100}%`, flexDirection: centerColumn(layout) ? 'column' : 'row' }}
        >
          {side && (
            <Facing rotation={once ?? facings[0]}>
              <div {...(once !== null ? { 'data-end-box': '' } : {})}>{side(once ?? facings[0])}</div>
            </Facing>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Leave the table"
              onClick={onLeave}
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface text-text ring-4 ring-bg"
            >
              <HomeIcon width={20} height={20} />
            </button>
            {seats ? (
              <button
                type="button"
                onClick={() => setSession({ ...session, phase: 'play' })}
                className="pointer-events-auto h-14 rounded-full bg-btn px-6 text-[17px] font-extrabold text-btn-text ring-4 ring-bg"
              >
                <NoWrap>Start</NoWrap>
              </button>
            ) : picking ? (
              <button
                type="button"
                aria-label="Cancel"
                onClick={() => setMode(null)}
                className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-btn text-btn-text ring-4 ring-bg"
              >
                <CancelIcon width={24} height={24} />
              </button>
            ) : (
              !out && (
                <button
                  type="button"
                  aria-label="Deck"
                  aria-expanded={mode?.kind === 'menu'}
                  onClick={() => setMode(mode?.kind === 'menu' ? null : { kind: 'menu' })}
                  className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-btn text-btn-text ring-4 ring-bg"
                >
                  <DeckIcon />
                </button>
              )
            )}
          </div>
          {side && once === null && <Facing rotation={facings[1]}>{side(facings[1])}</Facing>}
        </div>
      </div>
    </div>
  );
}

/**
 * Center content turned to face an edge. A quarter turn uses writing-mode, so the rotated box
 * takes its rotated size in the layout; 180° is a plain transform. Sizes inside use logical
 * properties (block-size, padding-inline) so they turn with it.
 */
export function Facing({ rotation, children }: { rotation: Rotation; children: ReactNode }) {
  const sideways = rotation === 90 || rotation === 270;
  return (
    <div data-facing={rotation} style={{ writingMode: sideways ? 'vertical-rl' : undefined, transform: rotation === 270 || rotation === 180 ? 'rotate(180deg)' : undefined }}>
      {children}
    </div>
  );
}

export function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="pointer-events-auto absolute inset-0 flex flex-wrap content-center items-center justify-center gap-2 rounded-[16px] p-1"
      style={{ background: 'var(--table-active)' }}
    >
      {children}
    </div>
  );
}

export function PanelButton({ children, disabled, onClick }: { children: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="h-11 shrink-0 rounded-[22px] bg-btn px-3.5 text-[17px] font-extrabold text-btn-text disabled:opacity-40">
      <NoWrap>{children}</NoWrap>
    </button>
  );
}

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-text shadow-[0_0_0_1.5px_var(--border)]">
      <CancelIcon width={18} height={18} />
    </button>
  );
}

export function DeckIcon() {
  return (
    <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="3" width="12" height="16" rx="2.5" />
      <path d="M5 6.5v11A2.5 2.5 0 0 0 7.5 20H15" />
    </svg>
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
