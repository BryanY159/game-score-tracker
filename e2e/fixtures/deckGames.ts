import type { Round } from '../../src/domain/types';
import { NOW, match } from './matches';
import { ALEX, JORDAN, SAM } from './players';
import { rulesOn } from './rulesTable';
import type { DeckRoundRaw } from '../../src/games/deck';

/** Finished deck-rules games (FR-22 AC-9), synthetic: a generic deck, three made-up players. */
const seats = [
  { player: ALEX, color: 'red' as const },
  { player: SAM, color: 'blue' as const },
  { player: JORDAN, color: 'green' as const },
];
const raw = (x: Partial<DeckRoundRaw> = {}): Record<string, unknown> => ({ numbers: 0, plus: 0, times: 1, bonus: 0, bust: null, status: 'stayed', manual: [], ...x });

function deckGame(n: number, endedAt: number, scores: number[][], extra: { manual?: boolean } = {}) {
  const g = match('deck', seats, {
    status: 'finished',
    startedAt: endedAt - 23 * 60_000,
    endedAt,
    settings: { deckId: '00000000-0000-4000-9000-000000000020', deckName: 'Night deck', rules: rulesOn({ end: { kind: 'target', n: 40 }, allowManual: !!extra.manual }) },
  });
  const totals = seats.map((_, j) => scores.reduce((a, r) => a + r[j]!, 0));
  const order = [...totals.keys()].sort((a, b) => totals[b]! - totals[a]!);
  g.matchPlayers.forEach((mp, j) => {
    mp.finalScore = totals[j]!;
    mp.placement = order.indexOf(j) + 1;
    mp.isWinner = order[0] === j;
    mp.details = { busts: scores.filter((r) => r[j] === 0).length };
  });
  const rounds: Round[] = scores.map((r, i) => ({
    id: `e0000000-0000-4000-8000-${String(n).padStart(6, '0')}${String(i + 1).padStart(6, '0')}`,
    createdAt: endedAt - (scores.length - i) * 60_000,
    updatedAt: endedAt - (scores.length - i) * 60_000,
    deletedAt: null,
    matchId: g.matches[0]!.id,
    number: i + 1,
    dealerPlayerId: null,
    confirmed: true,
    entries: seats.map((s, j) => ({
      playerId: s.player.id,
      score: r[j]!,
      raw:
        r[j] === 0
          ? raw({ status: 'bust', bust: { kind: 'duplicate', label: '7' } })
          : raw({ numbers: r[j]!, manual: extra.manual && i === 0 && j === 0 ? [{ kind: 'give', to: SAM.id, label: '7' }] : [] }),
      flags: r[j] === 0 ? ['bust'] : [],
    })),
  }));
  return { ...g, rounds };
}

const DAY = 24 * 60 * 60_000;
const A = deckGame(
  1,
  NOW - 2 * 60 * 60_000,
  [
    [14, 0, 9],
    [12, 18, 0],
    [16, 11, 13],
  ],
  { manual: true },
);
const B = deckGame(2, NOW - 2 * DAY, [
  [10, 21, 8],
  [0, 22, 15],
]);
export const DECK_GAMES = {
  matches: [...A.matches, ...B.matches],
  matchPlayers: [...A.matchPlayers, ...B.matchPlayers],
  rounds: [...A.rounds, ...B.rounds],
  players: [ALEX, SAM, JORDAN],
};
export const DECK_GAME_ID = A.matches[0]!.id;
