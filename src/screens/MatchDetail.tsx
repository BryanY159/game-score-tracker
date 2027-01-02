import { rawOf, rulesOf } from '../games/flip7/scoring';
import { sumLine } from '../games/flip7/EntryPanel';
import { num } from '../domain/targets';
import { FlipmasTag } from '../games/flip7/FlipmasTag';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { deleteGames } from './deleteGames';
import { useNavigate, useParams } from 'react-router-dom';
import { BottomToolbar } from '../components/BottomToolbar';
import { Button } from '../components/Button';
import { GameHeader, GameScreen, PrimaryToolButton } from '../components/GameChrome';
import { PencilIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { db } from '../db/schema';
import { getMatchBundle, type MatchBundle } from '../db/repos/matches';
import { COLOR_HEX } from '../domain/colors';
import { endTime } from '../domain/history';
import { ordinal } from '../domain/placement';
import { elapsedMs, formatLength } from '../domain/timer';
import { rankedSeats, seatDetail, seatValue } from '../games/display';
import { gameOf } from '../games/registry';
import { Tile } from './Results';
import { manualLine, type DeckRoundRaw } from '../games/deck';
import { bustText } from '../domain/decks/rules/labels';
import type { BustReason } from '../domain/decks/rules/engine';

/** FR-13 AC-2: one finished game: players, scores, breakdown, length. */
export function MatchDetail() {
  const { matchId = '' } = useParams();
  const navigate = useNavigate();
  const bundle = useLiveQuery(() => getMatchBundle(db, matchId), [matchId]);
  if (bundle === undefined) return null;
  if (bundle === null || bundle.match.status !== 'finished') {
    return (
      <GameScreen>
        <GameHeader title="Game not found" backTo="/history" />
        <div className="flex justify-center p-8">
          <Button onClick={() => navigate('/history', { replace: true })}>Back to history</Button>
        </div>
      </GameScreen>
    );
  }
  const { match } = bundle;
  const game = gameOf(match);
  const date = new Date(endTime(bundle)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <GameScreen>
      <GameHeader title={game.name} sub={date} backTo="/history" trailing={<FlipmasTag match={match} />} />
      <main className="flex flex-1 flex-col gap-4 px-4 pb-6">
        <DetailContent bundle={bundle} onDeleted={() => navigate('/history', { replace: true })} />
      </main>
      {/* FR-22 AC-9: a deck game's rounds come from play, so it can't be edited. */}
      {match.gameKey !== 'deck' && (
        <BottomToolbar>
          <PrimaryToolButton icon={<PencilIcon />} onClick={() => navigate(`/history/${match.id}/edit`)}>
            Edit scores
          </PrimaryToolButton>
        </BottomToolbar>
      )}
    </GameScreen>
  );
}

/** The players and tiles of a finished game: the page above, and History's side pane in landscape. */
function DetailContent({ bundle, onDeleted }: { bundle: MatchBundle; onDeleted: () => void }) {
  const { match } = bundle;
  const game = gameOf(match);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Players">
          {rankedSeats(bundle).map((s) => (
            <li
              key={s.mp.id}
              className="flex h-14 items-center gap-2.5 rounded-[28px] pr-4 pl-2 text-white"
              style={{
                background: COLOR_HEX[s.mp.color],
                boxShadow: s.mp.color === 'black' ? 'inset 0 0 0 1.5px var(--black-outline)' : undefined,
              }}
            >
              <Avatar emoji={s.player.emoji} />
              <div className="flex min-w-0 flex-1 flex-col leading-[1.15]">
                <NoWrap truncate className="text-[17px] font-bold">
                  {s.player.name}
                </NoWrap>
                <NoWrap truncate className="text-[13px]">
                  {[
                    s.mp.placement !== null ? ordinal(s.mp.placement) : null,
                    s.mp.isWinner ? 'Winner' : null,
                    s.player.deletedAt !== null ? 'deleted profile' : null,
                    s.player.isGuest ? 'guest' : null,
                    seatDetail(bundle, s),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </NoWrap>
              </div>
              <NoWrap className="tabular text-[17px] font-extrabold">{seatValue(bundle, s)}</NoWrap>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-2 gap-2">
          <Tile label="Length" value={formatLength(elapsedMs(match))} />
          {game.template === 'rounds' ? (
            <Tile label="Rounds" value={String(bundle.rounds.filter((r) => r.confirmed).length)} />
          ) : (
            <Tile label="Players" value={String(bundle.seats.length)} />
          )}
        </div>
      <VengeanceRounds bundle={bundle} />
      <DeckRounds bundle={bundle} />
      {/* 2027-01-02: every game can be deleted, table and deck games included. */}
      <Button variant="danger" className="mt-2 w-full" onClick={() => setConfirm(true)}>
        Delete game
      </Button>
      {confirm && (
        <ConfirmDialog
          danger
          title="Delete this game?"
          body="It'll be removed from History and Stats."
          confirmLabel="Delete"
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            setConfirm(false);
            await deleteGames([match.id]);
            onDeleted();
          }}
        />
      )}
    </>
  );
}

/** NFR-3 landscape: the detail beside the History list. */
export function MatchDetailPanel({ matchId }: { matchId: string }) {
  const navigate = useNavigate();
  const bundle = useLiveQuery(() => getMatchBundle(db, matchId), [matchId]);
  if (!bundle || bundle.match.status !== 'finished') return null;
  const { match } = bundle;
  const game = gameOf(match);
  const date = new Date(endTime(bundle)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <section className="flex flex-col gap-4" aria-label="Game detail">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <NoWrap as="h2" truncate className="m-0 text-[22px] leading-tight font-extrabold">
            {game.name}
          </NoWrap>
          <NoWrap truncate className="text-[14px] text-text-2">
            {date}
          </NoWrap>
        </div>
        <FlipmasTag match={match} />
        {match.gameKey !== 'deck' && (
          <Button icon={<PencilIcon />} onClick={() => navigate(`/history/${match.id}/edit`)}>
            Edit scores
          </Button>
        )}
      </div>
      <DetailContent bundle={bundle} onDeleted={() => {}} />
    </section>
  );
}

/**
 * FR-13 AC-2, FR-8 AC-15: for With a Vengeance games, each round's breakdown per player:
 * the number cards, ÷2, minus cards, the Zero and what a Flip 7 did.
 */
function VengeanceRounds({ bundle }: { bundle: MatchBundle }) {
  const rules = rulesOf(bundle.match.settings);
  if (bundle.match.gameKey !== 'flip7' || rules.edition !== 'vengeance') return null;
  const name = (id: string) => bundle.seats.find((s) => s.player.id === id)?.player.name ?? '?';
  const rounds = bundle.rounds.filter((r) => r.confirmed).sort((a, b) => a.number - b.number);
  return (
    <section className="flex flex-col gap-2" aria-label="Rounds">
      <h2 className="m-0 text-[17px] font-extrabold">Rounds</h2>
      {rounds.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 rounded-2xl bg-surface px-3.5 py-2.5">
          <NoWrap className="text-[14px] font-extrabold">Round {r.number}</NoWrap>
          {bundle.seats.map((s) => {
            const e = r.entries.find((x) => x.playerId === s.player.id);
            const raw = rawOf(e, 'cards');
            const choice = raw.flip7Choice?.type === 'penalty' ? ` · gave −15 to ${name(raw.flip7Choice.targetPlayerId)}` : '';
            return (
              <p key={s.mp.id} className="m-0 flex items-baseline justify-between gap-2 text-[14px] leading-snug">
                <span className="min-w-0">
                  <b>{s.player.name}</b> <span className="text-text-2">{sumLine(raw, rules)}{choice}</span>
                </span>
                <span className="tabular shrink-0 font-extrabold">{num(e?.score ?? 0)}</span>
              </p>
            );
          })}
        </div>
      ))}
    </section>
  );
}

/** FR-22 AC-9: a deck game's rounds, with each bust and manual action ("Manual: Gave 7 to Bo"). */
function DeckRounds({ bundle }: { bundle: MatchBundle }) {
  if (bundle.match.gameKey !== 'deck') return null;
  const name = (id: string) => bundle.seats.find((s) => s.player.id === id)?.player.name ?? '?';
  const rounds = bundle.rounds.filter((r) => r.confirmed).sort((a, b) => a.number - b.number);
  return (
    <section className="flex flex-col gap-2" aria-label="Rounds">
      <h2 className="m-0 text-[17px] font-extrabold">Rounds</h2>
      {rounds.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 rounded-2xl bg-surface px-3.5 py-2.5" data-round={r.number}>
          <NoWrap className="text-[14px] font-extrabold">Round {r.number}</NoWrap>
          {bundle.seats.map((s) => {
            const e = r.entries.find((x) => x.playerId === s.player.id);
            const raw = (e?.raw ?? {}) as Partial<DeckRoundRaw>;
            const bust = raw.bust ? bustText(raw.bust as BustReason) : null;
            return (
              <div key={s.mp.id} className="flex flex-col">
                <p className="m-0 flex items-baseline justify-between gap-2 text-[14px] leading-snug">
                  <span className="min-w-0">
                    <b>{s.player.name}</b> {bust && <span className="text-text-2">{bust}</span>}
                  </span>
                  <span className="tabular shrink-0 font-extrabold">{num(e?.score ?? 0)}</span>
                </p>
                {(raw.manual ?? []).map((m, i) => (
                  <p key={i} className="m-0 text-[13px] leading-snug text-text-2">
                    {`Manual: ${manualLine(m, name)}`}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
