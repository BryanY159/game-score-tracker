import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScoreDb } from '../schema';
import { createPlayer, listPlayersFrequent } from './players';
import { deleteMatches, getMatchBundle, listRecentFinished, restoreMatches } from './matches';
import { saveDeckGame } from './deckGames';
import { loadStats } from './stats';
import { applyMerge } from './merge';
import { exportAll } from '../../domain/backup/backup';
import { DEFAULT_RULES } from '../../domain/decks/rules/model';
import type { PlayerRoundResult } from '../../domain/decks/rules/engine';
import { headToHead, overall } from '../../domain/stats';
import { regretTotals } from '../../domain/regretStats';

/** 2027-01-02: delete games from History. Synthetic players and games only. */
let db: ScoreDb;
beforeEach(() => {
  db = new ScoreDb(`deleteGames-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const pr = (score: number, x: Partial<PlayerRoundResult> = {}): PlayerRoundResult => ({
  score,
  numbers: score,
  plus: 0,
  times: 1,
  bonus: 0,
  status: 'stayed',
  bust: null,
  manual: [],
  ...x,
});
const rules = { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, end: { kind: 'target' as const, n: 20 } };

async function setup() {
  const ann = await createPlayer(db, { name: 'Ann', emoji: '🦊', color: 'blue', hideFromStats: false });
  const bo = await createPlayer(db, { name: 'Bo', emoji: '🐢', color: 'red', hideFromStats: false });
  const cy = await createPlayer(db, { name: 'Cy', emoji: '🐙', color: 'green', hideFromStats: false });
  const game = (a: number, b: number, at: number, who = [ann, bo]) =>
    saveDeckGame(db, {
      deckId: 'deck-1',
      deckName: 'Night deck',
      rules,
      players: who.map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color })),
      rounds: [{ number: 1, reason: 'allOut', players: { [who[0]!.id]: pr(a, { regret: { good: 0, regret: 2, missed: 9, bonuses: 1 } }), [who[1]!.id]: pr(b) } }],
      startedAt: at - 1000,
      endedAt: at,
      endedEarly: false,
    });
  // Ann wins 1 and 2; Bo wins 3. Cy plays one game, with Bo, at the end.
  const g1 = await game(30, 10, 10_000);
  const g2 = await game(25, 5, 20_000);
  const g3 = await game(5, 40, 30_000);
  const g4 = await game(9, 30, 40_000, [bo, cy]);
  return { ann, bo, cy, g1, g2, g3, g4 };
}
const statsOf = async () => loadStats(db);

describe('deleting games', () => {
  it('a deleted game leaves History, its detail and every stat at once', async () => {
    const { ann, bo, g1, g2 } = await setup();
    let { records, players } = await statsOf();
    const annWins = () => overall(records, players, 1, ['deck:deck-1']).find((s) => s.playerId === ann.id)!;
    expect(annWins().winRate).toBeCloseTo(2 / 3);
    expect(headToHead(records, ann.id, bo.id, null)).toMatchObject({ games: 3 });
    expect(regretTotals(records, 'deck:deck-1', players).find((x) => x.playerId === ann.id)!.t.regret).toBe(6);

    await deleteMatches(db, [g1, g2], 50_000);
    expect((await listRecentFinished(db)).length).toBe(2);
    expect(await getMatchBundle(db, g1)).toBeNull();
    ({ records, players } = await statsOf());
    expect(records.map((r) => r.matchId)).not.toContain(g1);
    expect(annWins().winRate).toBe(0);
    expect(headToHead(records, ann.id, bo.id, null)).toMatchObject({ games: 1 });
    expect(regretTotals(records, 'deck:deck-1', players).find((x) => x.playerId === ann.id)!.t.regret).toBe(2);
  });

  it('regular-player ordering leaves deleted games out', async () => {
    const { cy, g4 } = await setup();
    expect((await listPlayersFrequent(db, 50_000)).map((p) => p.name)).toContain('Cy');
    const before = (await listPlayersFrequent(db, 50_000)).map((p) => p.id);
    await deleteMatches(db, [g4], 50_000);
    const after = (await listPlayersFrequent(db, 50_000)).map((p) => p.id);
    // Cy's only game is gone: Cy drops to the end (no plays).
    expect(after.indexOf(cy.id)).toBeGreaterThanOrEqual(before.indexOf(cy.id));
    expect(after.at(-1)).toBe(cy.id);
  });

  it('undo restores it, everywhere', async () => {
    const { ann, g1 } = await setup();
    await deleteMatches(db, [g1], 50_000);
    await restoreMatches(db, [g1], 51_000);
    expect((await listRecentFinished(db)).map((b) => b.match.id)).toContain(g1);
    expect((await getMatchBundle(db, g1))!.seats.map((s) => s.player.id)).toContain(ann.id);
    const { records } = await statsOf();
    expect(records.map((r) => r.matchId)).toContain(g1);
  });

  it("a merge with an older backup (made before the delete) doesn't bring it back", async () => {
    const { g1 } = await setup();
    const old = await exportAll(db, 45_000);
    await deleteMatches(db, [g1], 50_000);
    await applyMerge(db, old, 60_000);
    expect(await getMatchBundle(db, g1)).toBeNull();
    expect((await listRecentFinished(db)).map((b) => b.match.id)).not.toContain(g1);
  });

  it('the delete travels in a backup: merging it into another device deletes the game there too', async () => {
    const { g1 } = await setup();
    const other = new ScoreDb(`deleteGames-other-${crypto.randomUUID()}`);
    try {
      await applyMerge(other, await exportAll(db, 45_000), 46_000);
      expect(await getMatchBundle(other, g1)).not.toBeNull();
      await deleteMatches(db, [g1], 50_000);
      const file = await exportAll(db, 55_000);
      // Backed up as deleted, not as a visible game.
      expect(file.tables.matches.find((m) => m.id === g1)!.deletedAt).toBe(50_000);
      await applyMerge(other, file, 60_000);
      expect(await getMatchBundle(other, g1)).toBeNull();
    } finally {
      await other.delete();
    }
  });

  it('an undone delete also wins over the backup that carried the delete', async () => {
    const { g1 } = await setup();
    await deleteMatches(db, [g1], 50_000);
    const withDelete = await exportAll(db, 50_500);
    await restoreMatches(db, [g1], 51_000);
    await applyMerge(db, withDelete, 60_000);
    expect(await getMatchBundle(db, g1)).not.toBeNull();
  });
});
