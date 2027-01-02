import { ALEX, CASEY, CHRISTOPHER, DREW, JORDAN, MORGAN, RILEY, SAM } from './players';
import { match, NOW } from './matches';
import type { MatchEvent, PaletteColor, Player, Round } from '../../src/domain/types';
import { flip7Entries, flip7Entry, rulesOf, type Flip7Raw } from '../../src/games/flip7/scoring';

/** A typed score (as saved by the old keypad), a typed bust or Flip 7, or a card-entered round. */
type Cell = number | 'bust' | 'f7' | Flip7Raw;
const raw = (c: Cell): Flip7Raw =>
  typeof c === 'object' ? c : c === 'bust' ? { mode: 'number', value: null, bust: true, flip7: false } : c === 'f7' ? { mode: 'number', value: 43, bust: false, flip7: true } : { mode: 'number', value: c, bust: false, flip7: false };

function flip7Game(
  players: { player: Player; color: PaletteColor; target?: number }[],
  rounds: Cell[][],
  draft: (Flip7Raw | null)[] | null,
  extra: { settings?: Record<string, unknown>; log?: MatchEvent[] } = {},
) {
  const g = match('flip7', players, { startedAt: NOW - (32 * 60 + 14) * 1000, settings: extra.settings ?? { entryMode: 'number' }, log: extra.log ?? [] });
  g.matchPlayers.forEach((mp, i) => (mp.target = players[i]!.target ?? 200));
  const ids = players.map((p) => p.player.id);
  const mk = (entries: Round['entries'], number: number, confirmed: boolean): Round => ({
    id: `d0000000-0000-4000-8000-${g.matches[0]!.id.slice(-6)}${String(number).padStart(6, '0')}`,
    createdAt: NOW - 60_000 * (20 - number),
    updatedAt: NOW - 60_000 * (20 - number),
    deletedAt: null,
    matchId: g.matches[0]!.id,
    number,
    // Saved before the dealer was removed (2026-11-18): old rounds still carry one, and it's ignored.
    dealerPlayerId: ids[(number - 1) % ids.length]!,
    confirmed,
    entries,
  });
  const rules = rulesOf(extra.settings);
  const all = rounds.map((r, i) => mk(flip7Entries(r.map((c, j) => ({ playerId: ids[j]!, raw: raw(c) })), rules), i + 1, true));
  if (draft) all.push(mk(draft.flatMap((r, j) => (r ? [flip7Entry(ids[j]!, r)] : [])), rounds.length + 1, false));
  return { ...g, rounds: all };
}

const four = [
  { player: ALEX, color: 'red' as const, target: 250 },
  { player: SAM, color: 'blue' as const },
  { player: JORDAN, color: 'green' as const },
  { player: RILEY, color: 'gold' as const },
];

/** The mockup: round 6, Alex plays to 250, Riley is entering. */
export const FLIP7_MID = flip7Game(
  four,
  [
    [40, 35, 'bust', 30],
    ['f7', 20, 40, 25],
    [30, 'bust', 'f7', 28],
    [42, 50, 20, 33],
    [42, 71, 9, 25],
  ],
  [
    { mode: 'number', value: 31, bust: false, flip7: false },
    { mode: 'number', value: null, bust: true, flip7: false },
    { mode: 'number', value: 43, bust: false, flip7: true },
    { mode: 'number', value: 23, bust: false, flip7: false },
  ],
);

/** Cards mode, Alex's hand being tapped in. */
export const FLIP7_CARDS = flip7Game(four, [[40, 35, 30, 30]], [{ mode: 'cards', cards: [3, 7, 12], mods: [4], x2: false, bust: false }, null, null, null], {
  settings: { entryMode: 'cards' },
});

const eight = [ALEX, SAM, JORDAN, RILEY, CASEY, MORGAN, CHRISTOPHER, DREW].map((player) => ({ player, color: player.color as PaletteColor }));
/** 8 players at 375×667 (R-2). */
export const FLIP7_EIGHT = flip7Game(eight, [eight.map((_, i) => 20 + i * 3)], null);

/** Finished: Jordan wins on margin (the Results mockup). */
export const FLIP7_DONE = flip7Game(
  four,
  [
    [100, 90, 'f7', 80],
    [100, 60, 80, 'bust'],
    [62, 55, 89, 101],
  ],
  null,
);

/** Alex and Sam tied on 212 (+12), Jordan 185: the FR-11 AC-4 example. */
export const FLIP7_TIE = flip7Game(
  [four[0]!, four[1]!, four[2]!].map((p) => ({ ...p, target: 200 })),
  [
    [112, 112, 85],
    [100, 100, 100],
  ],
  null,
);

/** Alex leads Sam after round 1 (for the lead-change crown). */
export const FLIP7_LEAD = flip7Game([four[0]!, four[1]!].map((p) => ({ ...p, target: 200 })), [[100, 90]], null);

/** 12 Days of Flipmas (FR-8 AC-10): Alex's hand being tapped in. */
export const FLIP7_FLIPMAS = flip7Game(four, [[40, 35, 30, 30]], [{ mode: 'cards', cards: [3, 7, 12], mods: [4], x2: false, bust: false }, null, null, null], {
  settings: { edition: 'flipmas' },
});

/** A finished Flipmas game, for the Flipmas tag in Results and History. */
export const FLIP7_FLIPMAS_DONE = flip7Game(
  four,
  [
    [100, 90, 'f7', 80],
    [100, 60, 80, 'bust'],
    [62, 55, 89, 101],
  ],
  null,
  { settings: { edition: 'flipmas' } },
);

/** Everyone to 200, close to it after 4 rounds: Alex 180, Sam 170, Jordan 160, Riley 150 (FR-8 AC-12). */
export const FLIP7_NEAR = flip7Game(
  four.map((p) => ({ ...p, target: 200 })),
  [
    [45, 40, 40, 30],
    [45, 45, 40, 40],
    [45, 40, 40, 40],
    [45, 45, 40, 40],
  ],
  null,
);

/** 8 players, Alex's cards taking him past 200 (screenshots of the pill lines). */
export const FLIP7_NEAR_EIGHT = flip7Game(
  eight.map((p) => ({ ...p, target: 200 })),
  [eight.map((_, i) => 180 - i * 6)],
  [{ mode: 'cards', cards: [10, 11], mods: [], x2: false, bust: false }, null, { mode: 'cards', cards: [12], mods: [], x2: false, bust: false }, { mode: 'number', value: null, bust: true, flip7: false }, null, null, null, null],
);

/** 6 players, one round in (the two-column grid, FR-8 AC-14). */
export const FLIP7_SIX = flip7Game(eight.slice(0, 6).map((p) => ({ ...p, target: 200 })), [[40, 35, 30, 45, 20, 25]], null);

/** 3 players, one round in (one column, no scrolling). */
export const FLIP7_THREE = flip7Game([four[0]!, four[1]!, four[2]!].map((p) => ({ ...p, target: 200 })), [[40, 35, 30]], null);

/** 3 players, Alex about to pass 200. */
export const FLIP7_THREE_NEAR = flip7Game(
  [four[0]!, four[1]!, four[2]!].map((p) => ({ ...p, target: 200 })),
  [[100, 90, 80], [80, 70, 75]],
  [{ mode: 'cards', cards: [10, 11], mods: [], x2: false, bust: false }, null, null],
);

// With a Vengeance (FR-8 AC-15, AC-16).
const three = [four[0]!, four[1]!, four[2]!].map((p) => ({ ...p, target: 200 }));
/** Standard Vengeance, 3 players, round 2; Alex's hand: 13, Lucky 13, the Zero… with ÷2 and −4. */
export const VENG_THREE = flip7Game(three, [[40, 30, 20]], [{ mode: 'cards', cards: [13, 5], mods: [], x2: false, bust: false, lucky13: true, divideBy2: true, minus: [4] }, null, null], {
  settings: { edition: 'vengeance', brutal: false },
});
/** Brutal, 3 players: Sam has gone negative (−5). */
export const VENG_BRUTAL_THREE = flip7Game(three, [[60, -10, 30], [50, 5, 40]], null, { settings: { edition: 'vengeance', brutal: true } });
/** Brutal, 8 players, round 2, one negative total. */
export const VENG_BRUTAL_EIGHT = flip7Game(
  eight.map((p) => ({ ...p, target: 200 })),
  [eight.map((_, i) => (i === 3 ? -12 : 30 + i * 4))],
  [{ mode: 'cards', cards: [2, 9, 13], mods: [], x2: false, bust: false, minus: [6] }, null, null, null, null, null, null, null],
  { settings: { edition: 'vengeance', brutal: true } },
);
/** A finished Brutal game: Alex reaches 210. */
export const VENG_BRUTAL_DONE = flip7Game(
  three,
  [
    [100, 40, -5],
    [110, 30, 20],
  ],
  null,
  { settings: { edition: 'vengeance', brutal: true } },
);

/** Flipmas with 2 and 8 players, for the card selector layout (FR-8 AC-10). */
export const FLIP7_FLIPMAS_TWO = flip7Game([four[0]!, four[1]!].map((p) => ({ ...p, target: 200 })), [[100, 90]], null, { settings: { edition: 'flipmas' } });
export const FLIP7_FLIPMAS_EIGHT = flip7Game(eight, [eight.map((_, i) => 20 + i * 3)], null, { settings: { edition: 'flipmas' } });

// No keypad (2026-12-26): past rounds entered with cards, next to an old typed round (Sam's 31).
const pair = [four[0]!, four[1]!].map((p) => ({ ...p, target: 200 }));
const cardsRaw = (extra: Partial<Extract<Flip7Raw, { mode: 'cards' }>>): Flip7Raw => ({ mode: 'cards', cards: [], mods: [], x2: false, bust: false, ...extra });
/** Classic: round 1 Alex 2×(3+7+12) + 4 = 48 by cards; Sam typed 31. */
export const PAST_CLASSIC = flip7Game(pair, [[cardsRaw({ cards: [3, 7, 12], mods: [4], x2: true }), 31]], null, { settings: { edition: 'classic' } });
/** Flipmas: round 1 Alex (2+5) + 6 + Gift 10 = 23; Sam typed 31. */
export const PAST_FLIPMAS = flip7Game(pair, [[cardsRaw({ cards: [2, 5], mods: [6], giftCard: true }), 31]], null, { settings: { edition: 'flipmas' } });
/** Vengeance Brutal: round 1 Alex flips 7 (1–7, ÷2, −4) and gives Sam −15; Sam typed 31 → 16. */
export const PAST_BRUTAL = flip7Game(
  pair,
  [[cardsRaw({ cards: [1, 2, 3, 4, 5, 6, 7], divideBy2: true, minus: [4], flip7Choice: { type: 'penalty', targetPlayerId: SAM.id } }), 31]],
  null,
  { settings: { edition: 'vengeance', brutal: true } },
);

// Projected totals (FR-8 AC-17, 2026-12-27): mid-round games, some players entered and some not.
const c7 = (extra: Partial<Extract<Flip7Raw, { mode: 'cards' }>>): Flip7Raw => ({ mode: 'cards', cards: [], mods: [], x2: false, bust: false, ...extra });
/** 2 players: Alex 138 → 169 with this round (1+8+10+12); Sam 122, nothing entered. */
export const PROJ_TWO = flip7Game(
  pair,
  [
    [70, 60],
    [68, 62],
  ],
  [c7({ cards: [1, 8, 10, 12] }), null],
  { settings: { edition: 'classic' } },
);
/** 8 players, round 2. Drew's round is 3 digits: 2×(6+…+12) + 15 = 141. Jordan, Casey and Christopher have nothing entered. */
export const PROJ_EIGHT = flip7Game(
  eight,
  [[55, 48, 62, 40, 70, 33, 90, 150]],
  [c7({ cards: [3, 7] }), c7({ cards: [4], bust: true }), null, c7({ cards: [5, 9, 12], mods: [4] }), null, c7({ cards: [2] }), null, c7({ cards: [6, 7, 8, 9, 10, 11, 12], x2: true })],
  { settings: { edition: 'classic' } },
);
/** Brutal, 2 players: Sam flips 7 and gives Alex −15; Alex 5 → −7 (3 − 15). */
export const PROJ_BRUTAL = flip7Game(
  pair,
  [[5, 40]],
  [c7({ cards: [3] }), c7({ cards: [1, 2, 3, 4, 5, 6, 7], flip7Choice: { type: 'penalty', targetPlayerId: ALEX.id } })],
  { settings: { edition: 'vengeance', brutal: true } },
);

// One-column pills (2026-12-27): marked and unmarked pills, 1- to 3-digit totals, Brutal negatives.
/** 2 players, classic. Alex 4 → 145 (a 3-digit round: 2×(6+…+12) + 15 = 141); Sam 9, nothing entered. */
export const PILL_MIX_TWO = flip7Game(pair, [[4, 9]], [c7({ cards: [6, 7, 8, 9, 10, 11, 12], x2: true }), null], { settings: { edition: 'classic' } });
/** 3 players, Brutal. Alex −12 → −4 (a +8); Sam 7, busts (unmarked); Jordan 120 → 131 (+11). */
export const PILL_MIX_THREE = flip7Game(three, [[-12, 7, 120]], [c7({ cards: [8] }), c7({ bust: true }), c7({ cards: [11] })], {
  settings: { edition: 'vengeance', brutal: true },
});

/** 2 players, Brutal: Christopher Alexander (a long name) −120 → −131, beside the "1st" badge; Alex 7. */
export const PILL_LONG_NAME = flip7Game(
  [{ player: CHRISTOPHER, color: 'pink' as const, target: 200 }, pair[0]!],
  [[-120, 7]],
  [c7({ cards: [11], minus: [11, 10] }), null],
  { settings: { edition: 'vengeance', brutal: true } },
);

// Brutal choice at Confirm round (FR-8 AC-16, 2026-12-27): a pending Flip 7 with a live standings preview.
/** 3 players to 200: Alex flips 7 (1–7, pending), Sam busts, Jordan 5. Banked: Alex 110, Sam −5, Jordan 70. */
export const CHOICE_THREE = flip7Game(three, [[60, -10, 30], [50, 5, 40]], [c7({ cards: [1, 2, 3, 4, 5, 6, 7] }), c7({ bust: true }), c7({ cards: [5] })], {
  settings: { edition: 'vengeance', brutal: true },
});
/**
 * 8 players to 200, everyone entered. Alex flips 7 (1–7, pending: 150 → 178). Sam 185 + 15 = 200 reaches the
 * target, so with no −15 for Sam the game ends and Sam wins. Projected: Sam 200, Jordan 173, Casey 162,
 * Morgan 144, Riley 120 (bust), Christopher 106, Drew −11.
 */
export const CHOICE_EIGHT = flip7Game(
  eight.map((p) => ({ ...p, target: 200 })),
  [[150, 185, 170, 120, 160, 140, 100, -12]],
  [c7({ cards: [1, 2, 3, 4, 5, 6, 7] }), c7({ cards: [5, 10] }), c7({ cards: [3] }), c7({ bust: true }), c7({ cards: [2] }), c7({ cards: [4] }), c7({ cards: [6] }), c7({ cards: [1] })],
  { settings: { edition: 'vengeance', brutal: true } },
);
/** Two Flip 7s in one round: Alex and Jordan, both pending. */
export const CHOICE_TWO_FLIPS = flip7Game(three, [[60, -10, 30]], [c7({ cards: [1, 2, 3, 4, 5, 6, 7] }), c7({ cards: [4] }), c7({ cards: [0, 2, 4, 6, 8, 10, 12] })], {
  settings: { edition: 'vengeance', brutal: true },
});

/** Finished Results screens for 2 and 8 players (FR-12 AC-3, 2027-01-02): Alex wins; Drew wins. */
export const RESULTS_TWO = flip7Game(four.slice(0, 2), [
  [100, 80],
  [110, 70],
  [50, 60],
], null);
export const RESULTS_EIGHT = flip7Game(eight, [eight.map(() => 100), eight.map((_, i) => 50 + i * 10)], null);
