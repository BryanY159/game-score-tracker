import type { ScoreDb } from '../schema';
import { newRecord } from '../record';
import type { Round, RoundEntry } from '../../domain/types';
import type { TablePlayer } from '../../domain/decks/tableSession';
import type { RoundResult } from '../../domain/decks/rules/engine';
import type { DeckRules } from '../../domain/decks/rules/model';
import type { DeckRoundRaw, DeckSettings } from '../../games/deck';
import { deckOutcome } from '../../games/deck';
import type { TableSnapshot } from '../../games/playAgain';
import { createMatch, finalizeMatch, getMatchBundle } from './matches';

export interface DeckGameInput {
  deckId: string;
  deckName: string;
  rules: DeckRules;
  players: TablePlayer[];
  /** The scored rounds; a round still in play isn't saved. */
  rounds: RoundResult[];
  startedAt: number;
  endedAt: number;
  endedEarly: boolean;
  /** The table's layout, rotations and first seat, for Play again (2027-01-02). */
  table?: TableSnapshot;
}

/**
 * FR-22 AC-9: save a rules game, finished, with its rounds and the deck's name and rules as a
 * snapshot. Guests become guest profiles, as in other games. Returns the match id.
 */
export async function saveDeckGame(db: ScoreDb, g: DeckGameInput): Promise<string> {
  const settings: DeckSettings = { deckId: g.deckId, deckName: g.deckName, rules: g.rules, ...(g.table ? { table: g.table } : {}) };
  const guest = (id: string) => id.startsWith('guest-');
  return db.transaction('rw', [db.matches, db.matchPlayers, db.players, db.rounds, db.turnLogs], async () => {
    const match = await createMatch(
      db,
      'deck',
      g.players.map((p) => ({ playerId: guest(p.id) ? null : p.id, guestName: p.name, emoji: p.emoji, color: p.color })),
      { ...settings },
      g.startedAt,
    );
    // Table ids to saved ids: a guest gets a new profile id, in seat order.
    const mps = (await db.matchPlayers.where('matchId').equals(match.id).toArray()).sort((a, b) => a.seatOrder - b.seatOrder);
    const idOf = Object.fromEntries(g.players.map((p, i) => [p.id, mps[i]!.playerId]));
    for (const r of g.rounds) {
      const entries: RoundEntry[] = g.players.map((p) => {
        const x = r.players[p.id]!;
        const raw: DeckRoundRaw = {
          numbers: x.numbers,
          plus: x.plus,
          times: x.times,
          bonus: x.bonus,
          bust: x.bust,
          status: x.status,
          manual: x.manual.map((m) => (m.to ? { ...m, to: idOf[m.to] ?? m.to } : m)),
          ...(x.regret ? { regret: x.regret } : {}),
        };
        return { playerId: idOf[p.id]!, score: x.score, raw: { ...raw }, flags: x.bust ? ['bust'] : [] };
      });
      const round: Round = newRecord({ matchId: match.id, number: r.number, dealerPlayerId: null, entries, confirmed: true }, g.endedAt);
      await db.rounds.add(round);
    }
    const bundle = await getMatchBundle(db, match.id);
    const outcome = deckOutcome({ ...bundle!, match: { ...bundle!.match, endedEarly: g.endedEarly } });
    await finalizeMatch(db, match.id, outcome.results, g.endedAt, g.endedAt, { endedEarly: g.endedEarly });
    return match.id;
  });
}
