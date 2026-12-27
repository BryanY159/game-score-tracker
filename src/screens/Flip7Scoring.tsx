import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomToolbar } from '../components/BottomToolbar';
import { GameHeader, PrimaryToolButton, TimerChip, ToolButton, TwoPaneGame } from '../components/GameChrome';
import { useLandscape } from '../hooks/useLandscape';
import { projectRound, projectedTotals } from '../games/flip7/projection';
import { badgeFor, ranks, stripParts, type Badge } from '../games/flip7/badges';
import { isPending, pendingChoices, withChoice } from '../games/flip7/brutalChoice';
import { nextAfterTransfer, transferHands } from '../games/flip7/transfer';
import { TransferSheet } from '../games/flip7/TransferSheet';
import { PausedOverlay, PauseButton, useGameControls, useGameShortcuts } from '../components/GameControls';
import { CancelIcon, RoundsIcon, UndoIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { db } from '../db/schema';
import type { MatchBundle } from '../db/repos/matches';
import { confirmDraft, listRounds, reopenLastRound, saveDraft, updateRound } from '../db/repos/rounds';
import type { Round } from '../domain/types';
import { EntryPanel } from '../games/flip7/EntryPanel';
import { Flip7Row, Flip7Tile } from '../games/flip7/Flip7Row';
import { blankRaw, flip7Entries, hasFlip7, isEntered, rawOf, roundScores, rulesOf, type EntryMode, type Flip7Raw } from '../games/flip7/scoring';
import { Flip7ChoiceSheet } from '../games/flip7/Flip7ChoiceSheet';
import { editionTag } from '../games/flip7/FlipmasTag';
import { useCelebrate } from '../components/Celebration';
import { useStandings } from '../hooks/useStandings';
import { RoundEditor } from '../games/RoundEditor';
import { editorStandings } from '../games/flip7/brutalChoice';
import { RoundsSheet } from '../games/dutchBlitz/RoundsSheets';
import { outcomeFor } from '../games/outcome';
import { roundTotals } from '../games/rounds';
import { requireGame } from '../games/registry';

/** FR-8 Flip 7 on the rounds template, entered with the card selector (no keypad since 2026-12-26). */
export function Flip7Scoring({ bundle }: { bundle: MatchBundle }) {
  const { match, seats, rounds } = bundle;
  const navigate = useNavigate();
  const game = requireGame(match.gameKey);
  const controls = useGameControls(match);
  const paused = match.pausedAt !== null;
  const outcome = outcomeFor(bundle);
  // Saved games may carry an old `entryMode` setting; it's ignored now (FR-8 AC-9).
  const mode: EntryMode = 'cards';
  // FR-8 AC-15: the edition's scoring, and Brutal Mode (With a Vengeance only).
  const rules = rulesOf(match.settings);
  const flipmas = rules.edition === 'flipmas';
  const brutal = rules.edition === 'vengeance' && rules.brutal;
  const ids = seats.map((s) => s.player.id);
  const confirmedCount = rounds.filter((r) => r.confirmed).length;
  const roundNumber = confirmedCount + 1;
  const draft = rounds.find((r) => !r.confirmed);
  const totals = roundTotals(ids, rounds);
  const targets = seats.map((s) => s.mp.target ?? game.defaultTarget ?? 0);
  const handicap = new Set(targets).size > 1;
  const targetOf = Object.fromEntries(seats.map((s, i) => [s.player.id, targets[i]!]));

  const rawsOf = (r: Round | undefined) => Object.fromEntries(ids.map((id) => [id, rawOf(r?.entries.find((e) => e.playerId === id), mode)]));
  // The round being entered lives here and is saved on every change (R-7); never reloaded from late
  // database updates (see M7). Only Confirm and Undo replace it.
  const [raws, setRaws] = useState<Record<string, Flip7Raw>>(() => rawsOf(draft));
  const [active, setActive] = useState<string>(() => ids.find((id) => !isEntered(rawsOf(draft)[id]!)) ?? ids[0]!);
  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState<Round | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [lastTransfer, setLastTransfer] = useState<{ before: Record<string, Flip7Raw>; active: string } | null>(null);
  // Totals shown through Confirm round and Undo: held at what they already show until the database
  // catches up, so a total that doesn't change doesn't dip and count back up (FR-19).
  const [hold, setHold] = useState<{ count: number; totals: Record<string, number> } | null>(null);
  // Released as soon as the confirmed rounds change (adjusting state while rendering, not in an effect).
  if (hold && hold.count !== confirmedCount) setHold(null);
  const holding = hold && hold.count === confirmedCount ? hold : null;
  // FR-8 AC-16: the Brutal Flip 7 choice sheet. At Confirm round, one sheet per pending Flip 7 in
  // seat order (choices so far kept in `raws` until the last one confirms the round); or changing
  // a choice already saved (a reopened round).
  const [choice, setChoice] = useState<{ queue: string[]; raws: Record<string, Flip7Raw> } | { change: string } | null>(null);
  const entriesOf = (r: Record<string, Flip7Raw>) => flip7Entries(ids.map((id) => ({ playerId: id, raw: r[id]! })), rules);
  const allEntered = ids.every((id) => isEntered(raws[id]!));
  const blank = ids.every((id) => !isEntered(raws[id]!));
  const over = outcome.complete;

  const celebrate = useCelebrate();
  const standing = useStandings(
    seats.map((s, i) => ({ playerId: s.player.id, name: s.player.name, total: totals[s.player.id] ?? 0, target: targets[i]! })),
    confirmedCount,
  );

  function set(playerId: string, input: Flip7Raw) {
    let raw = input;
    const newFlip7 = hasFlip7(raw) && !hasFlip7(raws[playerId]!);
    // A Flip 7 gets a mini celebration (FR-19 AC-2).
    // In Brutal Mode the "flipped 7!" sheet is the moment instead: its +15 may be given away.
    if (newFlip7 && !brutal) celebrate('flip7', seats.find((s) => s.player.id === playerId)!.player.name);
    // FR-8 AC-16: a Brutal Flip 7's choice is made at Confirm round; it clears when the Flip 7 goes.
    if (!hasFlip7(raw) && raw.flip7Choice) raw = { ...raw, flip7Choice: undefined };
    commit({ ...raws, [playerId]: raw });
  }
  function commit(next: Record<string, Flip7Raw>, transfer: { before: Record<string, Flip7Raw>; active: string } | null = null) {
    setRaws(next);
    setLastTransfer(transfer);
    void saveDraft(
      db,
      match.id,
      entriesOf(next),
      null, // no dealer in Flip 7 (removed 2026-11-18); old rounds keep theirs, unused
    );
  }
  // FR-8 AC-18: Transfer the active player's hand; Undo puts it back in one step.
  function transfer(to: string) {
    const next = transferHands(raws, active, to);
    setTransferOpen(false);
    if (!next) return;
    commit(next, { before: raws, active });
    setActive(nextAfterTransfer(ids, next, active));
  }
  function nextPlayer() {
    const i = ids.indexOf(active);
    const order = [...ids.slice(i + 1), ...ids.slice(0, i + 1)];
    setActive(order.find((id) => !isEntered(raws[id]!) && id !== active) ?? ids[(i + 1) % ids.length]!);
  }

  // Keep the player being entered in view (8 players on a small iPhone, R-2).
  useEffect(() => {
    document.getElementById(`flip7-row-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const justConfirmed = useRef(false);
  useEffect(() => {
    if (outcome.complete && justConfirmed.current) navigate(`/play/${match.id}/results`);
    justConfirmed.current = false;
  }, [outcome.complete, confirmedCount, match.id, navigate]);

  function confirm() {
    // FR-8 AC-16: a pending Brutal Flip 7 is chosen first; the last choice confirms the round.
    const pending = pendingChoices(ids, raws, rules);
    if (pending.length) setChoice({ queue: pending, raws });
    else void confirmWith(raws);
  }
  async function confirmWith(final: Record<string, Flip7Raw>) {
    const entries = entriesOf(final);
    setHold({ count: confirmedCount, totals: shownTotals });
    setLastTransfer(null);
    setRaws(rawsOf(undefined));
    setActive(ids[0]!);
    justConfirmed.current = true;
    await confirmDraft(db, match.id, entries);
  }
  async function undo() {
    if (lastTransfer) {
      commit(lastTransfer.before);
      setActive(lastTransfer.active);
      return;
    }
    // The reopened round's hands come back now, the totals held until its scores leave the banked totals.
    const last = [...rounds].filter((r) => r.confirmed).sort((a, b) => b.number - a.number)[0];
    setHold({ count: confirmedCount, totals: shownTotals });
    if (last) setRaws(rawsOf(last));
    await reopenLastRound(db, match.id);
    const reopened = (await listRounds(db, match.id)).find((r) => !r.confirmed);
    setRaws(rawsOf(reopened));
  }
  const canUndo = !!lastTransfer || (blank && confirmedCount > 0);

  useGameShortcuts(game.name, match, { back: controls.exitToHome, undo: { run: undo, enabled: canUndo } });

  // This round's points per player, round-level (a Brutal −15 lands on its target).
  const points = roundScores(ids.map((id) => ({ playerId: id, raw: raws[id]! })), rules);
  // FR-8 AC-17: the pills show projected totals (banked + this round as entered); results use banked only.
  const projected = projectedTotals(totals, over ? {} : points, ids);
  const shownTotals = holding?.totals ?? projected;
  // FR-8 AC-12: live "more to win", worked out on every change to anyone's entry.
  const projection = over
    ? null
    : projectRound(seats.map((s, i) => ({ playerId: s.player.id, name: s.player.name, total: totals[s.player.id] ?? 0, target: targets[i]!, raw: raws[s.player.id]!, points: points[s.player.id] })));

  const raw = raws[active]!;
  const activeName = seats.find((s) => s.player.id === active)!.player.name;
  const bustNow = () => {
    set(active, raw.mode === 'number' ? { ...(blankRaw('cards') as Extract<Flip7Raw, { mode: 'cards' }>), bust: true } : { ...raw, bust: true });
    nextPlayer();
  };
  // A round typed before the keypad was removed shows as a note; tapping a card starts it with cards.
  const shown: Flip7Raw = raw.mode === 'cards' ? raw : ({ ...blankRaw('cards'), bust: raw.bust } as Flip7Raw);

  const land = useLandscape();
  // FR-8 AC-14: half-width pills in two columns for 4 or more players on the phone.
  const grid = !land && seats.length >= 4;
  const header = (
    <GameHeader
      title={game.name}
      sub={`Round ${over ? confirmedCount : roundNumber}`}
      oneLine={!land}
      tag={editionTag(match)}
      onBack={controls.exitToHome}
      trailing={
        <TimerChip match={match}>
          <PauseButton match={match} />
        </TimerChip>
      }
    />
  );
  const banners = (
    <>
      {outcome.extraRound && (
        <p className="m-0 rounded-2xl bg-surface px-3.5 py-3 text-[15px] leading-snug font-bold" role="status">
          Tie-break round: everyone plays one more round.
        </p>
      )}
      {over && (
        <p className="m-0 rounded-2xl bg-surface px-3.5 py-3 text-[15px] leading-snug" role="status">
          Game over: a player reached their target. Edit a round or Undo to keep playing.
        </p>
      )}
      {land && (
        <div className="flex justify-between px-2 text-[13px] text-text-2">
          <NoWrap>Tap a player to enter their cards</NoWrap>
          <NoWrap>Round · Total</NoWrap>
        </div>
      )}
    </>
  );
  // FR-8 AC-14: rows stay in seat order; standings show as badges (ranks by projected total once
  // anything is scored, or the AC-12 status while anyone is projected over).
  const placed = confirmedCount > 0 || !blank ? ranks(seats.map((s, i) => ({ playerId: s.player.id, total: shownTotals[s.player.id]!, target: targets[i]! }))) : null;
  // FR-8 AC-16: a pending Brutal Flip 7 shows "Flip 7 · choose" in place of the rank or status.
  const badge = (id: string): Badge | null =>
    over ? null : isPending(raws[id]!, rules) ? { kind: 'status', label: 'Flip 7 · choose', tone: 'light', crown: false } : badgeFor(id, placed?.[id] ?? null, projection);
  const rows = grid ? (
    <div className="grid grid-cols-2 gap-2" data-layout="grid">
      {seats.map((s) => (
        <div key={s.mp.id} id={`flip7-row-${s.player.id}`} className="min-w-0 scroll-my-1.5">
          <Flip7Tile
            points={points[s.player.id]}
            seat={s}
            raw={raws[s.player.id]!}
            total={shownTotals[s.player.id]!}
            banked={holding ? shownTotals[s.player.id]! : (totals[s.player.id] ?? 0)}
            badge={badge(s.player.id)}
            crownPop={standing.popFor === s.player.id}
            active={!over && s.player.id === active}
            disabled={paused || over}
            onOpen={() => setActive(s.player.id)}
          />
        </div>
      ))}
    </div>
  ) : (
    <div className="grid grid-cols-1 gap-2 [@media(max-height:700px)]:gap-1.5">
      {seats.map((s, i) => (
        <div key={s.mp.id} id={`flip7-row-${s.player.id}`} className="scroll-my-1.5">
          <Flip7Row
            points={points[s.player.id]}
            badge={badge(s.player.id)}
            crownPop={standing.popFor === s.player.id}
            seat={s}
            raw={raws[s.player.id]!}
            total={shownTotals[s.player.id]!}
            banked={holding ? shownTotals[s.player.id]! : (totals[s.player.id] ?? 0)}
            target={targets[i]!}
            showTarget={handicap}
            active={!over && s.player.id === active}
            compact={false}
            disabled={paused || over}
            onSelect={() => setActive(s.player.id)}
          />
        </div>
      ))}
    </div>
  );
  const entry = !over && !paused && (
    <EntryPanel
      name={activeName}
      raw={shown}
      note={raw.mode === 'number' && raw.value !== null ? `Typed ${raw.value}${raw.flip7 ? ' + 15' : ''}` : undefined}
      onChange={(r) => set(active, r)}
      onBust={bustNow}
      onNext={nextPlayer}
      onEnter={() => (allEntered ? void confirm() : nextPlayer())}
      flipmas={flipmas}
      rules={rules}
      onTransfer={() => setTransferOpen(true)}
      flip7Choice={
        // A choice is only made at Confirm round; a reopened round's saved choice can be changed here.
        brutal && hasFlip7(raw) && raw.flip7Choice
          ? {
              label: raw.flip7Choice.type === 'penalty' ? `−15 to ${seats.find((s) => s.player.id === (raw.flip7Choice as { targetPlayerId: string }).targetPlayerId)?.player.name ?? '?'}` : '+15',
              onOpen: () => setChoice({ change: active }),
            }
          : null
      }
      strip={projection ? stripParts(projection.standings[active], projection.leaderName) : null}
    />
  );
  const toolbar = (
    <BottomToolbar>
      <ToolButton icon={<UndoIcon />} label="Undo" disabled={paused || !canUndo} onClick={undo} />
      <ToolButton icon={<RoundsIcon />} label="Rounds" onClick={() => setListOpen(true)} />
      {over ? (
        <PrimaryToolButton disabled={paused} onClick={() => navigate(`/play/${match.id}/results`)}>
          See results
        </PrimaryToolButton>
      ) : (
        <PrimaryToolButton disabled={paused || !allEntered} onClick={confirm}>
          Confirm round
        </PrimaryToolButton>
      )}
      <ToolButton icon={<CancelIcon />} label="Cancel" onClick={controls.openCancel} />
    </BottomToolbar>
  );
  const sheets = (
    <>
      {controls.element}
      {choice && 'queue' in choice && (
        <Flip7ChoiceSheet
          key={choice.queue[0]}
          flipper={choice.queue[0]!}
          seats={seats}
          context={{ ids, banked: totals, targets: targetOf, raws: choice.raws, rules }}
          action="confirm round"
          onConfirm={(c) => {
            const next = withChoice(choice.raws, choice.queue[0]!, c);
            const rest = choice.queue.slice(1);
            if (rest.length) setChoice({ queue: rest, raws: next });
            else {
              setChoice(null);
              void confirmWith(next);
            }
          }}
          onClose={() => setChoice(null)}
        />
      )}
      {choice && 'change' in choice && (
        <Flip7ChoiceSheet
          flipper={choice.change}
          seats={seats}
          context={{ ids, banked: totals, targets: targetOf, raws, rules }}
          initial={raws[choice.change]!.flip7Choice ?? null}
          action="done"
          onConfirm={(c) => {
            set(choice.change, { ...raws[choice.change]!, flip7Choice: c });
            setChoice(null);
          }}
          onClose={() => setChoice(null)}
        />
      )}
      {transferOpen && <TransferSheet from={active} seats={seats} raws={raws} points={points} onPick={transfer} onClose={() => setTransferOpen(false)} />}
      {listOpen && !editing && <RoundsSheet seats={seats} rounds={rounds} onClose={() => setListOpen(false)} onOpen={(r) => setEditing(r)} />}
      {editing && (
        <RoundEditor
          gameKey={match.gameKey}
          flipmas={flipmas}
          rules={rules}
          seats={seats}
          round={editing}
          standings={match.gameKey === 'flip7' ? editorStandings(seats, rounds, editing, game.defaultTarget ?? 0) : undefined}
          onClose={() => setEditing(null)}
          onSave={async (entries) => {
            await updateRound(db, editing.id, entries);
            setEditing(null);
          }}
        />
      )}
    </>
  );

  if (land) {
    return (
      <TwoPaneGame
        header={header}
        overlay={<PausedOverlay match={match} />}
        left={
          <>
            {banners}
            {rows}
          </>
        }
        right={entry}
        toolbar={toolbar}
        after={sheets}
      />
    );
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-3xl flex-col overflow-hidden" data-layout="flip7">
      {header}
      <main className="relative flex min-h-0 flex-1 flex-col">
        <PausedOverlay match={match} />
        <div data-testid="flip7-list" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-3 [@media(max-height:700px)]:pb-1.5">
          {banners}
          {rows}
        </div>
      </main>
      <div className="pb-safe shrink-0 bg-bg">
        {entry && (
          <div className="border-t border-border px-3 pt-2 pb-1">
            <div className="mx-auto max-w-lg">{entry}</div>
          </div>
        )}
        {toolbar}
      </div>
      {sheets}
    </div>
  );
}
