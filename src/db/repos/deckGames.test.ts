import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScoreDb } from '../schema';
import { createPlayer } from './players';
import { getMatchBundle, listRecentFinished } from './matches';
import { saveDeckGame, type DeckGameInput } from './deckGames';
import { tableReplay } from '../../games/playAgain';
import { loadStats } from './stats';
import { DEFAULT_RULES } from '../../domain/decks/rules/model';
import type { PlayerRoundResult, RoundResult } from '../../domain/decks/rules/engine';
import { outcomeFor } from '../../games/outcome';
import { gameOf } from '../../games/registry';
import { manualLine } from '../../games/deck';
import { gameSpecific, statGames } from '../../domain/stats';
import { regretSection } from '../../domain/regretStats';

/** FR-22 AC-9 (M26): rules games saved to History and Stats. Synthetic players and decks only. */

let db: ScoreDb;
beforeEach(() => {
  db = new ScoreDb(`deckGames-${crypto.randomUUID()}`);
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

async function game(over: Partial<DeckGameInput> = {}) {
  const find = async (name: string) => (await db.players.toArray()).find((p) => p.name === name);
  const ann = (await find('Ann')) ?? (await createPlayer(db, { name: 'Ann', emoji: '🦊', color: 'blue', hideFromStats: false }));
  const bo = (await find('Bo')) ?? (await createPlayer(db, { name: 'Bo', emoji: '🐢', color: 'red', hideFromStats: false }));
  const rounds: RoundResult[] = [
    {
      number: 1,
      reason: 'allOut',
      players: {
        [ann.id]: pr(12),
        [bo.id]: pr(0, { status: 'bust', bust: { kind: 'duplicate', label: '5' } }),
        'guest-x': pr(4, { manual: [{ kind: 'give', to: ann.id, label: '7' }] }),
      },
    },
    { number: 2, reason: 'allOut', players: { [ann.id]: pr(9), [bo.id]: pr(15), 'guest-x': pr(3) } },
  ];
  const input: DeckGameInput = {
    deckId: 'deck-1',
    deckName: 'Night deck',
    rules,
    players: [
      { id: ann.id, name: 'Ann', emoji: '🦊', color: 'blue' },
      { id: bo.id, name: 'Bo', emoji: '🐢', color: 'red' },
      { id: 'guest-x', name: 'Cy', emoji: '🐙', color: 'green' },
    ],
    rounds,
    startedAt: 1_000,
    endedAt: 61_000,
    endedEarly: false,
    ...over,
  };
  const id = await saveDeckGame(db, input);
  return { id, ann, bo, input };
}

describe('saveDeckGame', () => {
  it('saves a finished game with its rounds, the snapshot, a guest profile and the outcome', async () => {
    const { id, ann, bo } = await game();
    const b = (await getMatchBundle(db, id))!;
    expect(b.match).toMatchObject({ gameKey: 'deck', status: 'finished', endedAt: 61_000, startedAt: 1_000, endedEarly: false });
    expect(b.match.settings).toEqual({ deckId: 'deck-1', deckName: 'Night deck', rules });
    expect(gameOf(b.match)).toMatchObject({ name: 'Night deck', template: 'rounds', defaultTarget: 20 });
    expect(b.rounds.map((r) => r.confirmed)).toEqual([true, true]);
    const guest = b.seats[2]!.player;
    expect(guest).toMatchObject({ name: 'Cy', isGuest: true });
    expect(b.rounds[0]!.entries.find((e) => e.playerId === bo.id)).toMatchObject({ score: 0, flags: ['bust'], raw: { bust: { kind: 'duplicate', label: '5' } } });
    // Manual actions are stored with the acting player's entry, with saved ids.
    expect(b.rounds[0]!.entries.find((e) => e.playerId === guest.id)!.raw.manual).toEqual([{ kind: 'give', to: ann.id, label: '7' }]);
    const name = (pid: string) => b.seats.find((s) => s.player.id === pid)!.player.name;
    expect(manualLine({ kind: 'give', to: ann.id, label: '7' }, name)).toBe('Gave 7 to Ann');
    // Totals: Ann 21, Bo 15, Cy 7. Highest wins.
    expect(b.seats.map((s) => [s.player.name, s.mp.finalScore, s.mp.placement, s.mp.isWinner])).toEqual([
      ['Ann', 21, 1, true],
      ['Bo', 15, 2, false],
      ['Cy', 7, 3, false],
    ]);
    expect(b.seats[1]!.mp.details).toEqual({ busts: 1 });
    const o = outcomeFor(b);
    expect(o.roundCount).toBe(2);
    expect(o.subtitle).toBe('21 points · highest wins');
    expect((await listRecentFinished(db)).map((x) => x.match.id)).toEqual([id]);
  });

  it('keeps the table layout, rotations and first seat for Play again (2027-01-02)', async () => {
    const table = { layout: 'around' as const, rotations: [0, 90, 180] as (0 | 90 | 180 | 270)[], firstSeat: 1 };
    const { id } = await game({ table });
    const b = (await getMatchBundle(db, id))!;
    expect(b.match.settings).toEqual({ deckId: 'deck-1', deckName: 'Night deck', rules, table });
    // Play again: the seat after the first goes first, the guest as their guest profile.
    const r = tableReplay(b, true)!;
    expect(r.starter).toBe(b.seats[2]!.player.id);
    expect(r.players[2]!.id).toBe(b.seats[2]!.player.id);
    expect(r.rotations).toEqual(Object.fromEntries(b.seats.map((st, i) => [st.player.id, table.rotations[i]])));
  });

  it('lowest wins, from the snapshot; ended early is kept', async () => {
    const { id } = await game({ rules: { ...rules, winner: 'low' }, endedEarly: true });
    const b = (await getMatchBundle(db, id))!;
    expect(b.match.endedEarly).toBe(true);
    expect(b.seats.find((s) => s.mp.isWinner)!.player.name).toBe('Cy');
  });

  it('the snapshot stays as played when the deck changes later', async () => {
    const { id } = await game();
    await db.decks.put({ id: 'deck-1', name: 'Renamed', cards: [], createdAt: 0, updatedAt: 0, deletedAt: null } as never);
    expect(gameOf((await getMatchBundle(db, id))!.match).name).toBe('Night deck');
  });

  it('Stats has one entry per deck, named from the latest game, with deck records', async () => {
    await game();
    await game({ deckName: 'Night deck v2', endedAt: 99_000 });
    await game({ deckId: 'deck-2', deckName: 'Other' });
    const { records } = await loadStats(db);
    expect(statGames(records)).toEqual([
      { key: 'deck:deck-1', name: 'Night deck v2' },
      { key: 'deck:deck-2', name: 'Other' },
    ]);
    const eligible = new Set(records.flatMap((r) => r.seats.map((s) => s.playerId)));
    expect(gameSpecific(records, 'deck:deck-1', eligible).map((r) => [r.label, r.value])).toEqual([
      ['Lowest bust rate', '0%'],
      ['Rounds per game, on average', '2'],
    ]);
  });

  it('the regret tracker: each round saves its tally; the game totals go to details and the Stats section (2027-01-02)', async () => {
    const find = async (name: string) => (await db.players.toArray()).find((p) => p.name === name);
    await game();
    const ann = (await find('Ann'))!;
    const bo = (await find('Bo'))!;
    const rounds: RoundResult[] = [
      { number: 1, reason: 'allOut', players: { [ann.id]: pr(5, { regret: { good: 1, regret: 1, missed: 6, bonuses: 0 } }), [bo.id]: pr(4, { regret: { good: 2, regret: 0, missed: 0, bonuses: 0 } }), 'guest-x': pr(1) } },
      { number: 2, reason: 'allOut', players: { [ann.id]: pr(5, { regret: { good: 0, regret: 2, missed: 9, bonuses: 1 } }), [bo.id]: pr(4), 'guest-x': pr(1) } },
    ];
    const { id } = await game({ rounds, deckId: 'deck-r' });
    const b = (await getMatchBundle(db, id))!;
    expect(b.rounds[0]!.entries.find((e) => e.playerId === ann.id)!.raw.regret).toEqual({ good: 1, regret: 1, missed: 6, bonuses: 0 });
    expect(b.rounds[1]!.entries.find((e) => e.playerId === bo.id)!.raw.regret).toBeUndefined();
    expect(b.seats[0]!.mp.details).toEqual({ busts: 0, regret: { good: 1, regret: 3, missed: 15, bonuses: 1 } });
    expect(b.seats[2]!.mp.details).toEqual({ busts: 0 });
    const { records, players } = await loadStats(db);
    const [sec] = regretSection(records, 'deck:deck-r', players);
    expect(sec!.title).toBe('Regret tracker');
    const row = (rid: string) => sec!.rows.find((x) => x.id === rid)!;
    const all = (rid: string) => row(rid).all!.map((v) => [players.find((p) => p.id === v.playerId)!.name, v.value]);
    expect(all('goodCalls')).toEqual([['Bo', '2'], ['Ann', '1']]);
    expect(all('regrets')).toEqual([['Bo', '0'], ['Ann', '3']]);
    expect(all('regretRate')).toEqual([['Bo', '0%'], ['Ann', '75%']]);
    expect(all('missed')).toEqual([['Bo', '0'], ['Ann', '15']]);
    expect(all('bonusesMissed')).toEqual([['Bo', '0'], ['Ann', '1']]);
    // Only the deck's own games, and only players with a verdict.
    expect(regretSection(records, 'deck:deck-1', players)).toEqual([]);
  });
});
