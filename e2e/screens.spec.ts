import { expect, test, type Page } from '@playwright/test';
import { holdOn } from './helpers/hold';
import { expectLayoutClean } from './helpers/noWrap';
import { draws, emptyPoint, isLandscape, seatTable, tableSession } from './fixtures/table';
import { clippedRings } from './helpers/rings';
import { tintContrast } from './helpers/contrast';
import { openApp } from './helpers/app';
import { pickForCards } from './helpers/flip7';
import { CASEY, EIGHT, FOUR, MORGAN } from './fixtures/players';
import { NOW } from './fixtures/matches';
import { MONOPOLY_EIGHT, MONOPOLY_MID, MONOPOLY_SHARED } from './fixtures/monopoly';
import { BLITZ_DONE, BLITZ_EIGHT, BLITZ_HANDICAP, BLITZ_MID, BLITZ_TIE } from './fixtures/dutchBlitz';
import { FLIP7_FLIPMAS_EIGHT, FLIP7_FLIPMAS_TWO, FLIP7_LEAD, PAST_CLASSIC, PROJ_BRUTAL, PROJ_EIGHT, PROJ_TWO, CHOICE_THREE, CHOICE_EIGHT } from './fixtures/flip7';
import { PILL_MIX_THREE, PILL_MIX_TWO, VENG_BRUTAL_EIGHT, VENG_THREE, RESULTS_EIGHT, RESULTS_TWO } from './fixtures/flip7';
import { FLIP7_CARDS, FLIP7_FLIPMAS, FLIP7_FLIPMAS_DONE, FLIP7_NEAR, FLIP7_NEAR_EIGHT, FLIP7_THREE, FLIP7_THREE_NEAR, FLIP7_DONE, FLIP7_EIGHT, FLIP7_MID, FLIP7_TIE } from './fixtures/flip7';
import { TTR_END, TTR_FINAL_ROUND, TTR_FIVE, TTR_MID, TTR_TIE } from './fixtures/ticketToRide';
import { STATS_FLIP7, STATS_HISTORY } from './fixtures/stats';
import { IPAD_FILE } from './fixtures/merge';
import { ct, DECKS, NEAR_CAP, NUMBERS, RAINBOW, TINY } from './fixtures/decks';
import { autoDeck, comboDeck, effectsDeck, m31Deck, outDeck, resolveDeck, rulesDeck, rulesSession } from './fixtures/rulesTable';
import { layoutsFor } from '../src/domain/decks/seating';
import { DECK_GAME_ID, DECK_GAMES } from './fixtures/deckGames';
import type { RulesAction } from '../src/domain/decks/rules/engine';
import type { TableAction } from '../src/domain/decks/table';
import { HISTORY, merge, PARCHEESI_DONE, PARCHEESI_MID, PARCHEESI_PAUSED, RECENT } from './fixtures/parcheesi';

/**
 * Every screen × every NFR-7 project. Screenshots land in screenshots/<project>/
 * (uploaded as a CI artifact) and are reviewed before each merge.
 */
type Screen = {
  name: string;
  hash: string;
  ready: string;
  seed?: Parameters<typeof openApp>[2];
  /** Optional interaction after load, before the screenshot. */
  act?: (page: import('@playwright/test').Page) => Promise<void>;
};

const SCREENS: Screen[] = [
  { name: 'home-empty', hash: '#/', ready: 'Game Night' },
  { name: 'history-empty', hash: '#/history', ready: 'History' },
  { name: 'stats-empty', hash: '#/stats', ready: 'Stats' },
  { name: 'players-empty', hash: '#/players', ready: 'Players' },
  { name: 'players-4', hash: '#/players', ready: 'Players', seed: { players: FOUR } },
  { name: 'players-8', hash: '#/players', ready: 'Players', seed: { players: EIGHT } },
  // FR-2 AC-5: the Frequent / A–Z switch, with game history so the order means something.
  { name: 'players-frequent', hash: '#/players', ready: 'Players', seed: STATS_HISTORY },
  {
    name: 'player-new',
    hash: '#/players',
    ready: 'Players',
    seed: { players: FOUR },
    act: async (page) => {
      await page.getByRole('button', { name: 'Add player' }).click();
      await page.getByRole('dialog', { name: 'New player' }).waitFor();
    },
  },
  {
    name: 'player-edit',
    hash: '#/players',
    ready: 'Players',
    seed: { players: EIGHT },
    act: async (page) => {
      await page.getByRole('button', { name: /Morgan/ }).click();
      await page.getByRole('dialog', { name: 'Edit player' }).waitFor();
    },
  },
  {
    // FR-2 AC-4: the Other… sheet, with a skin-tone emoji entered.
    name: 'player-other-emoji',
    hash: '#/players',
    ready: 'Players',
    seed: { players: EIGHT },
    act: async (page) => {
      await page.getByRole('button', { name: /Morgan/ }).click();
      await page.getByRole('button', { name: 'Other…' }).click();
      await page.getByRole('dialog', { name: 'Other emoji' }).getByRole('textbox', { name: 'Emoji' }).fill('👍🏽');
    },
  },
  {
    name: 'player-delete-confirm',
    hash: '#/players',
    ready: 'Players',
    seed: { players: FOUR },
    act: async (page) => {
      await page.getByRole('button', { name: /Riley/ }).click();
      await page.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').waitFor();
    },
  },
  { name: 'home-in-progress', hash: '#/', ready: 'Game Night', seed: PARCHEESI_MID },
  { name: 'home-full', hash: '#/', ready: 'Game Night', seed: merge(PARCHEESI_PAUSED, ...RECENT) },
  { name: 'home-recent-only', hash: '#/', ready: 'Game Night', seed: merge(...RECENT) },
  {
    name: 'parcheesi-paused',
    hash: `#/play/${PARCHEESI_PAUSED.matches[0]!.id}`,
    ready: 'Parcheesi',
    seed: PARCHEESI_PAUSED,
  },
  {
    name: 'parcheesi-cancel',
    hash: `#/play/${PARCHEESI_MID.matches[0]!.id}`,
    ready: 'Parcheesi',
    seed: PARCHEESI_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByRole('alertdialog', { name: 'Cancel this game?' }).waitFor();
    },
  },
  { name: 'game-picker', hash: '#/new', ready: 'Choose a game' },
  { name: 'history-all', hash: '#/history', ready: 'History', seed: HISTORY },
  {
    name: 'stats-all',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-parcheesi',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Parcheesi' }).click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-flip7',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Flip 7' }).click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  // FR-14 AC-8 to AC-12: the Flip 7 tabs' sections.
  {
    name: 'stats-flip7-sections',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_FLIP7,
    act: async (page) => {
      await page.getByRole('tab', { name: /^Flip 7 ?\d*$/ }).click();
      await page.locator('[data-stat="cardsPerRound"]').getByRole('button').click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-vengeance',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_FLIP7,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Flip 7: Vengeance' }).click();
      await page.locator('[data-stat="nemesis"]').getByRole('button').click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-dutchBlitz',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Dutch Blitz' }).click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-ticketToRide',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Ticket to Ride' }).click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-monopoly',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('tab', { name: 'Monopoly' }).click();
      await page.getByRole('img', { name: 'Win percentage over time' }).waitFor();
    },
  },
  {
    name: 'stats-h2h-pick',
    hash: '#/stats',
    ready: 'Stats',
    seed: STATS_HISTORY,
    act: async (page) => {
      await page.getByRole('button', { name: /^Change / }).first().click();
      await page.getByRole('dialog', { name: 'Choose a player' }).waitFor();
    },
  },
  { name: 'players-stats', hash: '#/players', ready: 'Players', seed: STATS_HISTORY },
  { name: 'ttr-mid', hash: `#/play/${TTR_MID.matches[0]!.id}`, ready: 'Ticket to Ride', seed: TTR_MID },
  { name: 'ttr-final-round', hash: `#/play/${TTR_FINAL_ROUND.matches[0]!.id}`, ready: 'Ticket to Ride', seed: TTR_FINAL_ROUND },
  { name: 'ttr-five', hash: `#/play/${TTR_FIVE.matches[0]!.id}`, ready: 'Ticket to Ride', seed: TTR_FIVE },
  {
    name: 'ttr-turn-log',
    hash: `#/play/${TTR_MID.matches[0]!.id}`,
    ready: 'Ticket to Ride',
    seed: TTR_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Turn log' }).click();
      await page.getByRole('dialog', { name: 'Turn log' }).waitFor();
    },
  },
  {
    name: 'ttr-turn-edit',
    hash: `#/play/${TTR_MID.matches[0]!.id}`,
    ready: 'Ticket to Ride',
    seed: TTR_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Turn log' }).click();
      await page.getByRole('button', { name: /^Turn 3:/ }).click();
    },
  },
  { name: 'ttr-end', hash: `#/play/${TTR_END.matches[0]!.id}/final`, ready: 'Final scoring', seed: TTR_END },
  {
    name: 'ttr-add-ticket',
    hash: `#/play/${TTR_END.matches[0]!.id}/final`,
    ready: 'Final scoring',
    seed: TTR_END,
    act: async (page) => {
      // FR-7 AC-6: several tickets entered back to back, the next one being typed.
      const d = page.getByRole('dialog', { name: 'Add ticket' });
      await page.getByRole('button', { name: 'Add ticket' }).click();
      for (const [v, ok] of [['12', true], ['7', true], ['9', false]] as const) {
        for (const c of v) await d.getByRole('button', { name: c, exact: true }).click();
        await d.getByRole('button', { name: ok ? `Completed +${v}` : `Failed −${v}` }).click();
      }
      await d.getByRole('button', { name: '1', exact: true }).click();
      await d.getByRole('button', { name: '3', exact: true }).click();
    },
  },
  {
    name: 'ttr-tie',
    hash: `#/play/${TTR_TIE.matches[0]!.id}/results`,
    ready: 'Tied for first',
    seed: TTR_TIE,
    act: async (page) => {
      await page.getByRole('dialog', { name: "It's a tie" }).waitFor();
    },
  },
  { name: 'flip7-mid', hash: `#/play/${FLIP7_MID.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_MID },
  { name: 'flip7-cards', hash: `#/play/${FLIP7_CARDS.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_CARDS },
  {
    // FR-8 AC-13: number cards 12→0.
    name: 'flip7-cards-desc',
    hash: `#/play/${FLIP7_CARDS.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_CARDS,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('button', { name: 'Cards 0 to 12. Tap to show 12 to 0.' }).click();
    },
  },
  {
    // Several modifiers selected: each shows the ring and ✓ (FR-8 AC-2).
    name: 'flip7-modifiers',
    hash: `#/play/${FLIP7_CARDS.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_CARDS,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      for (const m of ['+2', '+10', '×2']) await page.getByRole('button', { name: m, exact: true }).click();
    },
  },
  // FR-8 AC-10/13: the special Zero and the Flipmas grid, both orders, 2 and 8 players.
  {
    name: 'cards-classic-2-asc',
    hash: `#/play/${FLIP7_LEAD.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_LEAD,
    act: async (page) => {
      await pickForCards(page, 'Alex');
    },
  },
  {
    name: 'cards-classic-2-desc',
    hash: `#/play/${FLIP7_LEAD.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_LEAD,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('button', { name: 'Cards 0 to 12. Tap to show 12 to 0.' }).click();
    },
  },
  {
    name: 'cards-classic-8-asc',
    hash: `#/play/${FLIP7_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_EIGHT,
    act: async (page) => {
      await pickForCards(page, 'Alex');
    },
  },
  {
    name: 'cards-classic-8-desc',
    hash: `#/play/${FLIP7_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_EIGHT,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('button', { name: 'Cards 0 to 12. Tap to show 12 to 0.' }).click();
    },
  },
  {
    name: 'cards-flipmas-2-asc',
    hash: `#/play/${FLIP7_FLIPMAS_TWO.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_FLIPMAS_TWO,
    act: async (page) => {
      await pickForCards(page, 'Alex');
    },
  },
  {
    name: 'cards-flipmas-2-desc',
    hash: `#/play/${FLIP7_FLIPMAS_TWO.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_FLIPMAS_TWO,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('button', { name: 'Cards 0 to 12. Tap to show 12 to 0.' }).click();
    },
  },
  {
    name: 'cards-flipmas-8-asc',
    hash: `#/play/${FLIP7_FLIPMAS_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_FLIPMAS_EIGHT,
    act: async (page) => {
      await pickForCards(page, 'Alex');
    },
  },
  {
    name: 'cards-flipmas-8-desc',
    hash: `#/play/${FLIP7_FLIPMAS_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_FLIPMAS_EIGHT,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('button', { name: 'Cards 0 to 12. Tap to show 12 to 0.' }).click();
    },
  },
  { name: 'flip7-eight', hash: `#/play/${FLIP7_EIGHT.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_EIGHT },
  // FR-8 AC-14: 3 players (one column, no scrolling), and with Alex past 200.
  { name: 'flip7-three', hash: `#/play/${FLIP7_THREE.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_THREE },
  { name: 'flip7-three-near', hash: `#/play/${FLIP7_THREE_NEAR.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_THREE_NEAR },
  // FR-21 (2026-12-31): custom decks.
  { name: 'decks-list', hash: '#/decks', ready: 'Decks', seed: DECKS },
  { name: 'deck-editor', hash: `#/decks/${NUMBERS.id}/edit`, ready: 'Edit deck', seed: DECKS },
  // FR-21 AC-5a (M21): every deck palette color, and the label sheet's 24-color grid.
  { name: 'deck-palette', hash: `#/decks/${RAINBOW.id}/edit`, ready: 'Edit deck', seed: { decks: [RAINBOW] } },
  {
    name: 'deck-label-sheet',
    hash: `#/decks/${RAINBOW.id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [RAINBOW] },
    act: (page: Page) => page.getByRole('button', { name: 'Edit card Wild' }).first().click(),
  },
  {
    name: 'deck-new-card',
    hash: `#/decks/${NUMBERS.id}/edit`,
    ready: 'Edit deck',
    seed: DECKS,
    act: (page: Page) => page.getByRole('button', { name: 'Add card' }).click(),
  },
  {
    name: 'deck-add-range',
    hash: `#/decks/${NUMBERS.id}/edit`,
    ready: 'Edit deck',
    seed: DECKS,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Add range' }).click();
      const r = page.getByRole('dialog', { name: 'Add range' });
      await r.getByLabel('From', { exact: true }).fill('2');
      await r.getByLabel('To', { exact: true }).fill('10');
      await r.getByLabel('Step').fill('2');
      await r.getByLabel('Prefix').fill('+');
      await r.getByRole('radio', { name: 'Cycle colors' }).click();
    },
  },
  { name: 'deck-cap-reached', hash: `#/decks/${NEAR_CAP.id}/edit`, ready: 'Edit deck', seed: { decks: [{ ...NEAR_CAP, cards: [...NEAR_CAP.cards, { id: 'cap6', label: 'Wild', color: 'purple' as const, count: 5 }] }] } },
  { name: 'solo-fresh', hash: '#/decks/preset:standard52/play', ready: 'Standard 52' },
  {
    name: 'solo-mid',
    hash: `#/decks/${NUMBERS.id}/play`,
    ready: 'Numbers and symbols',
    seed: DECKS,
    act: async (page: Page) => {
      for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Flip the top card' }).click();
    },
  },
  {
    name: 'solo-empty',
    hash: `#/decks/${TINY.id}/play`,
    ready: 'Tiny',
    seed: DECKS,
    act: async (page: Page) => {
      for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Flip the top card' }).click();
    },
  },
  // FR-21 table (M19): setup, seats, play and the hold ring, with 2, 3 and 4 players.
  {
    name: 'table-setup',
    hash: '#/decks/preset:standard52/table',
    ready: 'Table',
    seed: { players: FOUR },
    act: async (page: Page) => {
      for (const name of ['Alex', 'Sam', 'Riley']) await page.getByRole('button', { name, exact: true }).click();
    },
  },
  ...[2, 3, 4].flatMap((n): Screen[] => [
    { name: `table-seats-${n}`, hash: '#/decks', ready: 'Decks', act: (page: Page) => seatTable(page, tableSession(n, { landscape: isLandscape(page), phase: 'seats' })) },
    { name: `table-play-${n}`, hash: '#/decks', ready: 'Decks', act: (page: Page) => seatTable(page, tableSession(n, { landscape: isLandscape(page), actions: draws(n === 2 ? 6 : 3) })) },
  ]),
  // FR-22 AC-2, AC-3 (M23): the Rules tab off and on, and the card properties sheet per kind.
  { name: 'deck-rules-off', hash: `#/decks/${NUMBERS.id}/edit`, ready: 'Edit deck', seed: DECKS, act: (page: Page) => page.getByRole('radio', { name: 'Rules' }).click() },
  {
    name: 'deck-rules-on',
    hash: `#/decks/${NUMBERS.id}/edit`,
    ready: 'Edit deck',
    seed: DECKS,
    act: async (page: Page) => {
      await page.getByRole('radio', { name: 'Rules' }).click();
      const tab = page.getByTestId('rules-tab');
      for (const name of ['Use rules', 'Duplicate number', 'Round total over N', 'Drawing a card', 'Someone has N numbers', 'Unique numbers bonus', 'Allow manual actions'])
        await tab.getByRole('switch', { name }).click();
      await tab.getByRole('radio', { name: 'Keep a %' }).click();
    },
  },
  ...(['Number', 'Modifier', 'Action'] as const).map(
    (kind): Screen => ({
      name: `card-props-${kind.toLowerCase()}`,
      hash: `#/decks/${NUMBERS.id}/edit`,
      ready: 'Edit deck',
      seed: DECKS,
      act: async (page: Page) => {
        await page.getByRole('button', { name: `Edit card ${kind === 'Modifier' ? '×2' : kind === 'Action' ? 'Wild' : '7'}` }).first().click();
        const sheet = page.getByRole('dialog', { name: 'Edit card' });
        await sheet.getByRole('radio', { name: kind }).click();
        if (kind === 'Action') await sheet.getByRole('radio', { name: 'Make a player draw N' }).click();
        await page.locator(':focus').blur();
        // Show the kind's own fields, at the end of the sheet.
        await sheet.evaluate((d) => d.querySelectorAll('*').forEach((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' && (el.scrollTop = el.scrollHeight)));
      },
    }),
  ),
  // FR-21 AC-20 (M22): Value high to low on NUMBERS (numbers, then −10/+12/×2, then Wild last).
  {
    name: 'table-sorted-3',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [{ ...NUMBERS, handOrder: 'high' as const }] },
    act: (page: Page) => seatTable(page, tableSession(3, { landscape: isLandscape(page), deckId: NUMBERS.id, types: NUMBERS.cards, actions: draws(5) })),
  },
  // FR-22 AC-9 (M26): deck games in Results, History and Stats.
  // FR-12 AC-3 (2027-01-02): Play again, with Change setup and Done under it; 2 and 8 players.
  { name: 'results-2', hash: `#/play/${RESULTS_TWO.matches[0]!.id}/results`, ready: 'Alex wins', seed: RESULTS_TWO },
  { name: 'results-8', hash: `#/play/${RESULTS_EIGHT.matches[0]!.id}/results`, ready: 'Drew wins', seed: RESULTS_EIGHT },
  { name: 'results-deck-game', hash: `#/play/${DECK_GAME_ID}/results`, ready: 'Alex wins', seed: DECK_GAMES },
  { name: 'history-deck-game', hash: `#/history/${DECK_GAME_ID}`, ready: 'Night deck', seed: DECK_GAMES },
  {
    name: 'stats-deck',
    hash: '#/stats',
    ready: 'Stats',
    seed: DECK_GAMES,
    act: async (page: Page) => {
      await page.getByRole('tablist', { name: 'Games' }).getByText('Night deck').click();
      await page.getByText('Night deck records').waitFor();
    },
  },
  // FR-22 AC-8 (M25): the table with rules on. A stacked synthetic deck, built with the real engine.
  ...[2, 3, 4].flatMap((n): Screen[] => {
    const d = rulesDeck({ allowManual: true });
    const order = ['n3', 'n5', 'n7', 'sh', 'x2', 'n6', 'p3', 'n1', 'n2', 'n4', 'n6', 'n2'];
    const drawN = (ids: string[], k: number): RulesAction[] => Array.from({ length: k * ids.length }, (_, i) => ({ type: 'draw', by: ids[i % ids.length]! }));
    const stayAll = (ids: string[]): RulesAction[] => ids.map((by) => ({ type: 'stay', by }));
    return [
      { name: `table-rules-${n}`, hash: '#/decks', ready: 'Decks', seed: { decks: [d] }, act: (page: Page) => seatTable(page, rulesSession(n, d, { landscape: isLandscape(page), order, actions: (ids) => drawN(ids, n === 2 ? 3 : 2) })) },
      {
        name: `table-round-result-${n}`,
        hash: '#/decks',
        ready: 'Decks',
        seed: { decks: [d] },
        act: (page: Page) => seatTable(page, rulesSession(n, d, { landscape: isLandscape(page), order, actions: (ids) => [...drawN(ids, 2), ...stayAll(ids), { type: 'endRound' }] })),
      },
    ];
  }),
  {
    name: 'table-rules-bust',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [rulesDeck()] },
    act: (page: Page) =>
      seatTable(page, rulesSession(3, rulesDeck(), { landscape: isLandscape(page), order: ['n5', 'n2', 'n3', 'n5'], actions: (ids) => [0, 1, 2, 0].map((i) => ({ type: 'draw', by: ids[i]! })) })),
  },
  {
    name: 'table-rules-target',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [rulesDeck()] },
    act: (page: Page) => seatTable(page, rulesSession(3, rulesDeck(), { landscape: isLandscape(page), order: ['d2'], actions: (ids) => [{ type: 'draw', by: ids[0]! }] })),
  },
  ...([false, true] as const).map((manual): Screen => {
    const d = rulesDeck({ allowManual: manual, turns: 'untilStay' });
    return {
      name: manual ? 'table-rules-lifted-manual' : 'table-rules-lifted',
      hash: '#/decks',
      ready: 'Decks',
      seed: { decks: [d] },
      act: async (page: Page) => {
        await seatTable(page, rulesSession(4, d, { landscape: isLandscape(page), order: ['n3', 'kk'], actions: (ids) => [{ type: 'draw', by: ids[0]! }, { type: 'draw', by: ids[0]! }] }));
        await page.locator('[data-area="Ann"] [data-deck-card]').filter({ hasText: 'Kick' }).click();
      },
    };
  }),
  // 2026-12-31: Steal, All or nothing, Discard all, number-valued actions, and more table layouts.
  {
    name: 'table-steal-target',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [effectsDeck({ stealShields: false })] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, effectsDeck({ stealShields: false }), {
          landscape: isLandscape(page),
          order: ['n2', 'sh', 'n6', 'n1', 'n4', 'st'],
          actions: (ids) => [...[0, 1, 2, 0, 1, 2].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })), { type: 'choose', by: ids[2]!, player: ids[1]! }],
        }),
      ),
  },
  {
    name: 'table-effects',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [effectsDeck()] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, effectsDeck(), {
          landscape: isLandscape(page),
          order: ['an', 'n3', 's5', 'n2'],
          actions: (ids) => [
            { type: 'draw', by: ids[0]! },
            { type: 'draw', by: ids[1]! },
            { type: 'draw', by: ids[2]! },
            { type: 'choose', by: ids[2]!, player: ids[0]! },
          ],
        }),
      ),
  },
  // 2026-12-31: the Resolving slot, at Swap's "Tap their card" step, in each player count's default layout.
  ...[2, 3, 4].map(
    (n): Screen => ({
      name: `table-resolving-${n}`,
      hash: '#/decks',
      ready: 'Decks',
      seed: { decks: [resolveDeck()] },
      act: (page: Page) =>
        seatTable(
          page,
          rulesSession(n, resolveDeck(), {
            landscape: isLandscape(page),
            // Each player draws a number; then Ann draws Swap and picks Bo.
            order: [...['n2', 'n5', 'n6', 'n1'].slice(0, n), 'sw'],
            actions: (ids) => [
              ...[...ids.keys(), 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
              { type: 'choose', by: ids[0]!, player: ids[1]! },
            ],
          }),
        ),
    }),
  ),
  // 2026-12-31: Swap between any two players: each step in the Resolving slot, and the one-way move.
  ...(
    [
      ['table-swap-1', 0],
      ['table-swap-2', 1],
      ['table-swap-3', 2],
      ['table-swap-4', 3],
    ] as const
  ).map(
    ([name, upTo]): Screen => ({
      name,
      hash: '#/decks',
      ready: 'Decks',
      seed: { decks: [resolveDeck()] },
      act: async (page: Page) => {
        await seatTable(
          page,
          rulesSession(3, resolveDeck(), {
            landscape: isLandscape(page),
            order: ['n2', 'n5', 'n6', 'sw'],
            actions: (ids) => [0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
          }),
        );
        const area = (n: string) => page.locator(`[data-area="${n}"]`);
        const hand = (n: string) => area(n).getByRole('group', { name: `${n}'s hand` }).locator('[data-deck-card]');
        if (upTo >= 1) await holdOn(page.getByRole('button', { name: 'Bo: Hold to swap' }));
        if (upTo >= 2) await hand('Bo').filter({ hasText: '5' }).click();
        if (upTo >= 3) await holdOn(page.getByRole('button', { name: 'Christopher: Hold to swap' }));
        await page.mouse.move(0, 0);
      },
    }),
  ),
  {
    name: 'table-swap-one-way',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [resolveDeck()] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, resolveDeck(), {
          landscape: isLandscape(page),
          order: ['n2', 'sw'],
          actions: (ids) => [0, 1].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
        }),
      ),
  },
  {
    name: 'card-props-target-swap',
    hash: `#/decks/${NUMBERS.id}/edit`,
    ready: 'Edit deck',
    seed: DECKS,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Edit card Wild' }).first().click();
      const sheet = page.getByRole('dialog', { name: 'Edit card' });
      await sheet.getByRole('radio', { name: 'Action' }).click();
      await sheet.getByRole('radio', { name: 'Swap a card with a player' }).click();
      await page.locator(':focus').blur();
      await sheet.evaluate((d) => d.querySelectorAll('*').forEach((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' && (el.scrollTop = el.scrollHeight)));
    },
  },
  // 2026-12-31: modifiers that go to other players, and cards that can target out players.
  {
    name: 'card-props-goes-to',
    hash: `#/decks/${NUMBERS.id}/edit`,
    ready: 'Edit deck',
    seed: DECKS,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Edit card ×2' }).first().click();
      const sheet = page.getByRole('dialog', { name: 'Edit card' });
      await sheet.getByRole('radio', { name: 'Modifier' }).click();
      await sheet.getByRole('radiogroup', { name: 'Goes to' }).getByRole('radio', { name: 'Another player' }).click();
      await page.locator(':focus').blur();
      await sheet.evaluate((d) => d.querySelectorAll('*').forEach((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' && (el.scrollTop = el.scrollHeight)));
    },
  },
  {
    name: 'card-props-out-toggle',
    hash: `#/decks/${outDeck().id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [outDeck({ outTargets: 'perCard' })] },
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Edit card SwO' }).first().click();
      const sheet = page.getByRole('dialog', { name: 'Edit card' });
      await page.locator(':focus').blur();
      await sheet.evaluate((d) => d.querySelectorAll('*').forEach((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' && (el.scrollTop = el.scrollHeight)));
    },
  },
  {
    name: 'deck-rules-out-targets',
    hash: `#/decks/${outDeck().id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [outDeck({ outTargets: 'perCard' })] },
    act: async (page: Page) => {
      await page.getByRole('radio', { name: /^Rules/ }).click();
      await page.getByRole('radiogroup', { name: 'Cards can target out players' }).scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'table-modifier-resolving',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [outDeck()] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, outDeck(), {
          landscape: isLandscape(page),
          order: ['n2', 'n7', 'n3', 'm5'],
          actions: (ids) => [0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
        }),
      ),
  },
  {
    name: 'table-out-target',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [outDeck({ outTargets: 'all' })] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, outDeck({ outTargets: 'all' }), {
          landscape: isLandscape(page),
          // Bo stays on 5 and 7; Ann then draws Swap: Bo (Out) and Christopher are both targets.
          order: ['n5', 'n5', 'n6', 'n2', 'n7', 'n1', 'n3', 'n4', 'sw'],
          actions: (ids) => [
            ...[0, 1, 2, 0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
            { type: 'stay', by: ids[1]! },
            { type: 'draw', by: ids[2]! },
            { type: 'draw', by: ids[0]! },
          ],
        }),
      ),
  },
  // M30 (2026-12-31): combo cards, Bonus points and hold to pick a player.
  {
    name: 'card-props-steps',
    hash: `#/decks/${comboDeck().id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [comboDeck()] },
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Edit card Trio' }).first().click();
      const sheet = page.getByRole('dialog', { name: 'Edit card' });
      await page.locator(':focus').blur();
      await sheet.locator('[data-steps]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    },
  },
  {
    name: 'card-props-step-target',
    hash: `#/decks/${comboDeck().id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [comboDeck()] },
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Edit card Trio' }).first().click();
      const sheet = page.getByRole('dialog', { name: 'Edit card' });
      await page.locator(':focus').blur();
      await sheet.getByRole('button', { name: 'Step 3: −3 bonus · Same as step 2' }).click();
      await sheet.getByRole('radiogroup', { name: 'Step 3 target' }).evaluate((el) => el.scrollIntoView({ block: 'end' }));
    },
  },
  {
    name: 'table-combo-step',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [comboDeck()] },
    act: (page: Page) =>
      seatTable(page, rulesSession(3, comboDeck(), { landscape: isLandscape(page), order: ['c3', 'n1', 'n2'], actions: (ids) => [{ type: 'draw', by: ids[0]! }] })),
  },
  {
    name: 'table-bonus-note',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [comboDeck()] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, comboDeck(), {
          landscape: isLandscape(page),
          order: ['n4', 'n1', 'n2', 'bo'],
          actions: (ids) => [...ids, ids[0]!].map((id): RulesAction => ({ type: 'draw', by: id })),
        }),
      ),
  },
  {
    name: 'table-hold-pick',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [comboDeck()] },
    act: async (page: Page) => {
      await seatTable(page, rulesSession(3, comboDeck(), { landscape: isLandscape(page), order: ['c3', 'n1', 'n2'], actions: (ids) => [{ type: 'draw', by: ids[0]! }] }));
      // Mid-hold on Bo: the ring shows under the finger; not let go, so nothing is picked.
      const bo = page.getByRole('button', { name: 'Bo: Hold to put out' });
      const b = (await bo.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height - 30);
      await page.mouse.down();
      await page.waitForTimeout(350);
    },
  },
  // M31 (2026-12-31): the bonus choice, a header with Shields and long names, and a bust note with negatives.
  {
    name: 'table-bonus-choice',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [m31Deck({ bonus: { n: 3, x: 10 }, bonusTo: 'choice' })] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, m31Deck({ bonus: { n: 3, x: 10 }, bonusTo: 'choice' }), {
          landscape: isLandscape(page),
          order: ['n1', 'n2', 'n4', 'n5', 'n2', 'n6', 'n3'],
          actions: (ids) => [0, 1, 2, 0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
        }),
      ),
  },
  ...[3, 4].map(
    (n): Screen => ({
      name: `table-shields-${n}`,
      hash: '#/decks',
      ready: 'Decks',
      seed: { decks: [m31Deck()] },
      act: (page: Page) => {
        const s = rulesSession(n, m31Deck(), {
          landscape: isLandscape(page),
          order: ['sh', 'n2', 'n3', 'n4', 'sh', 'n5', 'n6', 'n7'],
          actions: (ids) => [...ids, ...ids].slice(0, n + 1).map((id): RulesAction => ({ type: 'draw', by: id })),
        });
        const names = ['Maximiliana', 'Bartholomew', 'Christopher', 'Evangelina'];
        return seatTable(page, { ...s, players: s.players.map((p, i) => ({ ...p, name: names[i]! })) });
      },
    }),
  ),
  {
    name: 'table-bust-target',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [m31Deck({ negOnBust: true })] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, m31Deck({ negOnBust: true }), {
          landscape: isLandscape(page),
          order: ['n4', 'n1', 'n2', 'n5', 'n1', 'n6', 'g5'],
          actions: (ids) => [0, 1, 2, 0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
        }),
      ),
  },
  {
    name: 'table-bust-negative',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [m31Deck({ negOnBust: true })] },
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(3, m31Deck({ negOnBust: true }), {
          landscape: isLandscape(page),
          order: ['n4', 'n1', 'n2', 'm5', 'n3', 'n5', 'n4'],
          actions: (ids) => [0, 1, 2, 0, 1, 2, 0].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
        }),
      ),
  },
  // 2027-01-02 (M33): active, waiting, out (blue) and busted (red, faded cards) areas.
  {
    name: 'table-tint-4',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [rulesDeck()] },
    // Ann 1, Bo 2, Christopher 3, Dee 4, Ann 5, Bo 6; Christopher stays; Dee draws another 4 (bust).
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(4, rulesDeck(), {
          landscape: isLandscape(page),
          order: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n4'],
          actions: (ids) => [
            ...[0, 1, 2, 3, 0, 1].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
            { type: 'stay', by: ids[2]! },
            { type: 'draw', by: ids[3]! },
          ],
        }),
      ),
  },
  ...(['out', 'bust'] as const).map((tone) => ({
    name: `table-tint-ends-${tone}`,
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [rulesDeck()] },
    // Short ends. Out: Ann 2, Bo 3, Ann stays. Bust: Ann 2, Bo 3, Ann draws another 2.
    act: (page: Page) =>
      seatTable(
        page,
        rulesSession(2, rulesDeck(), {
          landscape: isLandscape(page),
          layout: 'ends',
          order: ['n2', 'n3', 'n2'],
          actions: (ids) => [
            ...[0, 1].map((i): RulesAction => ({ type: 'draw', by: ids[i]! })),
            tone === 'out' ? ({ type: 'stay', by: ids[0]! } as RulesAction) : ({ type: 'draw', by: ids[0]! } as RulesAction),
          ],
        }),
      ),
  })),
  // 2027-01-02 (M38): delete games: History's select mode, its confirm, and the Undo toast.
  {
    name: 'history-select',
    hash: '#/history',
    ready: 'History',
    seed: HISTORY,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await page.getByRole('checkbox').nth(0).click();
      await page.getByRole('checkbox').nth(2).click();
    },
  },
  {
    name: 'history-delete-confirm',
    hash: '#/history',
    ready: 'History',
    seed: HISTORY,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await page.getByRole('button', { name: 'Select all' }).click();
      await page.getByRole('button', { name: 'Delete (5)' }).click();
    },
  },
  {
    name: 'history-deleted-toast',
    hash: `#/history/${HISTORY.matches[3]!.id}`,
    ready: 'Parcheesi',
    seed: HISTORY,
    act: async (page: Page) => {
      await page.getByRole('button', { name: 'Delete game' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await page.locator('[data-toast]').waitFor();
    },
  },
  // 2027-01-02 (M37): Layout debug (Settings › Advanced): outlined areas and the on-screen log.
  {
    name: 'settings-advanced',
    hash: '#/settings',
    ready: 'Settings',
    act: async (page: Page) => {
      await page.getByRole('switch', { name: 'Layout debug' }).click();
      await page.getByRole('heading', { name: 'Advanced' }).scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'table-layout-debug',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [rulesDeck()] },
    act: async (page: Page) => {
      await page.evaluate(() => localStorage.setItem('game-night:layout-debug', '1'));
      await seatTable(
        page,
        rulesSession(3, rulesDeck(), { landscape: isLandscape(page), order: ['n1', 'n2', 'n3', 'd2', 'n5', 'n6'], actions: (ids) => ids.map((p): RulesAction => ({ type: 'draw', by: p })) }),
      );
      // Ann draws D2 and picks Bo, who takes two: the areas log their switches and resizes.
      const ann = page.locator('[data-area="Ann"]');
      const p = await emptyPoint(ann);
      await page.mouse.click(p.x, p.y);
      await holdOn(page.getByRole('button', { name: 'Bo: Hold to make draw 2' }));
      const bo = await emptyPoint(page.locator('[data-area="Bo"]'));
      for (let i = 0; i < 2; i++) {
        await page.waitForTimeout(550);
        await page.mouse.click(bo.x, bo.y);
      }
      await page.locator('[data-layout-debug]').waitFor();
      await page.waitForTimeout(300);
    },
  },
  // 2027-01-02 (M36): tap to take a Draw 2, and the regret tracker's chips, in every layout.
  // 2027-01-02 (M39): auto-resolve. Ann's Steal has one valid card (Bo's only 5): the slot shows it
  // for about 1.5 s. Everyone after Bo has stayed, so Bo is the only player to steal from.
  ...[2, 3, 4].flatMap((n) =>
    layoutsFor(n).map(
      (id): Screen => ({
        name: `table-auto-${n}-${id}`,
        hash: '#/decks',
        ready: 'Decks',
        seed: { decks: [autoDeck()] },
        act: async (page: Page) => {
          await seatTable(
            page,
            rulesSession(n, autoDeck(), {
              landscape: isLandscape(page),
              layout: id,
              order: ['n2', 'n5', 'st'],
              actions: (ids) => [{ type: 'draw', by: ids[0]! }, { type: 'draw', by: ids[1]! }, ...ids.slice(2).map((p): RulesAction => ({ type: 'stay', by: p }))],
            }),
          );
          const ann = page.locator('[data-area="Ann"]');
          const p = await emptyPoint(ann);
          await page.mouse.click(p.x, p.y);
          await ann.locator('[data-resolving-step]').filter({ hasText: "Bo's 5" }).waitFor();
        },
      }),
    ),
  ),
  {
    name: 'table-use-blocked',
    hash: '#/decks',
    ready: 'Decks',
    seed: { decks: [autoDeck()] },
    act: async (page: Page) => {
      await seatTable(page, rulesSession(2, autoDeck(), { landscape: isLandscape(page), order: ['sk'], actions: (ids) => [{ type: 'draw', by: ids[0]! }, { type: 'stay', by: ids[1]! }] }));
      await page.locator('[data-area="Ann"]').getByRole('group').locator('[data-deck-card]').filter({ hasText: 'Nab' }).click();
      await page.locator('[data-use-blocked]').waitFor();
    },
  },
  ...[2, 3, 4].flatMap((n) =>
    layoutsFor(n).flatMap((id): Screen[] => [
      {
        name: `table-tap-draw-${n}-${id}`,
        hash: '#/decks',
        ready: 'Decks',
        seed: { decks: [rulesDeck()] },
        // Everyone draws a number; Ann draws D2 and picks Bo, who has 2 to take.
        act: (page: Page) =>
          seatTable(
            page,
            rulesSession(n, rulesDeck(), {
              landscape: isLandscape(page),
              layout: id,
              waitTaps: true,
              order: [...['n1', 'n2', 'n3', 'n4'].slice(0, n), 'd2', 'n5', 'n6'],
              actions: (ids) => [...ids.map((p): RulesAction => ({ type: 'draw', by: p })), { type: 'draw', by: ids[0]! }, { type: 'choose', by: ids[0]!, player: ids[1]! }],
            }),
          ),
      },
      {
        name: `table-verdicts-${n}-${id}`,
        hash: '#/decks',
        ready: 'Decks',
        seed: { decks: [rulesDeck()] },
        // 3–4 players: Ann stays before a 5 (Regret); Christopher stays before a second 3 (Good call).
        // 2 players: Ann stays before a second 1 (Good call); Bo stays last, and Bo's first draw of
        // round 2 is a 4 (Regret, Last round).
        act: (page: Page) =>
          seatTable(
            page,
            rulesSession(n, rulesDeck(), {
              landscape: isLandscape(page),
              layout: id,
              order: n === 2 ? ['n1', 'n2', 'n1', 'n4'] : [...['n1', 'n2', 'n3', 'n4'].slice(0, n), 'n5', 'n3'],
              actions: (ids): RulesAction[] => [
                ...ids.map((p): RulesAction => ({ type: 'draw', by: p })),
                ...(n === 2
                  ? ([
                      { type: 'stay', by: ids[0]! },
                      { type: 'draw', by: ids[1]! },
                      { type: 'stay', by: ids[1]! },
                      { type: 'endRound' },
                      { type: 'setStarter', id: ids[1]! },
                      { type: 'nextRound' },
                      { type: 'draw', by: ids[1]! },
                    ] as RulesAction[])
                  : ([
                      { type: 'stay', by: ids[0]! },
                      { type: 'draw', by: ids[1]! },
                      { type: 'stay', by: ids[2]! },
                      { type: 'draw', by: ids[n === 4 ? 3 : 1]! },
                    ] as RulesAction[])),
              ],
            }),
          ),
      },
    ]),
  ),
  // 2026-12-31: the end-of-round box with the Starts chip, in every layout.
  ...[2, 3, 4].flatMap((n) =>
    layoutsFor(n).map(
      (id): Screen => ({
        name: `table-round-end-${n}-${id}`,
        hash: '#/decks',
        ready: 'Decks',
        seed: { decks: [outDeck()] },
        act: (page: Page) =>
          seatTable(
            page,
            rulesSession(n, outDeck(), {
              landscape: isLandscape(page),
              layout: id,
              order: ['n1', 'n2', 'n3', 'n4'],
              actions: (ids) => [...ids.map((p): RulesAction => ({ type: 'draw', by: p })), ...ids.map((p): RulesAction => ({ type: 'stay', by: p }))],
            }),
          ),
      }),
    ),
  ),
  {
    name: 'deck-rules-aon-warning',
    hash: `#/decks/${effectsDeck().id}/edit`,
    ready: 'Edit deck',
    seed: { decks: [effectsDeck({ bonus: null })] },
    act: (page: Page) => page.getByRole('radio', { name: /^Rules/ }).click(),
  },
  ...(['numbered', 'aon'] as const).map(
    (k): Screen => ({
      name: `card-props-${k}`,
      hash: `#/decks/${NUMBERS.id}/edit`,
      ready: 'Edit deck',
      seed: DECKS,
      act: async (page: Page) => {
        await page.getByRole('button', { name: 'Edit card Wild' }).first().click();
        const sheet = page.getByRole('dialog', { name: 'Edit card' });
        await sheet.getByRole('radio', { name: 'Action' }).click();
        if (k === 'aon') await sheet.getByRole('radio', { name: 'All or nothing' }).click();
        else {
          await sheet.getByRole('radio', { name: 'Discard all' }).click();
          await sheet.getByRole('radio', { name: 'Number cards only' }).click();
          await sheet.getByRole('switch', { name: 'Also counts as a number' }).click();
          await sheet.getByRole('textbox', { name: /Number value/ }).fill('12');
        }
        await page.locator(':focus').blur();
        await sheet.evaluate((d) => d.querySelectorAll('*').forEach((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' && (el.scrollTop = el.scrollHeight)));
      },
    }),
  ),
  ...[2, 3, 4].flatMap((n) =>
    layoutsFor(n).flatMap((id): Screen[] => {
      const d = rulesDeck();
      return [
        { name: `table-seats-${n}-${id}`, hash: '#/decks', ready: 'Decks', act: (page: Page) => seatTable(page, tableSession(n, { landscape: isLandscape(page), phase: 'seats', layout: id })) },
        {
          name: `table-layout-${n}-${id}`,
          hash: '#/decks',
          ready: 'Decks',
          seed: { decks: [d] },
          act: (page: Page) =>
            seatTable(
              page,
              rulesSession(n, d, {
                landscape: isLandscape(page),
                layout: id,
                order: ['n3', 'n5', 'n7', 'sh', 'x2', 'n6', 'p3', 'n1', 'n2'],
                actions: (ids) => Array.from({ length: 2 * ids.length }, (_, i): RulesAction => ({ type: 'draw', by: ids[i % ids.length]! })),
              }),
            ),
        },
      ];
    }),
  ),
  {
    name: 'table-hold-ring',
    hash: '#/decks',
    ready: 'Decks',
    act: async (page: Page) => {
      await seatTable(page, tableSession(3, { landscape: isLandscape(page), actions: draws(1) }));
      const p = await emptyPoint(page.locator('[data-area="Ann"]'));
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.locator('[data-hold-ring]').waitFor();
      await page.waitForTimeout(150);
    },
  },
  // FR-21 table (M20): lifted card, deck menu, deal targets, the dealt note, end of round, reshuffle.
  ...[2, 3, 4].flatMap((n): Screen[] => {
    const seated = (page: Page, actions = draws(2)) => seatTable(page, tableSession(n, { landscape: isLandscape(page), actions }));
    const deck = (page: Page) => page.getByRole('button', { name: 'Deck', exact: true }).click();
    return [
      { name: `table-lifted-${n}`, hash: '#/decks', ready: 'Decks', act: async (page: Page) => (await seated(page), await page.locator('[data-area="Ann"] [data-deck-card]').first().click()) },
      { name: `table-menu-${n}`, hash: '#/decks', ready: 'Decks', act: async (page: Page) => (await seated(page), await deck(page)) },
      {
        name: `table-deal-targets-${n}`,
        hash: '#/decks',
        ready: 'Decks',
        act: async (page: Page) => (await seated(page), await deck(page), await page.getByRole('button', { name: 'Deal 2' }).click()),
      },
      {
        name: `table-dealt-note-${n}`,
        hash: '#/decks',
        ready: 'Decks',
        act: async (page: Page) => {
          await seated(page);
          await deck(page);
          await page.getByRole('button', { name: 'Deal 2' }).click();
          await holdOn(page.getByRole('button', { name: 'Bo: Hold to deal 2' }));
          await page.waitForTimeout(400);
        },
      },
      {
        name: `table-end-round-${n}`,
        hash: '#/decks',
        ready: 'Decks',
        act: (page: Page) => seated(page, (ids) => [...draws(2)(ids), ...ids.map((by): TableAction => ({ type: 'goOut', by }))]),
      },
    ];
  }),
  {
    name: 'table-reshuffled',
    hash: '#/decks',
    ready: 'Decks',
    act: async (page: Page) => {
      const types = [ct('1', 'red'), ct('2', 'blue'), ct('3', 'green')];
      await seatTable(page, tableSession(3, { landscape: isLandscape(page), types, actions: (ids) => [...draws(1)(ids), { type: 'discard', by: ids[0]!, card: `${types[0]!.id}#0` }] }));
      // Ann's hand may hold any of the three; discard whatever she has, then draw from the empty deck.
      const card = page.locator('[data-area="Ann"] [data-deck-card]').first();
      if (await card.count()) {
        await card.click();
        await page.getByRole('button', { name: 'Discard' }).click();
      }
      const p = await emptyPoint(page.locator('[data-area="Ann"]'));
      await page.mouse.click(p.x, p.y);
      await page.getByText('Reshuffled').first().waitFor();
    },
  },
  // One-column pills (2026-12-27): name and chip on the left, badge and total on the right.
  { name: 'pill-mix-two', hash: `#/play/${PILL_MIX_TWO.matches[0]!.id}`, ready: 'Flip 7', seed: PILL_MIX_TWO },
  { name: 'pill-mix-three', hash: `#/play/${PILL_MIX_THREE.matches[0]!.id}`, ready: 'Flip 7', seed: PILL_MIX_THREE },
  // FR-8 AC-18 (2026-12-27): Transfer a hand, with 2, 4 and 8 players.
  ...([
    ['transfer-two', PROJ_TWO],
    ['transfer-four', FLIP7_CARDS],
    ['transfer-eight', PROJ_EIGHT],
  ] as const).map(([name, seed]) => ({
    name,
    hash: `#/play/${seed.matches[0]!.id}`,
    ready: 'Flip 7',
    seed,
    act: async (page: Page) => {
      await pickForCards(page, 'Alex');
      await page.getByRole('group', { name: "Alex's cards" }).getByRole('button', { name: 'Transfer hand' }).click();
      await page.getByRole('dialog', { name: "Transfer Alex's hand" }).waitFor();
    },
  })),
  // Selection rings, unclipped: the top pill selected (2, 3 and 8 players), the choice sheet's first option.
  ...([
    ['ring-top-two', PROJ_TWO],
    ['ring-top-three', CHOICE_THREE],
    ['ring-top-eight', FLIP7_EIGHT],
  ] as const).map(([name, seed]) => ({ name, hash: `#/play/${seed.matches[0]!.id}`, ready: 'Flip 7', seed, act: (page: Page) => pickForCards(page, 'Alex') })),
  {
    name: 'ring-choice-first',
    hash: `#/play/${CHOICE_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: CHOICE_EIGHT,
    act: async (page) => {
      await page.getByRole('button', { name: 'Confirm round' }).click();
      await page.getByRole('dialog', { name: 'Alex flipped 7!' }).getByRole('button', { name: '+15 Alex', exact: true }).click();
    },
  },
  // FR-8 AC-16 (2026-12-27): the Brutal choice at Confirm round, with live standings.
  {
    name: 'choice-three',
    hash: `#/play/${CHOICE_THREE.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: CHOICE_THREE,
    act: async (page) => {
      await page.getByRole('button', { name: 'Confirm round' }).click();
      await page.getByRole('dialog', { name: 'Alex flipped 7!' }).getByRole('button', { name: '−15 Jordan', exact: true }).click();
    },
  },
  {
    name: 'choice-eight',
    hash: `#/play/${CHOICE_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: CHOICE_EIGHT,
    act: async (page) => {
      await page.getByRole('button', { name: 'Confirm round' }).click();
      await page.getByRole('dialog', { name: 'Alex flipped 7!' }).getByRole('button', { name: '−15 Sam', exact: true }).click();
    },
  },
  {
    name: 'choice-eight-more',
    hash: `#/play/${CHOICE_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: CHOICE_EIGHT,
    act: async (page) => {
      await page.getByRole('button', { name: 'Confirm round' }).click();
      const sheet = page.getByRole('dialog', { name: 'Alex flipped 7!' });
      await sheet.getByRole('button', { name: 'More players…' }).click();
      await sheet.getByRole('button', { name: '−15 Christopher Alexander', exact: true }).click();
    },
  },
  { name: 'choice-pending', hash: `#/play/${CHOICE_EIGHT.matches[0]!.id}`, ready: 'Flip 7', seed: CHOICE_EIGHT },
  // FR-8 AC-17 (2026-12-27): projected totals mid-round, some players entered and some not.
  { name: 'proj-two', hash: `#/play/${PROJ_TWO.matches[0]!.id}`, ready: 'Flip 7', seed: PROJ_TWO },
  { name: 'proj-eight', hash: `#/play/${PROJ_EIGHT.matches[0]!.id}`, ready: 'Flip 7', seed: PROJ_EIGHT },
  { name: 'proj-three', hash: `#/play/${CHOICE_THREE.matches[0]!.id}`, ready: 'Flip 7', seed: CHOICE_THREE },
  { name: 'proj-brutal', hash: `#/play/${PROJ_BRUTAL.matches[0]!.id}`, ready: 'Flip 7', seed: PROJ_BRUTAL },
  // No keypad (2026-12-26): the Rounds editor on the card selector, with 2 and 8 players.
  {
    name: 'rounds-editor-two',
    hash: `#/play/${PAST_CLASSIC.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: PAST_CLASSIC,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 1', exact: true }).click();
      await page.getByRole('dialog', { name: 'Edit round 1' }).getByRole('group', { name: "Alex's cards" }).waitFor();
    },
  },
  {
    name: 'rounds-editor-two-typed',
    hash: `#/play/${PAST_CLASSIC.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: PAST_CLASSIC,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 1', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Edit round 1' });
      await sheet.getByRole('button', { name: /^Sam/ }).click();
      await sheet.getByRole('group', { name: "Sam's typed score" }).waitFor();
    },
  },
  {
    name: 'rounds-editor-eight',
    hash: `#/play/${FLIP7_EIGHT.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_EIGHT,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 1', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Edit round 1' });
      await sheet.getByRole('button', { name: 'Re-enter with cards' }).click();
      await sheet.getByRole('button', { name: 'Card 7', exact: true }).click();
    },
  },
  {
    // FR-20 AC-6: the ? overlay.
    name: 'shortcuts-overlay',
    hash: `#/play/${FLIP7_MID.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_MID,
    act: async (page) => {
      await page.keyboard.press('?');
      await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
    },
  },
  {
    // 12 Days of Flipmas: the 7-button modifier row, with the Gift Card and two modifiers selected (FR-8 AC-10).
    name: 'flip7-flipmas',
    hash: `#/play/${FLIP7_FLIPMAS.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_FLIPMAS,
    act: async (page) => {
      await pickForCards(page, 'Alex');
      for (const m of ['+10', '×2', 'Gift Card +10']) await page.getByRole('button', { name: m, exact: true }).click();
    },
  },
  { name: 'flip7-flipmas-results', hash: `#/play/${FLIP7_FLIPMAS_DONE.matches[0]!.id}/results`, ready: 'Jordan wins', seed: FLIP7_FLIPMAS_DONE },
  {
    name: 'setup-flip7-flipmas',
    hash: '#/new/flip7',
    ready: 'Flip 7 setup',
    seed: { players: FOUR },
    act: async (page) => {
      await page.getByRole('radio', { name: '12 Days of Flipmas' }).click();
    },
  },
  {
    // FR-8 AC-12: live "more to win" with 4 players, Jordan being entered.
    name: 'flip7-more-to-win',
    hash: `#/play/${FLIP7_NEAR.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_NEAR,
    act: async (page) => {
      for (const n of [10, 11]) await page.getByRole('button', { name: `Card ${n}`, exact: true }).click();
      await pickForCards(page, 'Jordan');
      await page.getByRole('button', { name: 'Card 12', exact: true }).click();
    },
  },
  // The same with 8 players (compact rows), one of them busted.
  { name: 'flip7-more-to-win-eight', hash: `#/play/${FLIP7_NEAR_EIGHT.matches[0]!.id}`, ready: 'Flip 7', seed: FLIP7_NEAR_EIGHT },
  // FR-8 AC-15/16: With a Vengeance and Brutal Mode.
  {
    name: 'veng-three',
    hash: `#/play/${VENG_THREE.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: VENG_THREE,
    act: async (page) => {
      await pickForCards(page, 'Alex');
    },
  },
  { name: 'veng-brutal-eight', hash: `#/play/${VENG_BRUTAL_EIGHT.matches[0]!.id}`, ready: 'Flip 7', seed: VENG_BRUTAL_EIGHT },
  {
    name: 'flip7-round-edit',
    hash: `#/play/${FLIP7_MID.matches[0]!.id}`,
    ready: 'Flip 7',
    seed: FLIP7_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 2', exact: true }).click();
      await page.getByRole('dialog', { name: 'Edit round 2' }).waitFor();
    },
  },
  { name: 'flip7-results', hash: `#/play/${FLIP7_DONE.matches[0]!.id}/results`, ready: 'Jordan wins', seed: FLIP7_DONE },
  {
    name: 'flip7-tie',
    hash: `#/play/${FLIP7_TIE.matches[0]!.id}/results`,
    ready: 'Tied for first',
    seed: FLIP7_TIE,
    act: async (page) => {
      await page.getByRole('dialog', { name: "It's a tie" }).waitFor();
    },
  },
  {
    name: 'setup-flip7',
    hash: '#/new/flip7',
    ready: 'Flip 7 setup',
    seed: { players: FOUR },
    act: async (page) => {
      for (const name of ['Alex', 'Sam', 'Jordan']) await page.getByRole('button', { name, exact: true }).click();
    },
  },
  { name: 'blitz-mid', hash: `#/play/${BLITZ_MID.matches[0]!.id}`, ready: 'Dutch Blitz', seed: BLITZ_MID },
  { name: 'blitz-handicap', hash: `#/play/${BLITZ_HANDICAP.matches[0]!.id}`, ready: 'Dutch Blitz', seed: BLITZ_HANDICAP },
  { name: 'blitz-eight', hash: `#/play/${BLITZ_EIGHT.matches[0]!.id}`, ready: 'Dutch Blitz', seed: BLITZ_EIGHT },
  {
    name: 'blitz-rounds',
    hash: `#/play/${BLITZ_MID.matches[0]!.id}`,
    ready: 'Dutch Blitz',
    seed: BLITZ_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('dialog', { name: 'Rounds' }).waitFor();
    },
  },
  {
    name: 'blitz-round-edit',
    hash: `#/play/${BLITZ_MID.matches[0]!.id}`,
    ready: 'Dutch Blitz',
    seed: BLITZ_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'Rounds', exact: true }).click();
      await page.getByRole('button', { name: 'Round 2', exact: true }).click();
      await page.getByRole('dialog', { name: 'Edit round 2' }).waitFor();
    },
  },
  {
    name: 'blitz-results',
    hash: `#/play/${BLITZ_DONE.matches[0]!.id}/results`,
    ready: 'Jordan wins',
    seed: BLITZ_DONE,
  },
  {
    name: 'blitz-tie',
    hash: `#/play/${BLITZ_TIE.matches[0]!.id}/results`,
    ready: 'Tied for first',
    seed: BLITZ_TIE,
    act: async (page) => {
      await page.getByRole('dialog', { name: "It's a tie" }).waitFor();
    },
  },
  {
    name: 'setup-dutch-blitz',
    hash: '#/new/dutchBlitz',
    ready: 'Dutch Blitz setup',
    seed: { players: EIGHT },
    act: async (page) => {
      for (const name of ['Alex', 'Sam', 'Jordan', 'Christopher Alexander']) {
        await page.getByRole('button', { name, exact: true }).click();
      }
      await page.getByRole('textbox', { name: 'Alex target' }).fill('90');
    },
  },
  { name: 'monopoly-mid', hash: `#/play/${MONOPOLY_MID.matches[0]!.id}`, ready: 'Monopoly', seed: MONOPOLY_MID },
  { name: 'monopoly-eight', hash: `#/play/${MONOPOLY_EIGHT.matches[0]!.id}`, ready: 'Monopoly', seed: MONOPOLY_EIGHT },
  {
    name: 'monopoly-net-worth',
    hash: `#/play/${MONOPOLY_MID.matches[0]!.id}`,
    ready: 'Monopoly',
    seed: MONOPOLY_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'End game' }).click();
      for (const d of '1520') await page.getByRole('button', { name: d, exact: true }).click();
      await page.getByRole('button', { name: 'Next player' }).click();
    },
  },
  {
    name: 'monopoly-net-worth-eight',
    hash: `#/play/${MONOPOLY_EIGHT.matches[0]!.id}`,
    ready: 'Monopoly',
    seed: MONOPOLY_EIGHT,
    act: async (page) => {
      await page.getByRole('button', { name: 'End game' }).click();
    },
  },
  {
    name: 'monopoly-rank',
    hash: `#/play/${MONOPOLY_MID.matches[0]!.id}`,
    ready: 'Monopoly',
    seed: MONOPOLY_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'End game' }).click();
      for (const v of ['2400', '2400', '900']) {
        for (const d of v) await page.getByRole('button', { name: d, exact: true }).click();
        await page.getByRole('button', { name: /Next player|Rank players/ }).click();
      }
    },
  },
  {
    name: 'monopoly-tie',
    hash: `#/play/${MONOPOLY_MID.matches[0]!.id}`,
    ready: 'Monopoly',
    seed: MONOPOLY_MID,
    act: async (page) => {
      await page.getByRole('button', { name: 'End game' }).click();
      for (const v of ['2400', '2400', '900']) {
        for (const d of v) await page.getByRole('button', { name: d, exact: true }).click();
        await page.getByRole('button', { name: /Next player|Rank players/ }).click();
      }
      await page.getByRole('button', { name: 'See results' }).click();
      await page.getByRole('dialog', { name: "It's a tie" }).waitFor();
    },
  },
  {
    name: 'monopoly-results-shared',
    hash: `#/play/${MONOPOLY_SHARED.matches[0]!.id}/results`,
    ready: 'Shared win',
    seed: MONOPOLY_SHARED,
  },
  {
    name: 'history-player-filter',
    hash: '#/history',
    ready: 'History',
    seed: HISTORY,
    act: async (page) => {
      await page.getByRole('button', { name: 'All players' }).click();
      await page.getByRole('dialog', { name: 'Filter by player' }).waitFor();
    },
  },
  {
    name: 'history-filtered',
    hash: '#/history',
    ready: 'History',
    seed: HISTORY,
    act: async (page) => {
      await page.getByRole('button', { name: 'All players' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Riley' }).click();
    },
  },
  {
    name: 'match-detail',
    hash: `#/history/${HISTORY.matches[3]!.id}`,
    ready: 'Parcheesi',
    seed: HISTORY,
  },
  {
    name: 'match-edit',
    hash: `#/history/${RECENT[0]!.matches[0]!.id}/edit`,
    ready: 'Edit Parcheesi',
    seed: HISTORY,
  },
  { name: 'settings-new', hash: '#/settings', ready: 'Settings' },
  {
    name: 'merge-preview',
    hash: '#/settings',
    ready: 'Settings',
    seed: merge(...RECENT),
    act: async (page) => {
      await page.getByLabel('File to merge').setInputFiles({ name: 'ipad.backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(IPAD_FILE)) });
      await page.getByRole('dialog', { name: 'Merge preview' }).waitFor();
    },
  },
  {
    name: 'merge-these',
    hash: '#/settings',
    ready: 'Settings',
    seed: merge(...RECENT),
    act: async (page) => {
      await page.getByLabel('File to merge').setInputFiles({ name: 'ipad.backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(IPAD_FILE)) });
      await page.getByRole('dialog', { name: 'Merge preview' }).getByRole('button', { name: 'Merge' }).click();
      await page.getByRole('dialog', { name: 'Merge these?' }).waitFor();
    },
  },
  {
    name: 'merge-players-tool',
    hash: '#/settings',
    ready: 'Settings',
    seed: merge(...RECENT),
    act: async (page) => {
      await page.getByRole('button', { name: 'Merge players' }).click();
      await page.getByRole('dialog', { name: 'Merge players' }).getByRole('radio', { name: 'Alex' }).first().click();
    },
  },
  {
    name: 'settings-backed-up',
    hash: '#/settings',
    ready: 'Settings',
    seed: {
      ...merge(...RECENT),
      settings: [
        {
          id: 'settings', createdAt: NOW, updatedAt: NOW, deletedAt: null, statsMinGames: 5,
          backupReminder: { enabled: true, mode: 'games', everyGames: 10 }, lastBackupAt: NOW - 10 * 24 * 3600_000,
        },
      ],
    },
  },
  {
    name: 'home-backup-banner',
    hash: '#/',
    ready: 'Game Night',
    seed: {
      ...merge(...RECENT),
      settings: [
        {
          id: 'settings', createdAt: NOW, updatedAt: NOW, deletedAt: null, statsMinGames: 5,
          backupReminder: { enabled: true, mode: 'games', everyGames: 2 }, lastBackupAt: null,
        },
      ],
    },
  },
  {
    name: 'setup-parcheesi',
    hash: '#/new/parcheesi',
    ready: 'Parcheesi setup',
    seed: { players: [...FOUR, CASEY, MORGAN] },
    act: async (page) => {
      // Riley's profile is gold, so after three others take pawn colors she keeps gold;
      // Casey (purple) gets the next free pawn color, which shows "Color changed".
      for (const name of ['Alex', 'Sam', 'Casey', 'Riley']) {
        await page.getByRole('button', { name, exact: true }).click();
      }
    },
  },
  {
    name: 'setup-guest',
    hash: '#/new/parcheesi',
    ready: 'Parcheesi setup',
    seed: { players: FOUR },
    act: async (page) => {
      await page.getByRole('button', { name: 'Guest' }).click();
    },
  },
  {
    name: 'setup-player-options',
    hash: '#/new/parcheesi',
    ready: 'Parcheesi setup',
    seed: { players: FOUR },
    act: async (page) => {
      await page.getByRole('button', { name: 'Alex', exact: true }).click();
      await page.getByRole('button', { name: 'Sam', exact: true }).click();
      await page.getByRole('button', { name: 'Sam options' }).click();
    },
  },
  { name: 'parcheesi-mid', hash: `#/play/${PARCHEESI_MID.matches[0]!.id}`, ready: 'Parcheesi', seed: PARCHEESI_MID },
  {
    name: 'parcheesi-results',
    hash: `#/play/${PARCHEESI_DONE.matches[0]!.id}/results`,
    ready: 'Riley wins',
    seed: PARCHEESI_DONE,
  },
];

for (const s of SCREENS) {
  test(s.name, async ({ page }, info) => {
    await openApp(page, s.hash, s.seed);
    await page.getByRole('heading', { name: s.ready, exact: true }).waitFor();
    await s.act?.(page);
    await page.screenshot({ path: `screenshots/${info.project.name}/${s.name}.png`, fullPage: true });
    await expectLayoutClean(page);
    // A selected item's ring is never cut off by its container (2026-12-27).
    expect(await clippedRings(page)).toEqual([]);
    // Text on an out or bust tint passes WCAG AA (2027-01-02).
    expect(await tintContrast(page)).toEqual([]);
  });
}
