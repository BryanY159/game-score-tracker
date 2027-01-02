import { hasFlip7, type CardsRaw, type Flip7Raw } from '../games/flip7/scoring';
import { relativeDay } from './dates';
import { perGame, winningLead, type GameRecord, type StatEntry, type StatPlayer } from './stats';
import { num, signed } from './targets';

/**
 * FR-14 AC-8 to AC-11: the Flip 7 and Flip 7: Vengeance tabs, as sections of
 * rows (label and explanation on the left, the leader and value on the right).
 * Pure functions over Stats records, so every stat is unit-tested.
 *
 * - Only players who've reached the minimum games for the tab count (AC-3);
 *   hidden players and guests never reach here (FR-2 AC-2).
 * - Card stats use only rounds entered with the card selector; typed rounds
 *   count toward score stats but not card stats.
 */

export interface StatValue {
  playerId: string;
  value: string;
  detail?: string;
}
export interface StatRow {
  /** Stable id, for tests and keys. */
  id: string;
  label: string;
  /** One line saying what the stat means. */
  explain: string;
  /** The leader; null for a stat about everyone. */
  playerId: string | null;
  value: string;
  detail?: string;
  /** Every eligible player's value, best first: the row expands to show them. */
  all?: StatValue[];
}
export interface StatSection {
  title: 'Winning' | 'Rounds' | 'Cards' | 'Brutal' | 'Regret tracker';
  rows: StatRow[];
}

type Flip7Key = 'flip7' | 'flip7Vengeance';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const one = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
const oneSigned = (x: number) => (x >= 0 ? `+${one(x)}` : `−${one(-x)}`);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const when = (r: GameRecord, round?: number) => [round !== undefined ? `Round ${round}` : null, relativeDay(r.endedAt)].filter(Boolean).join(' · ');

/** A played round, with where it happened. */
interface Played {
  game: GameRecord;
  round: number;
  entry: StatEntry;
  raw: Flip7Raw | null;
}
const cardsOf = (p: Played): CardsRaw | null => (p.raw?.mode === 'cards' ? p.raw : null);

function rawOf(e: StatEntry): Flip7Raw | null {
  const r = e.raw as Flip7Raw | undefined;
  return r && (r.mode === 'cards' || r.mode === 'number') ? r : null;
}

/** Every eligible player's rounds in these games, oldest game first, then by round. */
function playedBy(games: GameRecord[], eligible: Set<string>): Map<string, Played[]> {
  const out = new Map<string, Played[]>([...eligible].map((id) => [id, []]));
  for (const game of [...games].sort((a, b) => a.endedAt - b.endedAt))
    (game.flip7?.rounds ?? []).forEach((entries, i) => {
      for (const entry of entries) out.get(entry.playerId)?.push({ game, round: i + 1, entry, raw: rawOf(entry) });
    });
  return out;
}

/** Number cards held: the 13 and Lucky 13 count as two. */
const cardCount = (c: CardsRaw) => c.cards.length + (c.lucky13 ? 1 : 0);
/** The number-card total before modifiers, with the Zero rule (FR-8 AC-15 steps 1–2). */
function numberTotal(c: CardsRaw, vengeance: boolean): number {
  const sum = c.cards.reduce((a, b) => a + b, 0) + (c.lucky13 ? 13 : 0);
  return vengeance && c.cards.includes(0) && !hasFlip7(c) ? 0 : sum;
}
/** Points ÷2 and the minus cards took off a Vengeance round (0 on a bust, except Brutal minus cards). */
function pointsLost(c: CardsRaw, brutal: boolean): number {
  const minus = (c.minus ?? []).reduce((a, b) => a + b, 0);
  if (c.bust) return brutal ? minus : 0;
  const n = numberTotal(c, true);
  return (c.divideBy2 ? n - Math.floor(n / 2) : 0) + minus;
}
/**
 * Modifier luck for one card-entered round: + modifiers and what ×2 added in Classic
 * and Flipmas; in Vengeance, minus what ÷2 and the minus cards took off.
 */
function modifierPoints(c: CardsRaw, vengeance: boolean, brutal: boolean): number {
  if (vengeance) return -pointsLost(c, brutal);
  if (c.bust) return 0;
  return c.mods.reduce((a, b) => a + b, 0) + (c.x2 ? numberTotal(c, false) : 0);
}

/** A per-player stat, best first, as a row whose leader is the first. */
export function perPlayer(
  id: string,
  label: string,
  explain: string,
  values: { playerId: string; n: number; value: string; detail?: string }[],
  dir: 1 | -1 = 1,
): StatRow | null {
  const sorted = [...values].sort((a, b) => dir * (b.n - a.n));
  const top = sorted[0];
  if (!top) return null;
  return { id, label, explain, playerId: top.playerId, value: top.value, detail: top.detail, all: sorted.map(({ playerId, value, detail }) => ({ playerId, value, detail })) };
}

/** Comebacks: a win from last place (lowest total past target) at the end of round ⌈n/2⌉. */
export function isComeback(game: GameRecord, playerId: string): boolean {
  const rounds = game.flip7?.rounds ?? [];
  const me = game.seats.find((s) => s.playerId === playerId);
  if (!me?.isWinner || rounds.length < 2) return false;
  const half = Math.ceil(rounds.length / 2);
  const standing = game.seats.map((s) => ({
    playerId: s.playerId,
    v: rounds.slice(0, half).reduce((a, r) => a + (r.find((e) => e.playerId === s.playerId)?.score ?? 0), 0) - (s.target ?? 0),
  }));
  const low = Math.min(...standing.map((s) => s.v));
  const high = Math.max(...standing.map((s) => s.v));
  return low < high && standing.find((s) => s.playerId === playerId)!.v === low;
}

/** Nemesis: who gave this player −15 most often; ties go to whoever did it most recently. */
export function nemesisOf(games: GameRecord[], playerId: string): { playerId: string; count: number } | null {
  const tally = new Map<string, { count: number; last: number }>();
  let seq = 0;
  for (const g of [...games].sort((a, b) => a.endedAt - b.endedAt))
    for (const entries of g.flip7?.rounds ?? [])
      for (const e of entries) {
        seq++;
        const c = rawOf(e)?.flip7Choice;
        if (c?.type === 'penalty' && c.targetPlayerId === playerId && e.playerId !== playerId) {
          const t = tally.get(e.playerId) ?? { count: 0, last: 0 };
          tally.set(e.playerId, { count: t.count + 1, last: seq });
        }
      }
  const best = [...tally.entries()].sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)[0];
  return best ? { playerId: best[0], count: best[1].count } : null;
}

export function flip7Sections(records: GameRecord[], key: Flip7Key, players: StatPlayer[], minGames: number): StatSection[] {
  const games = records.filter((r) => r.gameKey === key);
  if (!games.length) return [];
  const vengeance = key === 'flip7Vengeance';
  const base = perGame(records, key, players, minGames).filter((s) => s.eligible);
  const eligible = new Set(base.map((s) => s.playerId));
  if (!eligible.size) return [];
  const played = playedBy(games, eligible);
  const ids = [...eligible];
  const gamesOf = (id: string) => games.filter((g) => g.seats.some((s) => s.playerId === id));
  const rows = <T,>(xs: (T | null | undefined | false)[]) => xs.filter((x): x is T => !!x);

  // Winning.
  const leads = games.flatMap((g) => ids.map((id) => ({ g, id, lead: winningLead(g, id) }))).filter((x): x is { g: GameRecord; id: string; lead: number } => x.lead !== null);
  const closest = [...leads].sort((a, b) => a.lead - b.lead || b.g.endedAt - a.g.endedAt)[0];
  const comebacks = ids.map((id) => ({ playerId: id, n: gamesOf(id).filter((g) => isComeback(g, id)).length }));
  const winning: StatRow[] = rows([
    perPlayer('winRate', 'Win %', 'Share of their games won; a shared win counts as part of one.', base.map((s) => ({ playerId: s.playerId, n: s.winRate, value: pct(s.winRate) }))),
    perPlayer(
      'vsTarget',
      'Avg vs target',
      'How far past their target they usually finish, wins and losses.',
      base.filter((s) => s.avgVsTarget !== null).map((s) => ({ playerId: s.playerId, n: s.avgVsTarget!, value: signed(Math.round(s.avgVsTarget!)) })),
    ),
    perPlayer(
      'lead',
      'Avg winning lead',
      'When they win, how far ahead of the runner-up, past target.',
      base.filter((s) => s.avgLead !== null).map((s) => ({ playerId: s.playerId, n: s.avgLead!, value: signed(Math.round(s.avgLead!)) })),
    ),
    comebacks.some((c) => c.n > 0) &&
      perPlayer('comebacks', 'Comebacks', 'Wins after being last at the halfway round.', comebacks.filter((c) => c.n > 0).map((c) => ({ ...c, value: String(c.n) }))),
    closest && {
      id: 'closestWin',
      label: 'Closest win',
      explain: 'The smallest winning lead, past target.',
      playerId: closest.id,
      value: signed(closest.lead),
      detail: when(closest.g),
    },
  ]);

  // Rounds.
  const all = ids.flatMap((id) => played.get(id)!);
  const best = [...all].sort((a, b) => b.entry.score - a.entry.score || b.game.endedAt - a.game.endedAt)[0];
  const bustRate = (ps: Played[]) => (ps.length ? ps.filter((p) => p.entry.flags.includes('bust')).length / ps.length : 0);
  const streak = (ps: Played[]) => {
    let run = 0;
    let top = 0;
    for (const p of ps) {
      run = p.entry.flags.includes('bust') ? 0 : run + 1;
      top = Math.max(top, run);
    }
    return top;
  };
  const withRounds = ids.filter((id) => played.get(id)!.length);
  const cardsPer = withRounds
    .map((id) => {
      const ps = played.get(id)!;
      const n = avg(ps.map(cardsOf).filter((c): c is CardsRaw => !!c && !c.bust).map(cardCount));
      return n === null ? null : { playerId: id, n, value: one(n), detail: `${pct(bustRate(ps))} bust` };
    })
    .filter((x) => x !== null);
  // Fewest rounds to 200, by player count (FR-8 AC-5, A-4).
  const byCount = new Map<number, { playerId: string; v: number; g: GameRecord }>();
  for (const g of games)
    for (const s of g.seats) {
      const v = typeof s.details.roundsTo200 === 'number' ? s.details.roundsTo200 : null;
      if (v === null || !eligible.has(s.playerId)) continue;
      const cur = byCount.get(g.seats.length);
      if (!cur || v < cur.v) byCount.set(g.seats.length, { playerId: s.playerId, v, g });
    }
  const roundsSection: StatRow[] = rows([
    perPlayer(
      'avgRound',
      'Average round',
      'Points scored in a typical round.',
      withRounds.map((id) => {
        const n = avg(played.get(id)!.map((p) => p.entry.score))!;
        return { playerId: id, n, value: one(n) };
      }),
    ),
    best && { id: 'bestRound', label: 'Best round', explain: 'The highest score in a single round.', playerId: best.entry.playerId, value: num(best.entry.score), detail: when(best.game, best.round) },
    perPlayer('cardsPerRound', 'Cards per round', 'Risk vs reward: number cards held when they didn’t bust, beside their bust rate.', cardsPer),
    perPlayer('bustRate', 'Bust rate', 'Share of rounds that ended in a bust. Lower is better.', withRounds.map((id) => ({ playerId: id, n: bustRate(played.get(id)!), value: pct(bustRate(played.get(id)!)) })), -1),
    perPlayer('bustFree', 'Bust-free streak', 'Most rounds in a row without a bust, across games.', withRounds.map((id) => ({ playerId: id, n: streak(played.get(id)!), value: String(streak(played.get(id)!)) }))),
    perPlayer(
      'flip7Rate',
      'Flip 7 rate',
      'Share of rounds with a Flip 7.',
      withRounds.map((id) => {
        const ps = played.get(id)!;
        const n = ps.filter((p) => p.entry.flags.includes('flip7')).length / ps.length;
        return { playerId: id, n, value: pct(n) };
      }),
    ),
    ...[...byCount.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, r]) => ({ id: `to200-${n}`, label: 'Fewest rounds to 200', explain: `The quickest anyone reached 200 with ${n} players.`, playerId: r.playerId, value: String(r.v), detail: `${n} players · ${when(r.g)}` })),
  ]);

  // Cards: card-entered rounds only.
  const cardRounds = (id: string) =>
    played
      .get(id)!
      .map((p) => ({ p, c: cardsOf(p) }))
      .filter((x): x is { p: Played; c: CardsRaw } => !!x.c);
  const withCards = ids.filter((id) => cardRounds(id).length);
  const brutalOf = (p: Played) => !!p.game.flip7?.brutal;
  const luckyNumber = (id: string) => {
    const tally = new Map<number, number>();
    for (const { c } of cardRounds(id)) for (const n of [...c.cards, ...(c.lucky13 ? [13] : [])]) tally.set(n, (tally.get(n) ?? 0) + 1);
    // Ties go to the higher card.
    return [...tally.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? null;
  };
  const lucky = withCards.map((id) => ({ id, l: luckyNumber(id) })).filter((x) => x.l);
  const cards: StatRow[] = rows([
    perPlayer(
      'modifierLuck',
      'Modifier luck',
      vengeance ? 'Points lost to ÷2 and minus cards in a typical round. Closer to 0 is luckier.' : 'Points from modifiers and ×2 in a typical round.',
      withCards.map((id) => {
        const n = avg(cardRounds(id).map(({ p, c }) => modifierPoints(c, vengeance, brutalOf(p))))!;
        return { playerId: id, n, value: oneSigned(n) };
      }),
    ),
    lucky.length > 0 && {
      id: 'luckyNumber',
      label: 'Lucky number',
      explain: 'The number card each player holds most often.',
      playerId: null,
      value: 'By player',
      all: lucky.map(({ id, l }) => ({ playerId: id, value: String(l![0]), detail: `${l![1]}×` })),
    },
  ]);
  if (vengeance) {
    const zero = withCards.map((id) => {
      const rs = cardRounds(id);
      const held = rs.filter(({ c }) => c.cards.includes(0));
      const flip = held.filter(({ c }) => hasFlip7(c)).length;
      return { playerId: id, n: held.length / rs.length, value: pct(held.length / rs.length), detail: `${flip} of ${held.length} with a Flip 7` };
    });
    const doubles = withCards.map((id) => {
      const n = cardRounds(id).filter(({ c }) => c.lucky13 && c.cards.includes(13)).length;
      return { playerId: id, n, value: String(n) };
    });
    const halved = withCards.map((id) => {
      const rs = cardRounds(id);
      const n = rs.filter(({ c }) => c.divideBy2).length;
      return { playerId: id, n, value: String(n), detail: `${pct(n / rs.length)} of rounds` };
    });
    const lost = withCards.map((id) => {
      const total = cardRounds(id).reduce((a, { p, c }) => a + pointsLost(c, brutalOf(p)), 0);
      const perGameLost = total / gamesOf(id).length;
      return { playerId: id, n: total, value: num(-total), detail: `${num(-Math.round(perGameLost))} a game` };
    });
    cards.push(
      ...rows([
        perPlayer('zero', 'Zero rounds', 'How often they held the Zero, and Flip 7s made with it.', zero),
        doubles.some((d) => d.n) && perPlayer('lucky13', 'Lucky 13 doubles', 'Rounds holding both the 13 and Lucky 13.', doubles),
        halved.some((d) => d.n) && perPlayer('halved', 'Halved', 'Rounds hit by ÷2.', halved),
        perPlayer('minusPoints', 'Points lost to minus cards', 'Total taken by minus cards and ÷2, and per game.', lost),
      ]),
    );
  } else if (games.some((g) => g.flip7?.rounds.some((r) => r.some((e) => (rawOf(e) as CardsRaw | null)?.giftCard)))) {
    const gifts = withCards.map((id) => {
      const n = cardRounds(id).filter(({ c }) => c.giftCard).length;
      return { playerId: id, n, value: String(n), detail: `${one(n / gamesOf(id).length)} a game` };
    });
    cards.push(...rows([perPlayer('giftCards', 'Gift Cards', 'Gift Cards collected in 12 Days of Flipmas games.', gifts)]));
  }

  const sections: StatSection[] = [
    { title: 'Winning', rows: winning },
    { title: 'Rounds', rows: roundsSection },
    { title: 'Cards', rows: cards },
  ];

  // Brutal: only when Brutal games exist (AC-11).
  const brutalGames = games.filter((g) => g.flip7?.brutal);
  if (vengeance && brutalGames.length) {
    const inBrutal = (id: string) => played.get(id)!.filter(brutalOf);
    const given = (id: string) => inBrutal(id).filter((p) => p.raw?.flip7Choice?.type === 'penalty').length;
    const received = (id: string) =>
      brutalGames.reduce(
        (a, g) => a + (g.flip7?.rounds ?? []).reduce((b, r) => b + r.filter((e) => rawOf(e)?.flip7Choice?.type === 'penalty' && (rawOf(e)!.flip7Choice as { targetPlayerId: string }).targetPlayerId === id).length, 0),
        0,
      );
    const brutalIds = ids.filter((id) => inBrutal(id).length);
    const nemeses = brutalIds.map((id) => ({ id, n: nemesisOf(brutalGames, id) })).filter((x) => x.n);
    // The lowest running total anyone reached.
    let lowest: { playerId: string; v: number; g: GameRecord; round: number } | null = null;
    for (const g of brutalGames)
      for (const s of g.seats) {
        if (!eligible.has(s.playerId)) continue;
        let total = 0;
        (g.flip7?.rounds ?? []).forEach((r, i) => {
          total += r.find((e) => e.playerId === s.playerId)?.score ?? 0;
          if (!lowest || total < lowest.v || (total === lowest.v && g.endedAt > lowest.g.endedAt)) lowest = { playerId: s.playerId, v: total, g, round: i + 1 };
        });
      }
    const low = lowest as { playerId: string; v: number; g: GameRecord; round: number } | null;
    sections.push({
      title: 'Brutal',
      rows: rows([
        perPlayer(
          'penalties',
          'Penalties given',
          'Flip 7s used to give someone −15, beside how many they received.',
          brutalIds.map((id) => ({ playerId: id, n: given(id), value: String(given(id)), detail: `${received(id)} received` })),
        ),
        nemeses.length > 0 && {
          id: 'nemesis',
          label: 'Nemesis',
          explain: 'Who gave each player −15 most often.',
          playerId: null,
          value: 'By player',
          all: nemeses.map(({ id, n }) => ({ playerId: id, value: players.find((p) => p.id === n!.playerId)?.name ?? '?', detail: `${n!.count}× from` })),
        },
        perPlayer(
          'negativeRounds',
          'Negative rounds',
          'Rounds that ended below 0.',
          brutalIds.map((id) => {
            const n = inBrutal(id).filter((p) => p.entry.score < 0).length;
            return { playerId: id, n, value: String(n) };
          }),
        ),
        low && low.v < 0 && { id: 'lowestTotal', label: 'Lowest total', explain: 'The lowest running total anyone reached.', playerId: low.playerId, value: num(low.v), detail: when(low.g, low.round) },
      ]),
    });
  }
  return sections.filter((s) => s.rows.length);
}
