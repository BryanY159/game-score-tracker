import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NoWrap } from '../components/NoWrap';
import { DeckCard } from '../components/DeckCard';
import { HomeIcon, CancelIcon, UndoIcon } from '../components/Icons';
import { TableArea, type ResolvingCard } from '../components/TableArea';
import { StartsChip } from '../components/StartsChip';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { centerColumn, centerFacings, gridStyle, layoutFor, slotStyle, tableLayout, type Rotation } from '../domain/decks/seating';
import { acceptTap } from '../domain/decks/table';
import type { TableSession } from '../domain/decks/tableSession';
import type { Card, CardType } from '../domain/decks/types';
import { sortHand, type HandOrder } from '../domain/decks/handOrder';
import {
  bustRound,
  cardSteps,
  isIn,
  type BustReason,
  pointsOf,
  nextStarterOf,
  rulesTable,
  RULES_UNDO_LABEL,
  shields,
  takeable,
  usable,
  type Pending,
  type Resolved,
  type RoundEndReason,
  type NoneWhy,
  NOTE,
  keptBlocked,
  type RulesAction,
  type RulesState,
} from '../domain/decks/rules/engine';
import { bustText } from '../domain/decks/rules/labels';
import { numberBadge, type DeckRules, type Effect } from '../domain/decks/rules/model';
import { handScore, indexTypes, placements, typeOf } from '../domain/decks/rules/scoring';
import { CloseButton, DEAL_GAP_MS, DeckIcon, Facing, NOTE_MS, Panel, PanelButton } from './Table';

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
/** A total, with a real minus sign below 0 (scores can go negative, 2026-12-31). */
const minusSign = (n: number) => (n < 0 ? `−${-n}` : String(n));
/** ×N in a note: "0.5", "−1". */
const timesText = (n: number) => (n < 0 ? `−${-n}` : String(n));

type Mode = null | { kind: 'lift'; card: string } | { kind: 'menu' } | { kind: 'give'; card: string } | { kind: 'deal'; n: 1 | 2 | 3 } | { kind: 'putOut' } | { kind: 'bonusGive' };

/** "Hold to …" on a target area (AC-8; a hold since 2026-12-31). */
export const TARGET_TEXT: Record<Effect, (n?: number) => string> = {
  give: () => 'Hold to give',
  skip: () => 'Hold to skip',
  drawN: (n) => `Hold to make draw ${n ?? 2}`,
  putOut: () => 'Hold to put out',
  swap: () => 'Hold to swap',
  discard: () => 'Hold to discard',
  shield: () => 'Hold to shield',
  drawAgain: () => 'Hold to draw again',
  steal: () => 'Hold to steal',
  allOrNothing: () => 'Hold for all or nothing',
  discardAll: () => 'Hold to discard all',
  bonus: (n) => `Hold to give ${signed(n ?? 0)}`,
};
/** The Resolving slot's title: the effect, short (AC-8). */
export const RESOLVE_TITLE: Record<Effect, (n?: number) => string> = {
  give: () => 'Give',
  skip: () => 'Skip',
  drawN: (n) => `Draw ${n ?? 2}`,
  putOut: () => 'Put out',
  swap: () => 'Swap',
  discard: () => 'Discard',
  shield: () => 'Shield',
  drawAgain: () => 'Draw again',
  steal: () => 'Steal',
  allOrNothing: () => 'All or nothing',
  discardAll: () => 'Discard all',
  bonus: (n) => `${signed(n ?? 0)} bonus`,
};
/** A no-choice action shows for this long, each in turn (AC-8). */
export const RESOLVE_MS = 1000;
/** Auto-resolve (2027-01-02): a choice that made itself, or had no valid option, shows a little longer. */
export const AUTO_MS = 1500;
/** Why an action had no valid option, in the Resolving slot and under a disabled Use. */
export const NONE_TEXT: Record<NoneWhy, string> = {
  noTarget: 'No one to target',
  noCards: 'No cards to discard',
  noSteal: 'No one to steal from',
  noSwap: 'No swap possible',
};
/** Center notes the Resolving slot now says itself. */
const SLOT_NOTES: readonly string[] = [NOTE.noTarget, NOTE.noCards];
/** Then it slides away for this long (none with Reduce Motion). */
export const RESOLVE_OUT_MS = 300;
/** What a waiting action needs next. */
export function pendingStep(p: Pending): string {
  // Tap to take (2027-01-02): the drawing player taps their own area for each card.
  if (p.kind === 'draws') return `Tap to draw · ${p.left} left`;
  // Swap (2026-12-31): hold a player, tap their card, hold another player, tap their card.
  if (p.kind === 'target') return p.swap?.first ? 'Hold another player' : 'Hold a player';
  if (p.swap) return 'Tap their card';
  return p.from === p.by ? 'Tap your card' : 'Tap their card';
}
const pendingEffect = (p: Pending): Effect => p.effect;
const oneWayOf = (p: Pending): boolean | undefined => (p.kind === 'draws' ? undefined : p.swap?.oneWay);
/** "Step 2 of 3" for a combo card's step; none for a 1-step card. */
const stepOf = (steps: number, i = 0): string | undefined => (steps > 1 ? `Step ${i + 1} of ${steps}` : undefined);
/** Where an action card went once it resolved: into someone's hand, or the discard pile. */
const wentTo = (s: Pick<RulesState, 'hands'>, card: Card): 'hand' | 'discard' => (Object.values(s.hands).some((h) => h.some((x) => x.id === card.id)) ? 'hand' : 'discard');
export const END_REASON: Record<RoundEndReason, string> = { allOut: "Everyone's out", bonus: 'Unique numbers bonus', numbers: 'Number cards reached', deckOut: 'Deck ran out' };
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** FR-22 AC-8: the table with deck rules on. The Seats step is the FR-21 board's. */
export function RulesBoard({
  session,
  setSession,
  landscape,
  onLeave,
  types,
  handOrder,
  rules,
  onResults,
}: {
  session: TableSession;
  setSession: (s: TableSession) => void;
  landscape: boolean;
  onLeave: () => void;
  types: CardType[];
  handOrder: HandOrder;
  rules: DeckRules;
  /** AC-8: at the game's end, save it and show the results screen. */
  onResults: () => void;
}) {
  const { players, rotations } = session;
  const state = session.rules!;
  const ix = indexTypes(types);
  const ctx = { types, rules };
  const layout = tableLayout(players.length, landscape, session.layout);
  const lastTap = useRef<number | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const manual = rules.allowManual;
  const reduced = useReducedMotion();
  // AC-8 Resolving slot: no-choice actions of the last step, one at a time, then any that waits on a choice.
  const [play, setPlay] = useState<{ items: Resolved[]; i: number } | null>(null);
  const [leaving, setLeaving] = useState<{ area: string; r: ResolvingCard } | null>(null);
  // AC-7 Draw N: several cards landing in one hand at once arrive one at a time, about 150 ms apart.
  const [arriving, setArriving] = useState<string[]>([]);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '';
  // A placed modifier (Goes to) is titled by its label: "+8 · Hold a player".
  const titleOf = (card: Card, effect: Effect, place?: boolean, i = 0, oneWay?: boolean) =>
    place ? card.label : oneWay ? 'Swap · one-way' : RESOLVE_TITLE[effect](cardSteps(ix, card)[i]?.n);
  const ofOf = (card: Card, place?: boolean, i = 0) => (place ? undefined : stepOf(cardSteps(ix, card).length, i));
  const stepText = (x: Resolved): string => {
    if (x.effect === 'shield') return 'Bust cancelled';
    if (x.auto === 'none') return NONE_TEXT[x.why ?? 'noTarget'];
    if (x.auto === 'fallback') return 'No one else · you';
    if (x.auto === 'card') return x.to === x.by ? `Your ${x.took!.label}` : `${nameOf(x.to!)}'s ${x.took!.label}`;
    if (x.auto === 'player') return x.to === x.by ? 'To you' : `To ${nameOf(x.to!)}`;
    return !x.to ? 'No one to target' : x.to === x.by ? 'On you' : `On ${nameOf(x.to)}`;
  };
  const shownOf = (x: Resolved): ResolvingCard => ({
    card: x.card,
    title: titleOf(x.card, x.effect, x.place, x.i),
    of: ofOf(x.card, x.place, x.i),
    step: stepText(x),
    badge: numberBadge(typeOf(ix, x.card)),
  });
  const slideAway = (area: string, r: ResolvingCard, to: 'hand' | 'discard') => {
    if (reduced) return setLeaving(null);
    setLeaving({ area, r: { ...r, leaving: to } });
    timers.current.push(setTimeout(() => setLeaving((l) => (l?.r.card.id === r.card.id ? null : l)), RESOLVE_OUT_MS));
  };
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(
      () => {
        const x = play.items[play.i]!;
        // A combo card stays in the slot between its steps.
        const after = play.items[play.i + 1]?.card.id ?? session.rules!.pending?.card.id;
        if (after !== x.card.id) slideAway(x.by, shownOf(x), x.effect === 'shield' ? 'discard' : wentTo(session.rules!, x.card));
        else setLeaving(null);
        setPlay(play.i + 1 < play.items.length ? { items: play.items, i: play.i + 1 } : null);
      },
      play.items[play.i]!.auto ? AUTO_MS : RESOLVE_MS,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  const act = (a: RulesAction) => {
    const next = rulesTable(state, a, ctx);
    setMode(null);
    if (next === state) return;
    setSession({ ...session, rules: next });
    if (a.type === 'setStarter') return;
    const paced =
      reduced || a.type === 'undo' || a.type === 'endRound' || a.type === 'nextRound'
        ? []
        : state.seats.flatMap((id) => {
            const had = new Set(state.hands[id]!.map((x) => x.id));
            const fresh = next.hands[id]!.filter((x) => !had.has(x.id));
            return fresh.length > 1 ? fresh.slice(1).map((x) => x.id) : [];
          });
    setArriving(paced);
    paced.forEach((cid, n) => timers.current.push(setTimeout(() => setArriving((l) => l.filter((x) => x !== cid)), (n + 1) * DEAL_GAP_MS)));
    const items = a.type === 'undo' || a.type === 'endRound' || a.type === 'nextRound' ? [] : (next.resolved ?? []);
    setPlay(items.length ? { items, i: 0 } : null);
    const p = state.pending;
    // A choice action is done once nothing waits on its card any more (every step of a combo): it slides away.
    if ((a.type === 'choose' || a.type === 'tapDraw') && p && next.pending?.card.id !== p.card.id && !next.queue.some((q) => q.t === 'step' && q.card.id === p.card.id))
      slideAway(
        p.by,
        {
          card: p.card,
          title: titleOf(p.card, pendingEffect(p), p.kind === 'target' && p.place, p.i, oneWayOf(p)),
          of: ofOf(p.card, p.kind === 'target' && p.place, p.i),
          step: pendingStep(p),
          badge: numberBadge(typeOf(ix, p.card)),
        },
        wentTo(next, p.card),
      );
    else if (a.type === 'undo') setLeaving(null);
    const shownNotes = next.notes.filter((n) => !SLOT_NOTES.includes(n));
    if (shownNotes.length && next.notes !== state.notes) {
      setNotes(shownNotes);
      timers.current.push(setTimeout(() => setNotes([]), NOTE_MS));
    } else setNotes([]);
  };

  // While earlier actions are still showing, what waits on a choice holds back (AC-8: in order, one at a time).
  const pending = play ? null : state.pending;
  const over = !!state.roundEnd;
  const picking = !pending && (mode?.kind === 'give' || mode?.kind === 'deal' || mode?.kind === 'putOut' || mode?.kind === 'bonusGive');
  const choice = state.bonusChoice ?? null;
  const target = (id: string): string | undefined => {
    // The bonus as −X: any other player, whether in, out or bust.
    if (mode?.kind === 'bonusGive') return choice && id !== choice.by ? `Hold to give −${choice.x}` : undefined;
    if (pending?.kind === 'target') {
      if (!pending.allowed.includes(id)) return undefined;
      return pending.place ? `Hold to give ${pending.card.label}` : TARGET_TEXT[pending.effect](cardSteps(ix, pending.card)[pending.i ?? 0]?.n);
    }
    if (!picking || !isIn(state, id)) return undefined;
    if (mode.kind === 'give') return id === state.active ? undefined : 'Hold to give';
    if (mode.kind === 'deal') return `Hold to deal ${mode.n}`;
    return 'Hold to put out';
  };
  const onTarget = (id: string) => {
    if (pending?.kind === 'target') return act({ type: 'choose', by: pending.by, player: id });
    if (mode?.kind === 'bonusGive' && choice) return act({ type: 'bonusChoice', by: choice.by, to: id });
    const by = state.active!;
    if (mode?.kind === 'give') act({ type: 'give', by, card: mode.card, to: id });
    else if (mode?.kind === 'deal') act({ type: 'deal', by, n: mode.n, to: id });
    else if (mode?.kind === 'putOut') act({ type: 'putOut', by, to: id });
  };
  /** Swap and discard: whose cards are being picked, and by whom. */
  const cardPick = pending?.kind === 'take' ? { area: pending.from, by: pending.by } : null;
  /** Tap to take (2027-01-02): who taps to take the next forced card, and how many are left. */
  const tapping = pending?.kind === 'draws' ? pending : null;
  const newest = (id: string): string | null => {
    const l = state.last;
    if (!l || (state.pending && state.pending.kind !== 'draws') || l.kind === 'endRound') return null;
    return state.hands[id]!.at(-1)?.id && l.before.hands[id]!.length < state.hands[id]!.length ? state.hands[id]!.at(-1)!.id : null;
  };

  /** AC-8: the Resolving slot in this area: the action showing now, the one waiting on a choice, or one sliding away. */
  const resolvingIn = (id: string): ResolvingCard | null => {
    const x = play?.items[play.i];
    if (x) return x.by === id ? shownOf(x) : leaving?.area === id ? leaving.r : null;
    if (pending && pending.by === id)
      return {
        card: pending.card,
        title: titleOf(pending.card, pendingEffect(pending), pending.kind === 'target' && pending.place, pending.i, oneWayOf(pending)),
        of: ofOf(pending.card, pending.kind === 'target' && pending.place, pending.i),
        step: pendingStep(pending),
        badge: numberBadge(typeOf(ix, pending.card)),
      };
    return leaving?.area === id ? leaving.r : null;
  };
  // The center: the round's end, its result, the game's end, or a short note.
  let side: (() => ReactNode) | null = null;
  const places = placements(rules, state.banked);
  if (state.scored) side = null;
  else if (over)
    side = () => (
      <div className="flex flex-col items-center gap-2 rounded-[20px] bg-bg p-3 shadow-[0_0_0_1.5px_var(--border)]">
        <NoWrap className="text-[15px] font-extrabold">{END_REASON[state.roundEnd!]}</NoWrap>
        <StartsChip players={players} starter={nextStarterOf(state)} onPick={(id) => act({ type: 'setStarter', id })} />
        <button
          type="button"
          onClick={() => act({ type: 'endRound' })}
          className="pointer-events-auto [block-size:44px] rounded-[22px] bg-btn px-5 text-[17px] font-extrabold text-btn-text"
        >
          <NoWrap>End round</NoWrap>
        </button>
      </div>
    );
  else if (notes.length)
    side = () => (
      <NoWrap role="status" className="block rounded-full bg-btn px-3 py-1.5 text-[15px] font-extrabold text-btn-text ring-4 ring-bg">
        {notes[0]}
      </NoWrap>
    );
  const facings = centerFacings(layout);
  // 2026-12-31: the end-of-round box shows once, facing the next round's starter (it turns with the Starts chip).
  const faceOf = (id: string): Rotation => rotations[id] ?? layout.slots.find((sl) => players[sl.seat]!.id === id)?.facing ?? facings[0];
  const once: Rotation | null = over && !state.scored ? faceOf(nextStarterOf(state)) : null;

  return (
    <div className="pt-safe pb-safe fixed inset-0 flex flex-col bg-bg">
      <h1 className="sr-only">Table</h1>
      <div className="relative grid flex-1 gap-2 p-2" style={gridStyle(layout)} data-table-layout={layoutFor(players.length, session.layout)}>
        {layout.slots.map((slot) => {
          const p = players[slot.seat]!;
          const id = p.id;
          const active = state.active === id && !over;
          const st = state.status[id]!;
          const choosing = pending && pending.by === id;
          const status =
            choice?.by === id
              ? mode?.kind === 'bonusGive'
                ? 'Pick a player'
                : 'Bonus'
              : st === 'bust'
                ? 'Bust'
                : st !== 'in'
                  ? 'Out'
                  : tapping?.who === id
                    ? 'Drawing'
                    : choosing && pending.kind !== 'draws'
                      ? pending.kind === 'target'
                        ? 'Pick a player'
                        : 'Pick a card'
                      : active
                        ? picking
                          ? 'Pick a player'
                          : 'Your turn'
                        : 'Waiting';
          const pts = pointsOf(state, id);
          const h = handScore(ix, state.hands[id]!, rules, state.bonus[id]! + pts);
          const result = state.scored ? state.rounds.at(-1)!.players[id]! : null;
          const banked = state.scored ? state.banked[id]! - result!.score : state.banked[id]!;
          // A bust loses its bonus points (2026-12-31).
          const br = st === 'bust' ? bustRound(state, ix, rules, id) : null;
          const round = result ? result.score : br ? br.score : h.score;
          const sh = shields(state, ix, id);
          const modNote =
            h.times !== 1 || h.plus !== 0
              ? `${h.numbers}${h.times !== 1 ? ` ×${timesText(h.times)}` : ''}${h.plus ? ` ${signed(h.plus)}` : ''} = ${h.score - state.bonus[id]! - pts}`
              : null;
          // Negative modifiers count on a bust: the note ends with the round's score, "Bust · duplicate 5 · −5".
          const bustNote = (b: BustReason, neg: number, score: number) => (neg ? `${bustText(b)} · ${signed(score)}` : bustText(b));
          const note = state.bust[id] ? bustNote(state.bust[id]!, br?.negative ?? 0, br?.score ?? 0) : modNote;
          // With its score, the bust note gets its own line (it doesn't fit beside the totals at 375 pt).
          const ownLine = !!br?.negative && !!state.bust[id];
          const info2 = ownLine ? (
            <NoWrap truncate className="min-w-0 tabular text-[14px] font-bold text-text-2" data-bust="">
              {note}
            </NoWrap>
          ) : null;
          const info = (
            <>
              <NoWrap
                className={`shrink-0 tabular text-[17px] font-extrabold ${st === 'stayed' || st === 'putOut' ? 'text-text-2' : ''}`}
                data-totals=""
              >{`${minusSign(banked)} → ${minusSign(banked + round)}`}</NoWrap>
              {state.aon[id] && (
                <NoWrap className="shrink-0 rounded-full bg-btn px-2 py-0.5 text-[13px] font-extrabold text-btn-text" data-aon="">
                  All or nothing
                </NoWrap>
              )}
              {pts !== 0 && st !== 'bust' && (
                <NoWrap className="shrink-0 tabular text-[14px] font-extrabold text-text-2" data-points="">
                  {`${signed(pts)} bonus`}
                </NoWrap>
              )}
              {sh > 0 && (
                <NoWrap className="shrink-0 text-[14px] font-extrabold text-text-2" aria-label={`${sh} ${sh === 1 ? 'Shield' : 'Shields'}`}>
                  {sh > 1 ? `🛡 ${sh}` : '🛡'}
                </NoWrap>
              )}
              {note && !ownLine && (
                // The last resort (NFR-6): a long note in a narrow strip truncates; the status tag already says Bust.
                <NoWrap truncate className="min-w-0 tabular text-[14px] font-bold text-text-2" {...(state.bust[id] ? { 'data-bust': '' } : {})}>
                  {note}
                </NoWrap>
              )}
            </>
          );
          let footer: ReactNode = null;
          if (state.last && state.last.by === id && !mode && !state.scored)
            footer = (
              <button type="button" onClick={() => act({ type: 'undo' })} className="h-11 shrink-0 rounded-[22px] bg-btn px-4 text-[15px] font-extrabold text-btn-text">
                <NoWrap>{RULES_UNDO_LABEL[state.last.kind]}</NoWrap>
              </button>
            );
          let overlay: ReactNode = null;
          if (result)
            overlay = (
              <div className="absolute inset-0 flex items-center justify-center" data-round-result="">
                <div className="pointer-events-auto flex flex-col items-center gap-0.5 rounded-[20px] bg-bg px-4 py-2 shadow-[0_0_0_1.5px_var(--border)]">
                  <NoWrap className="text-[14px] font-bold text-text-2" data-result-title="">
                    {result.bust ? bustText(result.bust) : result.allOrNothing ? (result.aonWon ? 'All or nothing · won' : 'All or nothing') : `Round ${state.round}`}
                  </NoWrap>
                  <NoWrap className="tabular text-[24px] leading-none font-extrabold">{signed(result.score)}</NoWrap>
                  {result.gave ? (
                    // 2027-01-02: the bonus given away, "gave −10 to Kylie" (its own line: it doesn't fit beside the title in a strip).
                    <NoWrap truncate data-user-text="" data-gave="" className="max-w-full tabular text-[14px] font-bold text-text-2">
                      {`Gave −${result.gave.x} to ${nameOf(result.gave.to)}`}
                    </NoWrap>
                  ) : null}
                  {result.minus ? (
                    // The unique numbers bonus given as −X (2026-12-31): "−10 from Kylie".
                    <NoWrap truncate data-user-text="" data-minus="" className="max-w-full tabular text-[14px] font-bold text-text-2">
                      {`−${result.minus} from ${nameOf(result.minusFrom!)}`}
                    </NoWrap>
                  ) : null}
                  <NoWrap className="tabular text-[15px] font-extrabold">{`Total ${minusSign(state.banked[id]!)} · ${state.gameOver && places[id] === 1 ? 'Winner' : ordinal(places[id]!)}`}</NoWrap>
                  {state.gameOver ? (
                    <button type="button" onClick={onResults} className="mt-1 h-11 shrink-0 rounded-[22px] bg-btn px-5 text-[17px] font-extrabold text-btn-text">
                      <NoWrap>Results</NoWrap>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => act({ type: 'nextRound' })}
                      className="mt-1 h-11 shrink-0 rounded-[22px] bg-btn px-5 text-[17px] font-extrabold text-btn-text"
                    >
                      <NoWrap>Next round</NoWrap>
                    </button>
                  )}
                </div>
              </div>
            );
          else if (choice?.by === id && mode?.kind !== 'bonusGive')
            overlay = (
              <Panel label="Unique numbers bonus">
                <NoWrap className="text-[15px] font-extrabold" data-bonus-choice="">
                  Bonus
                </NoWrap>
                <PanelButton onClick={() => act({ type: 'bonusChoice', by: id })}>{`Take +${choice.x}`}</PanelButton>
                <PanelButton onClick={() => setMode({ kind: 'bonusGive' })}>{`Give −${choice.x}`}</PanelButton>
              </Panel>
            );
          else if (active && !state.pending && mode?.kind === 'lift') {
            const card = state.hands[id]!.find((c) => c.id === mode.card);
            const canUse = !!card && usable(state, ix, card);
            // Auto-resolve (2027-01-02): a kept card with no valid use right now shows Use disabled, with why.
            const blocked = card && canUse ? keptBlocked(state, ctx, types, id, card.id) : null;
            overlay = card ? (
              <Panel label={`Card ${card.label}`}>
                <DeckCard label={card.label} color={card.color} size="sm" badge={numberBadge(typeOf(ix, card))} aria-hidden="true" />
                {canUse && (
                  <div className="flex flex-col items-center gap-0.5">
                    <PanelButton disabled={!!blocked} onClick={() => act({ type: 'use', by: id, card: card.id })}>
                      Use
                    </PanelButton>
                    {blocked && (
                      <NoWrap truncate className="max-w-full text-[13px] font-bold text-text-2" data-use-blocked="">
                        {NONE_TEXT[blocked]}
                      </NoWrap>
                    )}
                  </div>
                )}
                {manual && <PanelButton onClick={() => act({ type: 'discard', by: id, card: card.id })}>Discard</PanelButton>}
                {manual && (
                  <PanelButton disabled={!state.seats.some((o) => o !== id && isIn(state, o))} onClick={() => setMode({ kind: 'give', card: card.id })}>
                    Give
                  </PanelButton>
                )}
                <CloseButton label="Put the card back" onClick={() => setMode(null)} />
              </Panel>
            ) : null;
          } else if (active && !state.pending && mode?.kind === 'menu')
            overlay = (
              <Panel label="Deck">
                {([1, 2, 3] as const).map((n) => (
                  <PanelButton key={n} disabled={!state.deck.length && !state.discard.length} onClick={() => setMode({ kind: 'deal', n })}>
                    {`Deal ${n}`}
                  </PanelButton>
                ))}
                <PanelButton onClick={() => setMode({ kind: 'putOut' })}>Put out</PanelButton>
                <PanelButton onClick={() => act({ type: 'skip', by: id })}>Skip</PanelButton>
                <CloseButton label="Close the deck menu" onClick={() => setMode(null)} />
              </Panel>
            );
          // Tap to take (2027-01-02): the drawing player's area shows what's left; a tap anywhere in it takes one.
          const taps = tapping?.who === id && !over;
          if (taps && !overlay)
            overlay = (
              <div className="absolute inset-0 flex items-end justify-center pb-1">
                <NoWrap role="status" data-tap-draw="" className="rounded-full bg-btn px-3.5 py-1.5 text-[15px] font-extrabold text-btn-text">
                  {`Tap to draw · ${tapping.left} left`}
                </NoWrap>
              </div>
            );
          const free = active && !mode && !state.pending && !choice;
          // Tapping a card lifts it only where something can be done with it: Use (a kept action), or the manual tools.
          const liftable = (cid: string) => {
            const c = state.hands[id]!.find((x) => x.id === cid);
            return manual || (!!c && usable(state, ix, c));
          };
          let onCard: ((cid: string) => void) | undefined;
          const drawTap = (now: number) => {
            if (!acceptTap(lastTap.current, now)) return;
            lastTap.current = now;
            act({ type: 'draw', by: id });
          };
          const takeTap = (now: number) => {
            if (!acceptTap(lastTap.current, now)) return;
            lastTap.current = now;
            act({ type: 'tapDraw', by: id });
          };
          if (cardPick && cardPick.area === id) onCard = (cid) => act({ type: 'choose', by: cardPick.by, card: cid });
          else if (taps) onCard = () => takeTap(performance.now());
          else if (free || (active && mode?.kind === 'lift'))
            onCard = (cid) => {
              if (mode?.kind === 'lift' && mode.card === cid) return setMode(null);
              if (liftable(cid)) setMode({ kind: 'lift', card: cid });
              // 2026-12-31: with manual actions off, a tap anywhere draws, a card included (not a kept action).
              else if (!manual && free) drawTap(performance.now());
              else if (mode?.kind === 'lift') setMode(null);
            };
          return (
            <div key={id} style={slotStyle(slot)} className="min-h-0 min-w-0">
              <TableArea
                player={p}
                rotation={rotations[id] ?? slot.facing}
                active={active}
                status={status}
                tone={st === 'bust' ? 'bust' : st !== 'in' ? 'out' : null}
                verdict={state.verdicts?.[id] ?? null}
                info={info}
                info2={info2}
                hand={sortHand(state.hands[id]!, types, handOrder).filter((x) => !arriving.includes(x.id))}
                newest={newest(id)}
                footer={footer}
                picking={cardPick?.area === id}
                badgeOf={(c) => numberBadge(typeOf(ix, c))}
                resolving={resolvingIn(id)}
                pickable={
                  pending?.kind === 'take' && pending.effect !== 'discard' && cardPick?.area === id ? (c) => takeable(state, ix, rules, id).some((x) => x.id === c.id) : undefined
                }
                liftedId={active && mode?.kind === 'lift' ? mode.card : null}
                onCard={onCard}
                onTap={taps ? takeTap : free ? drawTap : active && mode?.kind === 'lift' ? () => setMode(null) : undefined}
                // AC-8: hold to stay. All or nothing: holding does nothing.
                onHold={free && !state.aon[id] ? () => act({ type: 'stay', by: id }) : undefined}
                overlay={overlay}
                targetLabel={target(id)}
                onTarget={() => onTarget(id)}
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
              <div {...(once !== null ? { 'data-end-box': '' } : {})}>{side()}</div>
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
            {state.scored ? (
              <button
                type="button"
                aria-label={RULES_UNDO_LABEL.endRound}
                onClick={() => act({ type: 'undo' })}
                className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-btn text-btn-text ring-4 ring-bg"
              >
                <UndoIcon width={24} height={24} />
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
              // AC-8: with manual actions off, the deck button shows no menu, so it isn't shown.
              manual &&
              !over && (
                <button
                  type="button"
                  aria-label="Deck"
                  aria-expanded={mode?.kind === 'menu'}
                  disabled={!!state.pending}
                  onClick={() => setMode(mode?.kind === 'menu' ? null : { kind: 'menu' })}
                  className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-btn text-btn-text ring-4 ring-bg disabled:opacity-40"
                >
                  <DeckIcon />
                </button>
              )
            )}
          </div>
          {side && once === null && <Facing rotation={facings[1]}>{side()}</Facing>}
        </div>
      </div>
    </div>
  );
}
