import type { ScoreDb } from '../schema';
import { readSettings } from './settings';
import { elapsedMs } from '../../domain/timer';
import type { GameRecord, StatPlayer } from '../../domain/stats';
import { editionOf, rulesOf } from '../../games/flip7/scoring';
import { deckSettings } from '../../games/deck';

/**
 * Everything Stats needs. Players in stats are saved profiles that aren't
 * deleted, guests or hidden from stats (FR-2 AC-2, AC-3); their games still
 * count for the other players.
 */
export async function loadStats(db: ScoreDb): Promise<{ records: GameRecord[]; players: StatPlayer[]; minGames: number }> {
  const [matches, mps, rounds, players, settings] = await Promise.all([
    db.matches.where('status').equals('finished').toArray(),
    db.matchPlayers.toArray(),
    db.rounds.toArray(),
    db.players.toArray(),
    readSettings(db),
  ]);
  const live = matches.filter((m) => m.deletedAt === null);
  const roundsOf = (matchId: string) => rounds.filter((r) => r.matchId === matchId && r.confirmed && r.deletedAt === null).sort((a, b) => a.number - b.number);
  const records: GameRecord[] = live.map((m) => ({
    matchId: m.id,
    // FR-22 AC-9: one entry per deck, named from its games' snapshots.
    gameKey: m.gameKey === 'deck' ? (`deck:${deckSettings(m).deckId}` as const) : m.gameKey === 'flip7' && editionOf(m.settings) === 'vengeance' ? 'flip7Vengeance' : m.gameKey,
    name: m.gameKey === 'deck' ? deckSettings(m).deckName : undefined,
    endedAt: m.endedAt ?? m.updatedAt,
    lengthMs: elapsedMs(m),
    rounds: roundsOf(m.id).length,
    // FR-14 AC-8: Flip 7's round and card stats read each round's entries.
    flip7:
      m.gameKey === 'flip7'
        ? { brutal: rulesOf(m.settings).brutal, rounds: roundsOf(m.id).map((r) => r.entries.map((e) => ({ playerId: e.playerId, score: e.score, raw: e.raw, flags: e.flags }))) }
        : undefined,
    seats: mps
      .filter((mp) => mp.matchId === m.id && mp.deletedAt === null)
      .map((mp) => ({
        playerId: mp.playerId,
        placement: mp.placement,
        isWinner: mp.isWinner,
        finalScore: mp.finalScore,
        marginPastTarget: mp.marginPastTarget,
        target: mp.target,
        details: mp.details,
      })),
  }));
  return {
    records,
    players: players
      .filter((p) => p.deletedAt === null && !p.isGuest && !p.hideFromStats)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ id: p.id, name: p.name })),
    minGames: settings.statsMinGames,
  };
}
