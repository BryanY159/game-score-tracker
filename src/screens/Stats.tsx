import { lazy, Suspense, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { EmptyState, ScreenHeader } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { db } from '../db/schema';
import { loadStats } from '../db/repos/stats';
import { COLOR_HEX } from '../domain/colors';
import { busiestPair, gameSpecific, headToHead, isDeckStat, overall, perGame, TARGET_STAT_GAMES, winTrend, type GameRecord } from '../domain/stats';
import { regretSection } from '../domain/regretStats';
import { flip7Sections, type StatRow, type StatSection } from '../domain/flip7Stats';
import { signed } from '../domain/targets';
import type { Player } from '../domain/types';
import { STAT_GAMES, statGames, type StatKey } from '../domain/stats';
import { useLandscape } from '../hooks/useLandscape';

const WinTrend = lazy(() => import('../components/charts/WinTrend'));
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** FR-14: per-game and overall stats, head to head, game records and the win % trend. */
export function Stats() {
  const data = useLiveQuery(async () => ({ ...(await loadStats(db)), profiles: await db.players.toArray() }), []);
  const [tab, setTab] = useState<StatKey | null>(null);
  // NFR-3 landscape: the list of games beside the selected game's stats.
  const land = useLandscape();
  if (!data) return <ScreenHeader title="Stats" />;
  const { records, players, minGames, profiles } = data;
  const profile = (id: string) => profiles.find((p) => p.id === id)!;
  const played = statGames(records);
  const details = (
    <>
          <div className="grid grid-cols-1 gap-5 px-4 md:grid-cols-2">
            <Leaderboard records={records} players={players} minGames={minGames} tab={tab} profile={profile} />
            <div className="flex flex-col gap-5">
              <HeadToHead records={records} players={players} tab={tab} profile={profile} />
              {(tab === 'flip7' || tab === 'flip7Vengeance') && <Sections sections={flip7Sections(records, tab, players, minGames)} profile={profile} />}
              {isDeckStat(tab) && <Sections sections={regretSection(records, tab, players)} profile={profile} />}
              {tab && tab !== 'flip7' && tab !== 'flip7Vengeance' && <GameRecords records={records} tab={tab} eligible={new Set(perGame(records, tab, players, minGames).filter((s) => s.eligible).map((s) => s.playerId))} profile={profile} />}
            </div>
          </div>
          <section className="flex flex-col gap-2 px-4">
            <h2 className="m-0 text-[17px] font-extrabold">Win % over time</h2>
            <Suspense fallback={<div className="h-56 rounded-2xl bg-surface" />}>
              <WinTrend
                data={winTrend(records, tab, players)}
                lines={players
                  .filter((p) => records.some((r) => (!tab || r.gameKey === tab) && r.seats.some((s) => s.playerId === p.id)))
                  .map((p) => ({ id: p.id, name: p.name, color: profile(p.id).color }))}
              />
            </Suspense>
          </section>
    </>
  );

  return (
    <>
      <ScreenHeader title="Stats" />
      {records.length === 0 || players.length === 0 ? (
        <EmptyState title="No stats yet" body="Win rates and records appear once players have played a few games." />
      ) : (
        <div className="flex flex-col gap-5 pb-4">
          {land ? (
            <div className="grid grid-cols-[260px_minmax(0,1fr)] gap-6 px-4">
              <div className="sticky top-2 flex flex-col gap-1 self-start" role="tablist" aria-label="Games" aria-orientation="vertical">
                <ListTab on={tab === null} onClick={() => setTab(null)} label="All games" count={records.length} />
                {played.map((g) => (
                  <ListTab key={g.key} on={tab === g.key} onClick={() => setTab(g.key)} label={g.name} count={records.filter((r) => r.gameKey === g.key).length} />
                ))}
              </div>
              <div className="flex min-w-0 flex-col gap-5 [&>*]:px-0">{details}</div>
            </div>
          ) : (
            <>
          <div className="flex flex-wrap gap-2 px-4" role="tablist" aria-label="Games">
              <Chip on={tab === null} onClick={() => setTab(null)}>
                All games
              </Chip>
              {played.map((g) => (
                <Chip key={g.key} on={tab === g.key} onClick={() => setTab(g.key)}>
                  {g.name}
                </Chip>
              ))}
            </div>
              {details}
            </>
          )}
        </div>
      )}
    </>
  );
}

function Leaderboard({
  records,
  players,
  minGames,
  tab,
  profile,
}: {
  records: GameRecord[];
  players: { id: string; name: string }[];
  minGames: number;
  tab: StatKey | null;
  profile: (id: string) => Player;
}) {
  const rows = tab
    ? perGame(records, tab, players, minGames).map((s) => ({
        id: s.playerId,
        eligible: s.eligible,
        rate: s.winRate,
        games: s.games,
        sub: s.avgPlacement !== null ? `avg place ${s.avgPlacement.toFixed(1)}` : '',
        // FR-14 AC-6a: the margin stats, on a line of their own.
        margins: [s.avgVsTarget !== null ? `Avg vs target ${signed(Math.round(s.avgVsTarget))}` : null, s.avgLead !== null ? `Avg winning lead ${signed(Math.round(s.avgLead))}` : null]
          .filter(Boolean)
          .join(' · '),
      }))
    : overall(records, players, minGames, [...STAT_GAMES.map((g) => g.key), ...statGames(records).map((g) => g.key).filter((k) => k.startsWith('deck:'))]).map((s) => ({
        id: s.playerId,
        eligible: s.eligible,
        rate: s.winRate,
        games: s.games,
        sub: s.eligible ? `across ${s.gamesCounted} ${s.gamesCounted === 1 ? 'game' : 'games'}` : '',
        margins: '',
      }));
  const shownMargins = rows.some((r) => r.eligible && r.margins);
  const shown = rows.filter((r) => r.games > 0);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[17px] font-extrabold">Win rate</h2>
        <NoWrap className="text-[13px] text-text-2">min {minGames} games</NoWrap>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Win rate">
        {shown.map((r) => {
          const p = profile(r.id);
          return (
            <li key={r.id} className="flex items-center gap-3">
              <span className="rounded-full" style={{ background: COLOR_HEX[p.color] }}>
                <Avatar emoji={p.emoji} size={40} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <NoWrap truncate className="text-base font-bold">
                    {p.name}
                  </NoWrap>
                  {r.eligible ? (
                    <NoWrap className="tabular text-base font-extrabold">{pct(r.rate)}</NoWrap>
                  ) : (
                    <NoWrap className="text-[13px] text-text-2">
                      {r.games} of {minGames} games played
                    </NoWrap>
                  )}
                </div>
                {r.eligible && (
                  <>
                    <div className="h-2 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(2, r.rate * 100)}%`, background: COLOR_HEX[p.color] }} />
                    </div>
                    <NoWrap truncate className="text-[13px] text-text-2">
                      {[`${r.games} ${r.games === 1 ? 'game' : 'games'}`, r.sub].filter(Boolean).join(' · ')}
                    </NoWrap>
                    {r.margins && (
                      <NoWrap truncate className="tabular text-[13px] text-text-2">
                        {r.margins}
                      </NoWrap>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {shownMargins && tab && (
        <div className="flex flex-col gap-0.5 text-[13px] leading-snug text-text-2" aria-label="What the margins mean">
          {TARGET_STAT_GAMES.includes(tab) && (
            <p className="m-0">
              <b className="text-text">Avg vs target:</b> how far past their target they usually finish, wins and losses.
            </p>
          )}
          <p className="m-0">
            <b className="text-text">Avg winning lead:</b> when they win, how far ahead of the runner-up{TARGET_STAT_GAMES.includes(tab) ? ', past target' : ''}.
          </p>
        </div>
      )}
    </section>
  );
}

function HeadToHead({ records, players, tab, profile }: { records: GameRecord[]; players: { id: string; name: string }[]; tab: StatKey | null; profile: (id: string) => Player }) {
  const [picked, setPicked] = useState<[string, string] | null>(null);
  const [choosing, setChoosing] = useState<0 | 1 | null>(null);
  if (players.length < 2) return null;
  const [a, b] = picked ?? busiestPair(records, players, tab)!;
  const h = headToHead(records, a, b, tab);
  const pa = profile(a);
  const pb = profile(b);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 text-[17px] font-extrabold">Head to head</h2>
      <div className="flex flex-col gap-3 rounded-[20px] border-[1.5px] border-border p-3.5">
        <div className="flex items-center gap-2">
          <PickButton player={pa} onClick={() => setChoosing(0)} />
          <NoWrap className="text-[13px] text-text-2">vs</NoWrap>
          <PickButton player={pb} onClick={() => setChoosing(1)} />
        </div>
        {h.games === 0 ? (
          <p className="m-0 text-[14px] text-text-2">No games together yet.</p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <NoWrap className="tabular text-3xl font-extrabold" aria-label={`${pa.name} wins`}>
                {h.aWins}
              </NoWrap>
              <NoWrap className="text-[13px] text-text-2">
                {h.games} {h.games === 1 ? 'game' : 'games'}
                {h.ties ? ` · ${h.ties} tied` : ''}
              </NoWrap>
              <NoWrap className="tabular text-3xl font-extrabold" aria-label={`${pb.name} wins`}>
                {h.bWins}
              </NoWrap>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
              <div style={{ width: `${(h.aWins / h.games) * 100}%`, background: COLOR_HEX[pa.color] }} />
              <div className="flex-1" />
              <div style={{ width: `${(h.bWins / h.games) * 100}%`, background: COLOR_HEX[pb.color] }} />
            </div>
            {(h.aAvgMargin !== null || h.bAvgMargin !== null) && (
              <div className="flex flex-col gap-0.5">
                <p className="m-0 text-[14px] font-bold">
                  When ahead:{' '}
                  {[h.aAvgMargin !== null ? `${pa.name} by ${Math.round(h.aAvgMargin)}` : null, h.bAvgMargin !== null ? `${pb.name} by ${Math.round(h.bAvgMargin)}` : null].filter(Boolean).join(', ')}
                </p>
                <p className="m-0 text-[13px] text-text-2">Average points ahead in the games each one won.</p>
              </div>
            )}
          </>
        )}
      </div>
      {choosing !== null && (
        <Sheet title="Choose a player" closeLabel="Close" onClose={() => setChoosing(null)}>
          <div className="flex flex-col gap-1">
            {players
              .filter((p) => p.id !== (choosing === 0 ? b : a))
              .map((p) => {
                const pr = profile(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPicked(choosing === 0 ? [p.id, b] : [a, p.id]);
                      setChoosing(null);
                    }}
                    className="flex h-12 items-center gap-3 rounded-2xl px-2 text-left text-[16px] font-bold"
                  >
                    <span className="rounded-full" style={{ background: COLOR_HEX[pr.color] }}>
                      <Avatar emoji={pr.emoji} size={36} />
                    </span>
                    <NoWrap truncate>{p.name}</NoWrap>
                  </button>
                );
              })}
          </div>
        </Sheet>
      )}
    </section>
  );
}

function PickButton({ player, onClick }: { player: Player; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Change ${player.name}`}
      className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[22px] pr-3 pl-1 text-white"
      style={{ background: COLOR_HEX[player.color] }}
    >
      <Avatar emoji={player.emoji} size={34} />
      <NoWrap truncate className="text-[15px] font-bold">
        {player.name}
      </NoWrap>
    </button>
  );
}

function GameRecords({ records, tab, eligible, profile }: { records: GameRecord[]; tab: StatKey; eligible: Set<string>; profile: (id: string) => Player }) {
  const recs = gameSpecific(records, tab, eligible);
  if (!recs.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <NoWrap as="h2" truncate className="m-0 text-[17px] font-extrabold">{`${statGames(records).find((g) => g.key === tab)?.name ?? ''} records`}</NoWrap>
      <ul className="m-0 flex list-none flex-col p-0" aria-label="Records">
        {recs.map((r) => (
          <li key={r.label} className="flex min-h-12 items-center gap-3 border-b border-border py-1 last:border-b-0">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[14px] leading-snug text-text-2">{r.label}</span>
              {r.playerId && (
                <NoWrap truncate className="text-base font-bold">
                  {profile(r.playerId).emoji} {profile(r.playerId).name}
                </NoWrap>
              )}
            </div>
            <NoWrap className="tabular text-xl font-extrabold">{r.value}</NoWrap>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A row in the landscape list of games (NFR-3). */
function ListTab({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`flex h-12 items-center gap-2 rounded-2xl px-3.5 text-left text-[16px] font-bold ${on ? 'bg-btn text-btn-text' : 'text-text'}`}
    >
      <NoWrap truncate className="flex-1">
        {label}
      </NoWrap>
      <NoWrap className={`tabular text-[14px] ${on ? '' : 'text-text-2'}`}>{count}</NoWrap>
    </button>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`flex h-11 shrink-0 items-center rounded-[22px] px-3.5 text-[14px] font-bold ${on ? 'bg-btn text-btn-text' : 'border-[1.5px] border-border text-text'}`}
    >
      <NoWrap>{children}</NoWrap>
    </button>
  );
}


/**
 * FR-14 AC-12: the Flip 7 tabs' stats in sections (Winning, Rounds, Cards, Brutal).
 * Each section collapses; a per-player row expands to show every eligible player.
 */
function Sections({ sections, profile }: { sections: StatSection[]; profile: (id: string) => Player }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  if (!sections.length) return null;
  return (
    <div className="flex flex-col gap-4">
      {sections.map((sec) => {
        const open = !closed.has(sec.title);
        return (
          <section key={sec.title} className="flex flex-col" aria-label={sec.title}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setClosed((c) => (c.has(sec.title) ? new Set([...c].filter((t) => t !== sec.title)) : new Set([...c, sec.title])))}
              className="flex h-11 items-center justify-between text-left"
            >
              <h2 className="m-0 text-[17px] font-extrabold">{sec.title}</h2>
              <Chevron open={open} />
            </button>
            {open && (
              <ul className="m-0 flex list-none flex-col p-0" aria-label={`${sec.title} stats`}>
                {sec.rows.map((r) => (
                  <StatRowItem key={r.id} row={r} profile={profile} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function StatRowItem({ row, profile }: { row: StatRow; profile: (id: string) => Player }) {
  const [open, setOpen] = useState(false);
  const leader = row.playerId ? profile(row.playerId) : null;
  const value = <NoWrap className="tabular text-xl font-extrabold">{row.value}</NoWrap>;
  return (
    <li className="flex min-h-14 flex-col gap-0.5 border-b border-border py-1.5 last:border-b-0" data-stat={row.id}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <NoWrap className="text-[15px] font-bold">{row.label}</NoWrap>
        {row.all ? (
          // A per-player stat: the value opens every eligible player's (44 pt).
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${row.label}: ${row.value}. ${open ? 'Hide' : 'Show'} each player`}
            onClick={() => setOpen(!open)}
            className="-mr-2 flex h-11 min-w-11 shrink-0 items-center justify-end gap-1.5 rounded-xl px-2"
          >
            {value}
            <Chevron open={open} />
          </button>
        ) : (
          value
        )}
      </div>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 flex-1 text-[13px] leading-snug text-text-2">{row.explain}</span>
        {(leader || row.detail) && (
          <span className="flex max-w-[48%] shrink-0 flex-col items-end">
            {leader && (
              <NoWrap truncate className="max-w-full text-[14px] font-bold">
                {leader.emoji} {leader.name}
              </NoWrap>
            )}
            {row.detail && (
              <NoWrap truncate className="tabular max-w-full text-[12px] text-text-2">
                {row.detail}
              </NoWrap>
            )}
          </span>
        )}
      </div>
      {open && row.all && (
        <ul className="m-0 mt-1 mb-1 flex list-none flex-col rounded-2xl bg-surface p-0 px-3 py-1" aria-label={`${row.label} by player`}>
          {row.all.map((v) => {
            const p = profile(v.playerId);
            return (
              <li key={v.playerId} className="flex h-10 items-center gap-2 text-[14px]">
                <NoWrap truncate className="min-w-0 flex-1 font-bold">
                  {p.emoji} {p.name}
                </NoWrap>
                {v.detail && <NoWrap className="tabular text-[13px] text-text-2">{v.detail}</NoWrap>}
                <NoWrap className="tabular min-w-14 text-right font-extrabold">{v.value}</NoWrap>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className={`shrink-0 text-text-2 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
      <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
