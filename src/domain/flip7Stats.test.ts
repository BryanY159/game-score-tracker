import { describe, expect, it } from 'vitest';
import { flip7Sections, isComeback, nemesisOf, type StatRow } from './flip7Stats';
import type { GameRecord, StatEntry, StatSeat } from './stats';

/** FR-14 AC-8 to AC-12 over synthetic histories. */

const P = [
  { id: 'alex', name: 'Alex' },
  { id: 'sam', name: 'Sam' },
  { id: 'jo', name: 'Jo' },
];
let n = 0;

type Raw = Record<string, unknown>;
const cards = (c: number[], extra: Raw = {}): Raw => ({ mode: 'cards', cards: c, mods: [], x2: false, bust: false, ...extra });
const typed = (value: number, extra: Raw = {}): Raw => ({ mode: 'number', value, bust: false, flip7: false, ...extra });
const e = (playerId: string, score: number, raw: Raw, flags: string[] = []): StatEntry => ({ playerId, score, raw, flags });

/** A finished game from its rounds; totals, places and margins follow from the scores. */
function game(key: 'flip7' | 'flip7Vengeance', rounds: StatEntry[][], opts: { brutal?: boolean; targets?: Record<string, number> } = {}): GameRecord {
  const ids = [...new Set(rounds.flat().map((x) => x.playerId))];
  const totals = ids.map((id) => ({ id, t: rounds.flat().filter((x) => x.playerId === id).reduce((a, x) => a + x.score, 0) }));
  const margin = (id: string, t: number) => t - (opts.targets?.[id] ?? 200);
  const sorted = [...totals].sort((a, b) => margin(b.id, b.t) - margin(a.id, a.t));
  const seats: StatSeat[] = totals.map(({ id, t }) => ({
    playerId: id,
    placement: sorted.findIndex((x) => x.id === id) + 1,
    isWinner: sorted[0]!.id === id,
    finalScore: t,
    marginPastTarget: margin(id, t),
    target: opts.targets?.[id] ?? 200,
    details: {},
  }));
  return { matchId: `m${++n}`, gameKey: key, endedAt: 1_000_000 + n, lengthMs: 0, rounds: rounds.length, seats, flip7: { brutal: !!opts.brutal, rounds } };
}
const row = (secs: ReturnType<typeof flip7Sections>, id: string): StatRow | undefined => secs.flatMap((s) => s.rows).find((r) => r.id === id);
const of = (r: StatRow | undefined, playerId: string) => r?.all?.find((v) => v.playerId === playerId)?.value;

describe('card stats use only card-entered rounds; typed rounds still count for scores', () => {
  const g = game('flip7', [
    [e('alex', 20, cards([3, 5, 12])), e('sam', 50, typed(50))],
    [e('alex', 30, typed(30)), e('sam', 10, cards([4, 6]))],
    [e('alex', 160, cards([3, 9])), e('sam', 145, typed(145))],
  ]);
  const secs = flip7Sections([g], 'flip7', P, 1);
  it('average round counts every round', () => {
    expect(of(row(secs, 'avgRound'), 'alex')).toBe('70'); // (20 + 30 + 160) / 3
    expect(of(row(secs, 'avgRound'), 'sam')).toBe('68.3');
  });
  it('cards per round and lucky number skip typed rounds', () => {
    expect(of(row(secs, 'cardsPerRound'), 'alex')).toBe('2.5'); // 3 and 2 cards
    expect(of(row(secs, 'cardsPerRound'), 'sam')).toBe('2'); // the one card round
    expect(of(row(secs, 'luckyNumber'), 'alex')).toBe('3');
  });
  it('best round shows who', () => {
    expect(row(secs, 'bestRound')).toMatchObject({ playerId: 'alex', value: '160' });
  });
});

describe('comebacks (last at the halfway round, then won)', () => {
  it('uses round ⌈n/2⌉: round 2 of a 3-round game', () => {
    const g = game('flip7', [
      [e('alex', 10, typed(10)), e('sam', 50, typed(50))],
      [e('alex', 10, typed(10)), e('sam', 50, typed(50))], // halfway: Alex 20, Sam 100
      [e('alex', 190, typed(190)), e('sam', 0, typed(0))],
    ]);
    expect(isComeback(g, 'alex')).toBe(true);
    expect(isComeback(g, 'sam')).toBe(false);
  });
  it('an odd round count looks at the middle round, not the one before', () => {
    // 5 rounds → halfway is round 3. Alex is last after round 2 but not after round 3.
    const g = game('flip7', [
      [e('alex', 0, typed(0)), e('sam', 20, typed(20))],
      [e('alex', 0, typed(0)), e('sam', 20, typed(20))],
      [e('alex', 60, typed(60)), e('sam', 0, typed(0))],
      [e('alex', 70, typed(70)), e('sam', 0, typed(0))],
      [e('alex', 80, typed(80)), e('sam', 0, typed(0))],
    ]);
    expect(isComeback(g, 'alex')).toBe(false);
  });
  it('measures last place past each player\'s own target (handicaps)', () => {
    // Alex (target 100) has 40 = −60; Sam (target 200) has 90 = −110: Sam is last.
    const g = game(
      'flip7',
      [
        [e('alex', 40, typed(40)), e('sam', 90, typed(90))],
        [e('alex', 10, typed(10)), e('sam', 120, typed(120))],
      ],
      { targets: { alex: 100, sam: 200 } },
    );
    expect(isComeback(g, 'sam')).toBe(true);
  });
});

describe('closest win and winning lead, with handicaps', () => {
  it('compares margins past target, not totals', () => {
    const a = game('flip7', [[e('alex', 160, typed(160)), e('sam', 195, typed(195))]], { targets: { alex: 150, sam: 200 } }); // Alex +10 vs −5: 15
    const b = game('flip7', [[e('alex', 230, typed(230)), e('sam', 180, typed(180))]]); // 30 vs −20: 50
    const secs = flip7Sections([a, b], 'flip7', P, 1);
    expect(row(secs, 'closestWin')).toMatchObject({ playerId: 'alex', value: '+15' });
    expect(of(row(secs, 'lead'), 'alex')).toBe('+33'); // (15 + 50) / 2 = 32.5, rounded
    expect(of(row(secs, 'vsTarget'), 'alex')).toBe('+20'); // (10 + 30) / 2
    expect(of(row(secs, 'vsTarget'), 'sam')).toBe('−12'); // (−5 − 20) / 2 = −12.5, rounded as before
  });
});

describe('streaks, modifiers and Gift Cards', () => {
  it('bust-free streak runs across games', () => {
    const g1 = game('flip7', [
      [e('alex', 0, cards([3], { bust: true }), ['bust']), e('sam', 210, typed(210))],
      [e('alex', 10, cards([1])), e('sam', 0, typed(0))],
    ]);
    const g2 = game('flip7', [
      [e('alex', 10, cards([1])), e('sam', 205, typed(205))],
      [e('alex', 10, cards([1])), e('sam', 0, typed(0))],
    ]);
    expect(of(row(flip7Sections([g1, g2], 'flip7', P, 1), 'bustFree'), 'alex')).toBe('3');
  });
  it('Classic modifier luck counts + modifiers and what ×2 added; Flipmas Gift Cards are counted', () => {
    const g = game('flip7', [
      [e('alex', 30, cards([5, 7], { mods: [4, 6] })), e('sam', 210, typed(210))],
      [e('alex', 24, cards([12], { x2: true })), e('sam', 0, typed(0))],
      [e('alex', 13, cards([3], { giftCard: true })), e('sam', 0, typed(0))],
    ]);
    const secs = flip7Sections([g], 'flip7', P, 1);
    expect(of(row(secs, 'modifierLuck'), 'alex')).toBe('+7.3'); // (10 + 12 + 0) / 3
    expect(row(secs, 'giftCards')).toMatchObject({ playerId: 'alex', value: '1' });
  });
});

describe('With a Vengeance', () => {
  const g = game('flip7Vengeance', [
    // Alex: 48 → ÷2 removes 24, −4: 28 lost. Sam holds the Zero with no Flip 7.
    [e('alex', 35, cards([1, 3, 5, 7, 9, 10, 13], { divideBy2: true, minus: [4] }), ['flip7']), e('sam', 0, cards([0, 8]))],
    [e('alex', 26, cards([13], { lucky13: true })), e('sam', 22, cards([0, 1, 2, 3, 4, 5, 6], { minus: [6] }), ['flip7'])],
    [e('alex', 160, typed(160)), e('sam', 10, cards([10]))],
  ]);
  const secs = flip7Sections([g], 'flip7Vengeance', P, 1);
  it('Zero rounds, with Flip 7s made with it', () => {
    expect(row(secs, 'zero')).toMatchObject({ playerId: 'sam', value: '67%' });
    expect(row(secs, 'zero')!.detail).toBe('1 of 2 with a Flip 7');
  });
  it('Lucky 13 doubles and Halved', () => {
    expect(row(secs, 'lucky13')).toMatchObject({ playerId: 'alex', value: '1' });
    expect(row(secs, 'halved')).toMatchObject({ playerId: 'alex', value: '1' });
  });
  it('points lost include what ÷2 removed', () => {
    expect(of(row(secs, 'minusPoints'), 'alex')).toBe('−28');
    expect(of(row(secs, 'minusPoints'), 'sam')).toBe('−6');
    // Modifier luck is negative in Vengeance: Alex −28 over 2 card rounds.
    expect(of(row(secs, 'modifierLuck'), 'alex')).toBe('−14');
  });
  it('has no Brutal section without Brutal games, and no Gift Cards', () => {
    expect(secs.map((s) => s.title)).toEqual(['Winning', 'Rounds', 'Cards']);
    expect(row(secs, 'giftCards')).toBeUndefined();
  });
});

describe('Brutal Mode', () => {
  const pen = (target: string) => ({ flip7Choice: { type: 'penalty', targetPlayerId: target } });
  const g = game(
    'flip7Vengeance',
    [
      [e('alex', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('sam')), ['flip7']), e('sam', -15, cards([2])), e('jo', 5, cards([5]))],
      [e('alex', -6, cards([4], { bust: true, minus: [6] }), ['bust']), e('sam', 20, cards([20])), e('jo', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('sam')), ['flip7'])],
      [e('alex', 200, typed(200)), e('sam', -15, cards([2, 13])), e('jo', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('sam')), ['flip7'])],
      [e('alex', 0, typed(0)), e('sam', 0, typed(0)), e('jo', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('alex')), ['flip7'])],
    ],
    { brutal: true },
  );
  const secs = flip7Sections([g], 'flip7Vengeance', P, 1);
  it('shows a Brutal section', () => {
    expect(secs.map((s) => s.title)).toContain('Brutal');
  });
  it('penalties given and received', () => {
    expect(row(secs, 'penalties')).toMatchObject({ playerId: 'jo', value: '3' });
    expect(row(secs, 'penalties')!.all!.find((v) => v.playerId === 'sam')!.detail).toBe('3 received');
  });
  it('nemesis: most −15s given; a tie goes to the most recent', () => {
    // Sam was hit twice by Jo and once by Alex.
    expect(nemesisOf([g], 'sam')).toEqual({ playerId: 'jo', count: 2 });
    const tie = game('flip7Vengeance', [
      [e('alex', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('sam')), ['flip7']), e('sam', -15, cards([2])), e('jo', 5, cards([5]))],
      [e('alex', 5, cards([5])), e('sam', -15, cards([2])), e('jo', 28, cards([1, 2, 3, 4, 5, 6, 7], pen('sam')), ['flip7'])],
    ], { brutal: true });
    expect(nemesisOf([tie], 'sam')).toEqual({ playerId: 'jo', count: 1 });
    expect(of(row(secs, 'nemesis'), 'sam')).toBe('Jo');
  });
  it('negative rounds and the lowest total', () => {
    expect(of(row(secs, 'negativeRounds'), 'sam')).toBe('2');
    expect(of(row(secs, 'negativeRounds'), 'alex')).toBe('1');
    expect(row(secs, 'lowestTotal')).toMatchObject({ playerId: 'sam', value: '−15' });
  });
  it('a busted Brutal round with minus cards counts toward points lost', () => {
    expect(of(row(secs, 'minusPoints'), 'alex')).toBe('−6');
  });
});

describe('who counts', () => {
  const g = game('flip7', [
    [e('alex', 210, typed(210)), e('sam', 10, typed(10)), e('guest', 300, typed(300))],
  ]);
  it('only listed players (no guests or hidden players) who reached the minimum games', () => {
    const secs = flip7Sections([g], 'flip7', P, 1);
    expect(row(secs, 'bestRound')).toMatchObject({ playerId: 'alex' }); // the guest's 300 isn't counted
    expect(row(secs, 'avgRound')!.all!.map((v) => v.playerId)).toEqual(['alex', 'sam']);
    expect(flip7Sections([g], 'flip7', P, 2)).toEqual([]);
  });
});
