import { describe, expect, it } from 'vitest';
import type { MatchBundle } from '../db/repos/matches';
import { nextFirst, playAgainLineup, playAgainSettings, tableReplay } from './playAgain';

/** FR-12 AC-3 (2027-01-02): Play again's next player first, and the options it keeps. */
type SeatIn = { id: string; name?: string; color?: string; target?: number | null; deleted?: boolean; guest?: boolean };
function bundle(gameKey: string, seats: SeatIn[], settings: Record<string, unknown> = {}): MatchBundle {
  return {
    match: { id: 'm1', gameKey, settings } as unknown as MatchBundle['match'],
    seats: seats.map((s, i) => ({
      mp: { id: `mp${i}`, playerId: s.id, seatOrder: i, color: s.color ?? (['red', 'blue', 'green', 'gold'] as const)[i], target: s.target ?? null },
      player: { id: s.id, name: s.name ?? s.id, emoji: '🙂', color: 'red', deletedAt: s.deleted ? 1 : null, isGuest: !!s.guest },
    })) as unknown as MatchBundle['seats'],
    rounds: [],
    turns: [],
  };
}

describe('nextFirst', () => {
  it('moves the first seat to the end, keeping everyone’s relative order', () => {
    expect(nextFirst(['a', 'b', 'c', 'd'])).toEqual(['b', 'c', 'd', 'a']);
    expect(nextFirst(['a'])).toEqual(['a']);
    expect(nextFirst([])).toEqual([]);
  });
});

describe('playAgainLineup', () => {
  it('the same players, colors and targets, the next player first', () => {
    const b = bundle('flip7', [
      { id: 'a', target: 250 },
      { id: 'b', target: null },
      { id: 'c', target: 180 },
    ]);
    expect(playAgainLineup(b)).toEqual([
      { playerId: 'b', emoji: '🙂', color: 'blue', target: 200 },
      { playerId: 'c', emoji: '🙂', color: 'green', target: 180 },
      { playerId: 'a', emoji: '🙂', color: 'red', target: 250 },
    ]);
  });
  it('games without targets keep none; a guest keeps their guest profile', () => {
    const l = playAgainLineup(bundle('parcheesi', [{ id: 'a' }, { id: 'g', guest: true }]))!;
    expect(l.map((x) => [x.playerId, x.target])).toEqual([
      ['g', null],
      ['a', null],
    ]);
  });
  it('a deleted player is skipped; too few left gives null (Change setup instead)', () => {
    expect(playAgainLineup(bundle('parcheesi', [{ id: 'a' }, { id: 'b', deleted: true }, { id: 'c' }]))!.map((x) => x.playerId)).toEqual(['c', 'a']);
    expect(playAgainLineup(bundle('parcheesi', [{ id: 'a' }, { id: 'b', deleted: true }]))).toBeNull();
  });
});

describe('playAgainSettings', () => {
  it('keeps Flip 7’s edition, and Brutal Mode with With a Vengeance', () => {
    expect(playAgainSettings(bundle('flip7', [], { edition: 'flipmas' }))).toEqual({ edition: 'flipmas' });
    expect(playAgainSettings(bundle('flip7', [], { edition: 'vengeance', brutal: true }))).toEqual({ edition: 'vengeance', brutal: true });
    expect(playAgainSettings(bundle('flip7', []))).toEqual({ edition: 'classic' });
  });
  it('other games start with no options', () => {
    expect(playAgainSettings(bundle('dutchBlitz', [], { anything: 1 }))).toEqual({});
  });
});

describe('tableReplay', () => {
  const snap = { layout: 'around' as const, rotations: [180, 0, 270] as (0 | 90 | 180 | 270)[], firstSeat: 0 };
  const deckGame = (seats: SeatIn[], table = snap) => bundle('deck', seats, { deckId: 'd', deckName: 'Deck', table });
  it('Play again: same players and seats, layout and rotations; the next seat goes first', () => {
    const r = tableReplay(deckGame([{ id: 'a' }, { id: 'b' }, { id: 'c', guest: true }]), true)!;
    expect(r.players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(r.starter).toBe('b');
    expect(r.layout).toBe('around');
    expect(r.rotations).toEqual({ a: 180, b: 0, c: 270 });
  });
  it('the first player moves on from wherever the last game started, wrapping around', () => {
    expect(tableReplay(deckGame([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { ...snap, firstSeat: 1 }), true)!.starter).toBe('c');
    expect(tableReplay(deckGame([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { ...snap, firstSeat: 2 }), true)!.starter).toBe('a');
  });
  it('Change setup: the same first player', () => {
    expect(tableReplay(deckGame([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { ...snap, firstSeat: 2 }), false)!.starter).toBe('c');
  });
  it('a deleted player: skipped, their turn passes on, and the layout starts fresh', () => {
    const r = tableReplay(deckGame([{ id: 'a' }, { id: 'b', deleted: true }, { id: 'c' }]), true)!;
    expect(r.players.map((p) => p.id)).toEqual(['a', 'c']);
    expect(r.starter).toBe('c');
    expect(r.layout).toBeUndefined();
    expect(r.rotations).toBeUndefined();
  });
  it('an older saved game without a snapshot: seat order, the second seat first', () => {
    const r = tableReplay(bundle('deck', [{ id: 'a' }, { id: 'b' }], { deckId: 'd' }), true)!;
    expect(r.starter).toBe('b');
    expect(r.rotations).toBeUndefined();
  });
});
