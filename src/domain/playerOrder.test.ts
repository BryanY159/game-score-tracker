import { describe, expect, it } from 'vitest';
import { frequentOrder, HALF_LIFE_DAYS, RECENT_WINDOW_HOURS, type Play } from './playerOrder';
import type { Player } from './types';

const NOW = Date.UTC(2026, 11, 19, 12);
const DAY = 86_400_000;
const HOUR = 3_600_000;
const p = (name: string): Player =>
  ({ id: name, name, emoji: '🙂', color: 'red', hideFromStats: false, isGuest: false, createdAt: 0, updatedAt: 0, deletedAt: null }) as Player;
const games = (who: string, daysAgo: number[]): Play[] => daysAgo.map((d) => ({ playerId: who, endedAt: NOW - d * DAY }));
const order = (players: Player[], plays: Play[]) => frequentOrder(players, plays, NOW).map((x) => x.name);

describe('regular players first (FR-2 AC-5)', () => {
  it('uses one constant each for the 3-day window and the 180-day half-life', () => {
    expect(RECENT_WINDOW_HOURS).toBe(72);
    expect(HALF_LIFE_DAYS).toBe(180);
  });

  it('someone who played in the last 3 days ranks above a higher-scoring player who did not', () => {
    const plays = [...games('Recent', [1]), ...games('Busy', [5, 5, 5, 5, 5, 5, 5, 5, 5, 5])];
    expect(order([p('Busy'), p('Recent')], plays)).toEqual(['Recent', 'Busy']);
  });

  it('the window is 72 hours: just inside counts as recent, just outside does not', () => {
    const plays = [
      { playerId: 'Inside', endedAt: NOW - 71 * HOUR },
      { playerId: 'Outside', endedAt: NOW - 73 * HOUR },
      { playerId: 'Outside', endedAt: NOW - 73 * HOUR },
    ];
    expect(order([p('Outside'), p('Inside')], plays)).toEqual(['Inside', 'Outside']);
  });

  it('inside the 3-day group, more total games ranks first, then whoever played most recently', () => {
    const plays = [...games('Many', [2, 100, 200, 300]), ...games('Fresh', [0.1]), ...games('Earlier', [2.5])];
    expect(order([p('Fresh'), p('Earlier'), p('Many')], plays)).toEqual(['Many', 'Fresh', 'Earlier']);
  });

  it('15 games 60 days ago beat 2 games 7 days ago, once both are outside the window', () => {
    const plays = [...games('Volume', Array(15).fill(60)), ...games('Two', [7, 7])];
    expect(order([p('Two'), p('Volume')], plays)).toEqual(['Volume', 'Two']);
  });

  it('a player whose games are 2+ years old drops below a steady recent player with fewer games', () => {
    const plays = [...games('Old', Array(20).fill(800)), ...games('Steady', [5, 12, 20])];
    expect(order([p('Old'), p('Steady')], plays)).toEqual(['Steady', 'Old']);
  });

  it('players with no finished games go last, A–Z', () => {
    expect(order([p('zoe'), p('Bea'), p('Played'), p('adam')], games('Played', [30]))).toEqual(['Played', 'adam', 'Bea', 'zoe']);
  });

  it('ties: equal score goes to more games, then A–Z; a full tie in the window goes A–Z', () => {
    // Same plays, same score and count: A–Z.
    const same = [...games('Bo', [10, 10]), ...games('Al', [10, 10])];
    expect(order([p('Bo'), p('Al')], same)).toEqual(['Al', 'Bo']);
    const recent = [{ playerId: 'Y', endedAt: NOW - HOUR }, { playerId: 'X', endedAt: NOW - HOUR }];
    expect(order([p('Y'), p('X')], recent)).toEqual(['X', 'Y']);
    // Equal score, more games first: two games one half-life older score the same as one game.
    const a = games('Two', [4 + HALF_LIFE_DAYS, 4 + HALF_LIFE_DAYS]);
    const b = games('One', [4]);
    const res = frequentOrder([p('One'), p('Two')], [...a, ...b], NOW);
    expect(res.map((x) => x.name)).toEqual(['Two', 'One']);
  });

  it('stays fast with 600 games', () => {
    const players = Array.from({ length: 30 }, (_, i) => p(`P${i}`));
    const plays: Play[] = [];
    for (let g = 0; g < 600; g++) for (let s = 0; s < 4; s++) plays.push({ playerId: `P${(g + s * 7) % 30}`, endedAt: NOW - (g + 4) * DAY });
    const t = performance.now();
    frequentOrder(players, plays, NOW);
    expect(performance.now() - t).toBeLessThan(50);
  });
});
