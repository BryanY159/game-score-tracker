import { FlipmasTag } from '../games/flip7/FlipmasTag';
import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { BottomToolbar } from '../components/BottomToolbar';
import { GameScreen, PrimaryToolButton } from '../components/GameChrome';
import { CheckIcon, PencilIcon, PlayIcon, SettingsIcon } from '../components/Icons';
import { key, useShortcuts } from '../hooks/useShortcuts';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { Podium, type PodiumEntry } from '../components/Podium';
import { db } from '../db/schema';
import { appendEvent, createMatch, finalizeMatch, getMatchBundle, type MatchBundle } from '../db/repos/matches';
import { playAgainLineup, playAgainSettings } from '../games/playAgain';
import { TieScreen, type TieDecision } from '../components/TieScreen';
import { Button } from '../components/Button';
import { COLOR_HEX } from '../domain/colors';
import { ordinal } from '../domain/placement';
import { elapsedMs, formatLength } from '../domain/timer';
import { headline, outcomeFor, sharedNames } from '../games/outcome';
import { gameOf } from '../games/registry';
import { deckSettings } from '../games/deck';
import { Gone } from './PlacementScoring';

export function Results() {
  const { matchId = '' } = useParams();
  const bundle = useLiveQuery(() => getMatchBundle(db, matchId), [matchId]);
  if (bundle === undefined) return null;
  // FR-22 AC-9: a deck game is saved when it ends, so its results are shown finished.
  if (bundle?.match.gameKey === 'deck' && bundle.match.status === 'finished') return <DeckResults bundle={bundle} />;
  if (bundle === null || bundle.match.status !== 'inProgress') return <Gone />;
  return <ResultsView bundle={bundle} />;
}

/** FR-12: podium, places, length; Finalize saves (FR-6 AC-4, FR-10 AC-4). */
function ResultsView({ bundle }: { bundle: MatchBundle }) {
  const { match, seats } = bundle;
  const navigate = useNavigate();
  const game = gameOf(match);
  const [saving, setSaving] = useState(false);
  const outcome = outcomeFor(bundle);
  const [tieOpen, setTieOpen] = useState(true);
  // FR-20: P is Play again on Results, once any tie is settled (like Finalize).
  const ready = outcome.complete && outcome.tie.length === 0 && !saving;
  useShortcuts('Results', [{ keys: 'P', label: 'Play again (finalizes this game first)', match: key('p'), enabled: ready, run: () => void playAgain() }]);
  if (!outcome.complete) return <Navigate to={`/play/${match.id}`} replace />;
  const tied = outcome.tie;
  const busy = saving || tied.length > 0;
  const isRounds = gameOf(match).template === 'rounds';
  const handicapped = isRounds ? seats.filter((s) => s.mp.target !== null && s.mp.target !== game.defaultTarget) : [];

  async function decideTie(d: TieDecision) {
    await appendEvent(db, match.id, {
      type: 'tieDecision',
      decision: d.kind === 'shared' ? { kind: 'shared', playerIds: tied.map((s) => s.player.id) } : d,
      rounds: outcome.roundCount,
    });
    setTieOpen(false);
  }

  const endedAt = outcome.endedAt ?? match.updatedAt;
  const length = elapsedMs({ ...match, endedAt });
  const podium: PodiumEntry[] = outcome.rows.slice(0, 3).map((r, i) => ({
      key: r.seat.mp.id,
      name: r.seat.player.name,
      emoji: r.seat.player.emoji,
      color: r.seat.mp.color,
      place: r.place,
      step: (i + 1) as 1 | 2 | 3,
      primary: r.detail ? r.value : undefined,
      secondary: r.detail ?? r.value,
    }));
  const rest = outcome.rows.slice(podium.length);

  /** Done: finalize, then Home. */
  async function finalize() {
    await save();
    navigate('/', { replace: true });
  }

  /**
   * FR-12 AC-3 (2027-01-02): finalize, then start the next game at once: same players, seats and
   * options, with the next player first. Too few players left (deleted since): Change setup instead.
   */
  async function playAgain() {
    await save();
    const lineup = playAgainLineup(bundle);
    if (!lineup) return navigate(`/new/${match.gameKey}?from=${match.id}`, { replace: true });
    const next = await createMatch(db, match.gameKey, lineup, playAgainSettings(bundle));
    navigate(`/play/${next.id}`, { replace: true });
  }

  /** Change setup: finalize, then open setup pre-filled from this game (the old Play again). */
  async function changeSetup() {
    await save();
    navigate(`/new/${match.gameKey}?from=${match.id}`, { replace: true });
  }

  async function save() {
    setSaving(true);
    // FR-7 AC-8: Ticket to Ride's turn log is deleted with it; the breakdown stays in details.
    await finalizeMatch(db, match.id, outcome.results, endedAt, undefined, {
      endedEarly: outcome.endedEarly,
      deleteTurnLog: match.gameKey === 'ticketToRide',
    });
  }

  return (
    <GameScreen>
      <header className="pt-safe relative flex flex-col items-center gap-0.5 px-5 pt-8 text-center">
        {/* Edit scores moved here from the toolbar (2027-01-02), which now holds the three Results buttons. */}
        <button
          type="button"
          aria-label="Edit scores"
          disabled={saving}
          onClick={() => navigate(match.gameKey === 'ticketToRide' ? `/play/${match.id}/final` : `/play/${match.id}`)}
          className="absolute top-[max(8px,env(safe-area-inset-top))] right-2 flex h-11 items-center gap-1 rounded-[22px] px-3 text-[15px] font-bold text-text disabled:opacity-35"
        >
          <PencilIcon width={18} height={18} />
          <NoWrap>Edit</NoWrap>
        </button>
        <div className="flex items-center gap-2">
          <NoWrap className="text-[15px] text-text-2">{game.name} · Final results</NoWrap>
          <FlipmasTag match={match} />
        </div>
        <NoWrap as="h1" truncate className="m-0 max-w-full text-[30px] font-extrabold">
          {tied.length ? 'Tied for first' : headline(outcome)}
        </NoWrap>
        {sharedNames(outcome) && (
          <NoWrap truncate className="max-w-full text-[17px] font-bold">
            {sharedNames(outcome)}
          </NoWrap>
        )}
        <NoWrap className="text-[15px] text-text-2">{outcome.subtitle}</NoWrap>
      </header>
      <main className="flex flex-1 flex-col pb-4">
        <Podium entries={podium} />
        <ul className="m-0 mt-3.5 flex list-none flex-col gap-2 px-4">
          {rest.map((r) => (
            <li
              key={r.seat.mp.id}
              className="flex h-12 items-center gap-2.5 rounded-3xl pr-4 pl-1.5 text-white"
              style={{ background: COLOR_HEX[r.seat.mp.color] }}
            >
              <Avatar emoji={r.seat.player.emoji} size={36} />
              <NoWrap truncate className="flex-1 text-base font-bold">
                {ordinal(r.place)} · {r.seat.player.name}
              </NoWrap>
              {r.detail && <NoWrap className="tabular text-[14px]">{r.detail.split(' · ')[0]}</NoWrap>}
              <NoWrap className={`tabular ${r.detail ? 'text-[22px] font-extrabold' : 'text-[14px]'}`}>{r.value}</NoWrap>
            </li>
          ))}
        </ul>
        <div className={`mx-4 mt-4 grid gap-2 ${match.gameKey === 'flip7' ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <Tile label="Length" value={formatLength(length)} />
          {isRounds ? <Tile label="Rounds" value={String(outcome.roundCount)} /> : <Tile label="Players" value={String(seats.length)} />}
          {match.gameKey === 'flip7' && (
            <Tile label="Flip 7s" value={String(outcome.results.reduce((n, r) => n + Number((r.details as { flip7Count?: number }).flip7Count ?? 0), 0))} />
          )}
        </div>
        {isRounds && (
          <p className="mx-4 mt-3 mb-0 rounded-2xl border-[1.5px] border-border px-3.5 py-3 text-[14px] leading-snug text-text-2">
            Winner is the largest margin past their own target.
            {handicapped.map((s) => ` ${s.player.name} played to ${s.mp.target}.`).join('')}
          </p>
        )}
        {tied.length > 0 && (
          <div className="mx-4 mt-3">
            <Button className="w-full" onClick={() => setTieOpen(true)}>
              Settle the tie
            </Button>
          </div>
        )}
      </main>
      <ResultsActions disabled={busy} onPlayAgain={playAgain} onChangeSetup={changeSetup} onDone={finalize} />
      {tied.length > 0 && tieOpen && (
        <TieScreen
          tied={tied}
          reason={
            match.gameKey === 'ticketToRide'
              ? 'are tied on total, completed tickets and the longest path.'
              : `are tied on margin past target and on total.${match.gameKey === 'flip7' ? ' The official rule: everyone plays another round.' : ''}`
          }
          onClose={() => setTieOpen(false)}
          onDecide={decideTie}
          playAnotherRound={
            match.gameKey === 'flip7'
              ? async () => {
                  await appendEvent(db, match.id, { type: 'extraRound', afterRounds: outcome.roundCount });
                  navigate(`/play/${match.id}`, { replace: true });
                }
              : undefined
          }
        />
      )}
    </GameScreen>
  );
}

/** FR-22 AC-8, AC-9: a finished deck game. It's already saved; Play again goes back to the table. */
function DeckResults({ bundle }: { bundle: MatchBundle }) {
  const { match, seats } = bundle;
  const navigate = useNavigate();
  const game = gameOf(match);
  const outcome = outcomeFor(bundle);
  const { deckId } = deckSettings(match);
  const podium: PodiumEntry[] = outcome.rows.slice(0, 3).map((r, i) => ({
    key: r.seat.mp.id,
    name: r.seat.player.name,
    emoji: r.seat.player.emoji,
    color: r.seat.mp.color,
    place: r.place,
    step: (i + 1) as 1 | 2 | 3,
    secondary: r.value,
  }));
  const rest = outcome.rows.slice(podium.length);
  return (
    <GameScreen>
      <header className="pt-safe flex flex-col items-center gap-0.5 px-5 pt-8 text-center">
        <NoWrap truncate className="max-w-full text-[15px] text-text-2">
          {`${game.name} · ${match.endedEarly ? 'Ended early' : 'Final results'}`}
        </NoWrap>
        <NoWrap as="h1" truncate className="m-0 max-w-full text-[30px] font-extrabold">
          {headline(outcome)}
        </NoWrap>
        {sharedNames(outcome) && (
          <NoWrap truncate className="max-w-full text-[17px] font-bold">
            {sharedNames(outcome)}
          </NoWrap>
        )}
        <NoWrap className="text-[15px] text-text-2">{outcome.subtitle}</NoWrap>
      </header>
      <main className="flex flex-1 flex-col pb-4">
        <Podium entries={podium} />
        <ul className="m-0 mt-3.5 flex list-none flex-col gap-2 px-4">
          {rest.map((r) => (
            <li key={r.seat.mp.id} className="flex h-12 items-center gap-2.5 rounded-3xl pr-4 pl-1.5 text-white" style={{ background: COLOR_HEX[r.seat.mp.color] }}>
              <Avatar emoji={r.seat.player.emoji} size={36} />
              <NoWrap truncate className="flex-1 text-base font-bold">
                {ordinal(r.place)} · {r.seat.player.name}
              </NoWrap>
              <NoWrap className="tabular text-[14px]">{r.value}</NoWrap>
            </li>
          ))}
        </ul>
        <div className="mx-4 mt-4 grid grid-cols-2 gap-2">
          <Tile label="Length" value={formatLength(elapsedMs(match))} />
          <Tile label="Rounds" value={String(outcome.roundCount)} />
        </div>
        <p className="mx-4 mt-3 mb-0 rounded-2xl border-[1.5px] border-border px-3.5 py-3 text-[14px] leading-snug text-text-2">
          {`Saved to History. ${seats.length} players.`}
        </p>
      </main>
      {/* FR-12 AC-3: the table again with the same players, layout and rotations (next player first), or its setup. */}
      <ResultsActions
        onPlayAgain={() => navigate(`/decks/${deckId}/table?again=${match.id}`, { replace: true })}
        onChangeSetup={() => navigate(`/decks/${deckId}/table?again=${match.id}&setup=1`, { replace: true })}
        onDone={() => navigate('/', { replace: true })}
      />
    </GameScreen>
  );
}

/**
 * FR-12 AC-3 (2027-01-02): Play again, full width, with Change setup and Done side by side under it.
 * All at least 44 pt, none wrapping (NFR-6).
 */
function ResultsActions({ disabled = false, onPlayAgain, onChangeSetup, onDone }: { disabled?: boolean; onPlayAgain: () => void; onChangeSetup: () => void; onDone: () => void }) {
  return (
    <BottomToolbar>
      <div className="flex min-w-0 flex-1 flex-col gap-2" data-results-actions="">
        <PrimaryToolButton icon={<PlayIcon />} className="w-full !flex-none" disabled={disabled} onClick={onPlayAgain}>
          Play again
        </PrimaryToolButton>
        <div className="flex gap-2">
          <SecondaryButton icon={<SettingsIcon width={18} height={18} />} disabled={disabled} onClick={onChangeSetup}>
            Change setup
          </SecondaryButton>
          <SecondaryButton icon={<CheckIcon width={18} height={18} />} disabled={disabled} onClick={onDone}>
            Done
          </SecondaryButton>
        </div>
      </div>
    </BottomToolbar>
  );
}

function SecondaryButton({ icon, children, disabled, onClick }: { icon: ReactNode; children: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-surface px-3 text-[16px] font-extrabold text-text disabled:opacity-40"
    >
      {icon}
      <NoWrap>{children}</NoWrap>
    </button>
  );
}

export function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl bg-surface p-3">
      <NoWrap className="text-[13px] text-text-2">
        {label}
      </NoWrap>
      <NoWrap className="tabular text-xl font-extrabold">
        {value}
      </NoWrap>
    </div>
  );
}
