import { describe, expect, it } from 'vitest';
import { badgeFor, ranks, stripParts } from './badges';
import { projectRound, type ProjectionRow } from './projection';
import { blankRaw, type Flip7Raw } from './scoring';

const typed = (value: number): Flip7Raw => ({ mode: 'number', value, bust: false, flip7: false });
const bust: Flip7Raw = { mode: 'number', value: null, bust: true, flip7: false };
const row = (name: string, total: number, raw: Flip7Raw = blankRaw('cards'), target = 200): ProjectionRow => ({ playerId: name, name, total, target, raw });

describe('Flip 7 rank badges (FR-8 AC-14)', () => {
  it('ranks by margin past own target then total, with shared ranks for ties', () => {
    const r = ranks([
      { playerId: 'A', total: 120, target: 200 },
      { playerId: 'B', total: 120, target: 200 },
      { playerId: 'C', total: 90, target: 200 },
      { playerId: 'D', total: 150, target: 250 }, // −100, below A and B (−80) but above C (−110)
    ]);
    expect(r).toEqual({ A: 1, B: 1, D: 3, C: 4 });
    expect(badgeFor('A', r.A!, null)).toEqual({ kind: 'rank', label: '1st', crown: true });
    expect(badgeFor('B', r.B!, null)).toEqual({ kind: 'rank', label: '1st', crown: true });
    expect(badgeFor('D', r.D!, null)).toEqual({ kind: 'rank', label: '3rd', crown: false });
    expect(badgeFor('C', r.C!, null)).toEqual({ kind: 'rank', label: '4th', crown: false });
  });

  it('no badge before any round is confirmed', () => {
    expect(badgeFor('A', null, null)).toBeNull();
  });

  it('switches to the needs status once someone is projected over, and back to ranks when they drop under', () => {
    const r = { Alex: 1, Jordan: 2, Sam: 3 };
    let p = projectRound([row('Alex', 190, typed(12)), row('Jordan', 180), row('Sam', 150, bust)]);
    expect(badgeFor('Alex', r.Alex, p)).toEqual({ kind: 'status', label: 'Leading', tone: 'light', crown: true });
    expect(badgeFor('Jordan', r.Jordan, p)).toEqual({ kind: 'status', label: 'Needs 23', tone: 'dark', crown: false });
    expect(badgeFor('Sam', r.Sam, p)).toBeNull(); // busted: no badge
    p = projectRound([row('Alex', 190, typed(12)), row('Jordan', 180, typed(10)), row('Sam', 150, bust)]);
    expect(badgeFor('Jordan', r.Jordan, p)).toMatchObject({ label: '13 more' });
    // Alex back under 200: no projection, so ranks again.
    p = projectRound([row('Alex', 190, typed(5)), row('Jordan', 180, typed(10)), row('Sam', 150, bust)]);
    expect(p).toBeNull();
    expect(badgeFor('Jordan', r.Jordan, p)).toEqual({ kind: 'rank', label: '2nd', crown: false });
  });

  it('the panel strip: "12 more to beat Kylie · 11 more ties", without the tie part when none is possible', () => {
    const p = projectRound([row('Kylie', 200, typed(12)), row('Bryan', 200, typed(1))])!;
    expect(stripParts(p.standings.Bryan, p.leaderName)).toEqual({ before: '12 more to beat ', name: 'Kylie', after: ' · 11 more ties' });
    const h = projectRound([row('Kylie', 250, typed(12), 250), row('Bryan', 190, blankRaw('cards'), 200)])!;
    expect(stripParts(h.standings.Bryan, h.leaderName)).toEqual({ before: '23 more to beat ', name: 'Kylie', after: undefined });
    expect(stripParts(p.standings.Kylie, p.leaderName)).toEqual({ before: 'Leading' });
  });
});
