import { describe, expect, it } from 'vitest';
import { neededToBeat, projectRound, type ProjectionRow } from './projection';
import { shortStatus as pillLine, stripParts } from './badges';
const headerLine = (_name: string, s: Parameters<typeof stripParts>[0], leader: string) => {
  const p = stripParts(s, leader);
  return p ? `${p.before}${p.name ?? ''}${p.after ?? ''}` : null;
};
import { blankRaw, type Flip7Raw } from './scoring';

const typed = (value: number, flip7 = false): Flip7Raw => ({ mode: 'number', value, bust: false, flip7 });
const cards = (c: number[], mods: number[] = [], x2 = false): Flip7Raw => ({ mode: 'cards', cards: c, mods, x2, bust: false });
const bust: Flip7Raw = { mode: 'number', value: null, bust: true, flip7: false };
const row = (name: string, total: number, raw: Flip7Raw = blankRaw('cards'), target = 200): ProjectionRow => ({ playerId: name, name, total, target, raw });

describe('live "more to win" (FR-8 AC-12)', () => {
  it('shows nothing until someone is projected at or past their target', () => {
    expect(projectRound([row('Alex', 190, typed(9)), row('Jordan', 180)])).toBeNull();
    expect(projectRound([row('Alex', 190, typed(10)), row('Jordan', 180)])).not.toBeNull();
  });

  it('same targets: Alex at 212, Jordan at 180 with nothing entered needs 33; with 26 entered, 7 more', () => {
    let p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180)])!;
    expect(p.leaderId).toBe('Alex');
    expect(p.standings.Alex).toEqual({ kind: 'leader' });
    expect(p.standings.Jordan).toMatchObject({ win: 33, tie: 32, entered: false });
    expect(pillLine(p.standings.Jordan)).toBe('Needs 33');
    expect(pillLine(p.standings.Alex)).toBe('Leading');

    p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180, typed(26))])!;
    expect(p.standings.Jordan).toMatchObject({ win: 7, tie: 6, entered: true, soFar: 26 });
    expect(pillLine(p.standings.Jordan)).toBe('7 more');
    expect(headerLine('Jordan', p.standings.Jordan, p.leaderName)).toBe('7 more to beat Alex · 6 more ties');
  });

  it('handicaps compare margins past each own target, then totals', () => {
    // Alex 262 against 250 (+12); Jordan 190 against 200 (−10). At +12 Jordan would have 212 < 262, so 23 to win, no tie.
    const p = projectRound([row('Alex', 250, typed(12), 250), row('Jordan', 190, blankRaw('cards'), 200)])!;
    expect(p.leaderId).toBe('Alex');
    expect(p.standings.Jordan).toMatchObject({ win: 23, tie: null });
    expect(headerLine('Jordan', p.standings.Jordan, p.leaderName)).toBe('23 more to beat Alex');
    // The other way round: a higher own target wins on equal margins, so matching the margin is enough.
    expect(neededToBeat({ total: 190, target: 250 }, { total: 212, target: 200 })).toEqual({ win: 72, tie: null });
    // Equal targets: matching ties, one more wins.
    expect(neededToBeat({ total: 180, target: 200 }, { total: 212, target: 200 })).toEqual({ win: 33, tie: 32 });
  });

  it('the leader switches when another player passes them, and the old leader then has a number', () => {
    let p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180, typed(30))])!;
    expect(p.leaderId).toBe('Alex');
    p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180, typed(40))])!; // Jordan 220 passes Alex 212
    expect(p.leaderId).toBe('Jordan');
    expect(pillLine(p.standings.Jordan)).toBe('Leading');
    expect(p.standings.Alex).toMatchObject({ win: 9, tie: 8, entered: true });
    expect(pillLine(p.standings.Alex)).toBe('9 more');
  });

  it('a busted player shows nothing', () => {
    const p = projectRound([row('Alex', 200, typed(12)), row('Sam', 150, bust)])!;
    expect(p.standings.Sam).toEqual({ kind: 'bust' });
    expect(pillLine(p.standings.Sam)).toBeNull();
    expect(headerLine('Sam', p.standings.Sam, p.leaderName)).toBeNull();
  });

  it('"Winning" once already enough', () => {
    expect(pillLine({ kind: 'chasing', soFar: 40, entered: true, win: 0, tie: null })).toBe('Winning');
    expect(headerLine('Jordan', { kind: 'chasing', soFar: 40, entered: true, win: 0, tie: null }, 'Alex')).toBe('Winning');
  });

  it('the Flip 7 bonus and modifiers count toward the amount', () => {
    // Jordan: 0+1+2+3+4+5+6 = 21, +15 Flip 7 bonus = 36; +4 modifier = 40.
    const p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180, cards([0, 1, 2, 3, 4, 5, 6], [4]))])!;
    // Jordan projected 220 passes Alex: the leader switches.
    expect(p.leaderId).toBe('Jordan');
    const q = projectRound([row('Alex', 200, typed(12)), row('Jordan', 180, cards([5, 6], [4], true))])!;
    expect(q.standings.Jordan).toMatchObject({ soFar: 26, win: 7 }); // 2×(5+6) + 4 = 26
    const r = projectRound([row('Alex', 200, typed(12)), row('Jordan', 170, typed(10, true))])!;
    expect(r.standings.Jordan).toMatchObject({ soFar: 25, win: 18 }); // typed 10 + 15 bonus
  });

  it('an exact tie right now reads "tied now"', () => {
    const p = projectRound([row('Alex', 200, typed(12)), row('Jordan', 200, typed(12))])!;
    expect(p.leaderId).toBe('Alex'); // seat order breaks the display tie
    expect(headerLine('Jordan', p.standings.Jordan, p.leaderName)).toBe('1 more to beat Alex · tied now');
  });
});

describe('"more to win" with negative scores (Vengeance Brutal, FR-8 AC-15)', () => {
  it('measures against the leader with negative totals and negative round points', () => {
    // Alex 190 + 12 = 202 leads; Sam is at −20 and this round is at −6 so far.
    const p = projectRound([
      { ...row('Alex', 190), points: 12 },
      { ...row('Sam', -20, typed(1)), points: -6 },
    ])!;
    expect(p.leaderId).toBe('Alex');
    // Sam: −26 against 202 → gap (2) − (−226) = 228 ties, 229 wins.
    expect(p.standings.Sam).toMatchObject({ soFar: -6, win: 229, tie: 228 });
  });
});
