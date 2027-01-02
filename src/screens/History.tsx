import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayersIcon } from '../components/Icons';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { EmptyState, ScreenHeader } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { deleteGames } from './deleteGames';
import { db } from '../db/schema';
import { listRecentFinished, type MatchBundle } from '../db/repos/matches';
import { COLOR_HEX } from '../domain/colors';
import { relativeDay } from '../domain/dates';
import { endTime, filterHistory, groupByPeriod, type HistoryFilter } from '../domain/history';
import { resultLine } from '../domain/summary';
import { elapsedMs, formatLength } from '../domain/timer';
import type { GameKey, Player } from '../domain/types';
import { GAMES, gameOf } from '../games/registry';
import { useLandscape } from '../hooks/useLandscape';
import { MatchDetailPanel } from './MatchDetail';

/** FR-13 AC-1: finished games, newest first, filtered by game and player. */
export function History() {
  const navigate = useNavigate();
  const all = useLiveQuery(() => listRecentFinished(db), []);
  const [filter, setFilter] = useState<HistoryFilter>({ gameKey: null, playerId: null });
  const [pickPlayer, setPickPlayer] = useState(false);
  // NFR-3 landscape: the list and the selected game side by side.
  const land = useLandscape();
  const [picked, setPicked] = useState<string | null>(null);
  // 2027-01-02: Select mode, to delete several games at once.
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  if (!all) return <ScreenHeader title="History" />;

  const gamesPlayed = GAMES.filter((g) => all.some((b) => b.match.gameKey === g.key));
  const players = uniquePlayers(all);
  // A filter on a player or game with no games left (all deleted) doesn't apply, so its chip and the list agree.
  const eff = liveFilter(all, filter);
  const shown = filterHistory(all, eff);
  const selectedPlayer = players.find((p) => p.id === eff.playerId);
  const setGame = (gameKey: GameKey | null) => setFilter((f) => ({ ...f, gameKey }));
  const selected = land && !selecting ? (shown.find((b) => b.match.id === picked) ?? shown[0] ?? null) : null;
  // Only games still shown count: a filter change leaves the others unchecked.
  const ids = shown.map((b) => b.match.id).filter((id) => checked.has(id));
  const allChecked = shown.length > 0 && ids.length === shown.length;
  const toggle = (id: string) =>
    setChecked((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setChecked(new Set());
  };

  return (
    <>
      <ScreenHeader
        title="History"
        trailing={
          all.length > 0 && (
            <Button variant="secondary" onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
              {selecting ? 'Cancel' : 'Select'}
            </Button>
          )
        }
      />
      {all.length === 0 ? (
        <EmptyState title="No finished games" body="Every game you finish is saved here, newest first." />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 px-4 pb-1" role="toolbar" aria-label="Filters">
            <Chip active={eff.gameKey === null} onClick={() => setGame(null)}>
              All games
            </Chip>
            <Chip active={!!selectedPlayer} onClick={() => setPickPlayer(true)} trailing={<ChevronDown />}>
              {selectedPlayer ? selectedPlayer.name : 'All players'}
            </Chip>
            {gamesPlayed.map((g) => (
              <Chip key={g.key} active={eff.gameKey === g.key} onClick={() => setGame(eff.gameKey === g.key ? null : g.key)}>
                {g.name}
              </Chip>
            ))}
            {/* FR-22 AC-9: games played with deck rules, whatever the deck. */}
            {all.some((b) => b.match.gameKey === 'deck') && (
              <Chip active={eff.gameKey === 'deck'} onClick={() => setGame(eff.gameKey === 'deck' ? null : 'deck')}>
                Decks
              </Chip>
            )}
          </div>

          {selecting && (
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-bg px-4 py-2" role="toolbar" aria-label="Selected games" data-select-bar="">
              <Button variant="secondary" disabled={!shown.length} onClick={() => setChecked(allChecked ? new Set() : new Set(shown.map((b) => b.match.id)))}>
                {allChecked ? 'Select none' : 'Select all'}
              </Button>
              <span className="flex-1" />
              <Button variant="danger" disabled={!ids.length} onClick={() => setConfirm(true)}>
                {`Delete (${ids.length})`}
              </Button>
            </div>
          )}
          {shown.length === 0 && <EmptyState title="No matching games" body="Try another game or player." />}
          <div className={land ? 'grid grid-cols-[400px_minmax(0,1fr)] gap-6 px-4 pt-2' : ''}>
            <div className={land ? 'flex flex-col' : 'flex flex-col px-4 pt-2'}>
              {groupByPeriod(shown).map((group) => (
                <section key={group.label}>
                  <h2 className="m-0 pt-3 pb-1 text-[14px] font-bold text-text-2">{group.label}</h2>
                  <ul className={`m-0 grid list-none grid-cols-1 gap-x-6 p-0 ${land ? '' : 'md:grid-cols-2'}`}>
                    {group.items.map((b) => (
                      <li key={b.match.id}>
                        <HistoryRow
                          b={b}
                          current={selected?.match.id === b.match.id}
                          checked={selecting ? checked.has(b.match.id) : undefined}
                          onOpen={() => (selecting ? toggle(b.match.id) : land ? setPicked(b.match.id) : navigate(`/history/${b.match.id}`))}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {selected && (
              <div className="sticky top-2 max-h-[calc(100dvh-120px)] self-start overflow-y-auto pt-3 pb-4">
                <MatchDetailPanel matchId={selected.match.id} />
              </div>
            )}
          </div>
        </>
      )}

      {confirm && (
        <ConfirmDialog
          danger
          title={ids.length === 1 ? 'Delete this game?' : `Delete ${ids.length} games?`}
          body={ids.length === 1 ? "It'll be removed from History and Stats." : "They'll be removed from History and Stats."}
          confirmLabel="Delete"
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            setConfirm(false);
            await deleteGames(ids);
            // Clear a filter left with no games, so Undo brings the full list back.
            setFilter(liveFilter(all.filter((b) => !ids.includes(b.match.id)), eff));
            stopSelecting();
          }}
        />
      )}

      {pickPlayer && (
        <Sheet title="Filter by player" closeLabel="Close" onClose={() => setPickPlayer(false)}>
          <div className="flex flex-col gap-1">
            {[{ id: null, name: 'All players', emoji: '', color: null } as const, ...players].map((p) => (
              <button
                key={p.id ?? 'all'}
                type="button"
                aria-pressed={eff.playerId === p.id}
                onClick={() => {
                  setFilter((f) => ({ ...f, playerId: p.id }));
                  setPickPlayer(false);
                }}
                className={`flex h-12 items-center gap-3 rounded-2xl px-2 text-left text-[16px] ${eff.playerId === p.id ? 'bg-surface font-extrabold' : 'font-bold'}`}
              >
                {p.color ? (
                  <span className="rounded-full" style={{ background: COLOR_HEX[p.color] }}>
                    <Avatar emoji={p.emoji} size={36} />
                  </span>
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface">
                    <PlayersIcon width={18} height={18} />
                  </span>
                )}
                <NoWrap truncate className="flex-1">
                  {p.name}
                </NoWrap>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

function HistoryRow({ b, onOpen, current = false, checked }: { b: MatchBundle; onOpen: () => void; current?: boolean; checked?: boolean }) {
  const winners = b.seats.filter((s) => s.mp.isWinner);
  const single = winners.length === 1 ? winners[0]! : null;
  const selecting = checked !== undefined;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={current || undefined}
      {...(selecting ? { role: 'checkbox', 'aria-checked': checked } : {})}
      className={`flex h-[68px] w-full items-center gap-3 border-b border-border text-left text-text ${current ? '-mx-2 w-[calc(100%+16px)] rounded-2xl bg-surface px-2' : ''}`}
    >
      {selecting && <CheckCircle on={checked} />}
      {single ? (
        <span className="rounded-full" style={{ background: COLOR_HEX[single.mp.color] }}>
          <Avatar emoji={single.player.emoji} size={40} />
        </span>
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface" aria-hidden="true">
          <PlayersIcon width={20} height={20} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <NoWrap truncate className="text-base font-extrabold">
          {gameOf(b.match).name}
        </NoWrap>
        <NoWrap truncate className="text-[13px] text-text-2">
          {resultLine(b)}
        </NoWrap>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <NoWrap className="text-[13px] font-bold">{relativeDay(endTime(b))}</NoWrap>
        <NoWrap className="text-[13px] text-text-2">{formatLength(elapsedMs(b.match))}</NoWrap>
      </span>
    </button>
  );
}

function Chip({ active, onClick, children, trailing }: { active: boolean; onClick: () => void; children: string; trailing?: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-11 shrink-0 items-center gap-1.5 rounded-[22px] px-3.5 text-[14px] font-bold ${
        active ? 'bg-btn text-btn-text' : 'border-[1.5px] border-border text-text'
      }`}
    >
      <NoWrap>{children}</NoWrap>
      {trailing}
    </button>
  );
}

function ChevronDown() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** Saved players who appear in history (deleted ones included, guests left out). */
function uniquePlayers(all: MatchBundle[]): Player[] {
  const map = new Map<string, Player>();
  for (const b of all) for (const s of b.seats) if (!s.player.isGuest) map.set(s.player.id, s.player);
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Select mode's check: a ring, filled with a tick when the game is checked. */
function CheckCircle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-check={on ? 'on' : 'off'}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${on ? 'bg-text text-bg' : 'border-[1.5px] border-text-2'}`}
    >
      {on && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
}

/** The filter as it applies: a player or game with no games in `all` is dropped. */
function liveFilter(all: MatchBundle[], f: HistoryFilter): HistoryFilter {
  return {
    playerId: f.playerId !== null && all.some((b) => b.seats.some((x) => x.player.id === f.playerId)) ? f.playerId : null,
    gameKey: f.gameKey !== null && all.some((b) => b.match.gameKey === f.gameKey) ? f.gameKey : null,
  };
}
