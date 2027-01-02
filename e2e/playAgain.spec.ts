import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers/app';
import { NOW } from './fixtures/matches';
import { RILEY, SAM } from './fixtures/players';
import { FLIP7_FLIPMAS_DONE } from './fixtures/flip7';
import { BLITZ_DONE, BLITZ_TIE } from './fixtures/dutchBlitz';
import { TTR_END } from './fixtures/ticketToRide';
import { PARCHEESI_DONE } from './fixtures/parcheesi';
import { MONOPOLY_SHARED } from './fixtures/monopoly';
import { COLOR_HEX } from '../src/domain/colors';
import type { PlayerColor } from '../src/domain/types';

/**
 * FR-12 AC-3, FR-3 AC-6: Change setup (the old Play again) finalizes, then opens setup pre-filled
 * from that game. Play again (2027-01-02) starts the next game at once, the next player first.
 */

type Fixture = typeof PARCHEESI_DONE & { rounds?: unknown[]; turnLogs?: unknown[] };
type Row = { name: string; color: string; target: string | null; sub: string };

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** The setup lineup, in order: name, pill color, target and the "Goes first" line. */
async function lineup(page: Page): Promise<Row[]> {
  await expect(page.getByRole('button', { name: / options$/ }).first()).toBeVisible();
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('button[aria-label$=" options"]')].map((b) => {
      const name = b.getAttribute('aria-label')!.replace(/ options$/, '');
      const pill = b.firstElementChild as HTMLElement;
      const target = document.querySelector<HTMLInputElement>(`input[aria-label="${name} target"]`);
      return { name, color: getComputedStyle(pill).backgroundColor, target: target ? target.value : null, sub: pill.innerText.split('\n').slice(1).join(' ') };
    }),
  );
}

/** The game that was just started: its settings and seats, in seat order. */
async function started(page: Page) {
  await expect(page).toHaveURL(/#\/play\/[^/]+$/);
  return page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const all = <T,>(store: string) =>
      new Promise<T[]>((r) => {
        const q = dbh.transaction(store).objectStore(store).getAll();
        q.onsuccess = () => r(q.result);
      });
    const matches = await all<{ id: string; status: string; settings: Record<string, unknown> }>('matches');
    const mps = await all<{ matchId: string; playerId: string; seatOrder: number; color: string; target: number | null }>('matchPlayers');
    const m = matches.find((x) => x.status === 'inProgress')!;
    const finished = matches.filter((x) => x.status === 'finished').length;
    const seats = mps.filter((mp) => mp.matchId === m.id).sort((a, b) => a.seatOrder - b.seatOrder).map(({ playerId, color, target }) => ({ playerId, color, target }));
    return { settings: m.settings, seats, finished, inProgress: matches.filter((x) => x.status === 'inProgress').length };
  });
}

const cases: { game: string; key: string; fixture: Fixture; heading: string }[] = [
  { game: 'Flip 7 (Flipmas, a handicap)', key: 'flip7', fixture: FLIP7_FLIPMAS_DONE as Fixture, heading: 'Flip 7 setup' },
  { game: 'Dutch Blitz (a handicap)', key: 'dutchBlitz', fixture: BLITZ_DONE as Fixture, heading: 'Dutch Blitz setup' },
  { game: 'Ticket to Ride (train colors)', key: 'ticketToRide', fixture: TTR_END as Fixture, heading: 'Ticket to Ride setup' },
  { game: 'Parcheesi (pawn colors)', key: 'parcheesi', fixture: PARCHEESI_DONE as Fixture, heading: 'Parcheesi setup' },
  { game: 'Monopoly (after a shared win)', key: 'monopoly', fixture: MONOPOLY_SHARED as Fixture, heading: 'Monopoly setup' },
];

for (const c of cases) {
  test(`Change setup: ${c.game} — same players, order, first player, colors and settings`, async ({ page }) => {
    const m = c.fixture.matches[0]!;
    await openApp(page, `#/play/${m.id}/results`, c.fixture);
    await page.getByRole('button', { name: 'Change setup' }).click();
    await expect(page.getByRole('heading', { name: c.heading })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/new/${c.key}\\?from=${m.id}$`));

    const seats = [...c.fixture.matchPlayers].sort((a, b) => a.seatOrder - b.seatOrder);
    const name = (id: string) => c.fixture.players.find((p) => p.id === id)!.name;
    const rows = await lineup(page);
    expect(rows.map((r) => r.name)).toEqual(seats.map((s) => name(s.playerId)));
    expect(rows.map((r) => r.color)).toEqual(seats.map((s) => rgb(COLOR_HEX[s.color as PlayerColor])));
    expect(rows[0]!.sub).toContain('Goes first'.replace('Goes', c.key === 'dutchBlitz' ? 'Deals' : 'Goes'));
    if (c.key === 'flip7' || c.key === 'dutchBlitz') expect(rows.map((r) => r.target)).toEqual(seats.map((s) => String(s.target ?? (c.key === 'flip7' ? 200 : 75))));
    if (c.key === 'flip7') await expect(page.getByRole('radio', { name: '12 Days of Flipmas' })).toHaveAttribute('aria-checked', 'true');

    // Start works right away; the new game matches, and the old one was finalized.
    await page.getByRole('button', { name: 'Start game' }).click();
    const s = await started(page);
    expect(s.finished).toBe(1);
    expect(s.seats.map((x) => x.playerId)).toEqual(seats.map((x) => x.playerId));
    expect(s.seats.map((x) => x.color)).toEqual(seats.map((x) => x.color));
    if (c.key === 'flip7') expect(s.settings).toEqual({ edition: 'flipmas' });
    if (c.key === 'flip7' || c.key === 'dutchBlitz') expect(s.seats.map((x) => x.target)).toEqual(seats.map((x) => x.target ?? (c.key === 'flip7' ? 200 : 75)));
  });
}

test('a player can be reordered before Start, and the new order is used', async ({ page }) => {
  const m = PARCHEESI_DONE.matches[0]!;
  await openApp(page, `#/play/${m.id}/results`, PARCHEESI_DONE);
  await page.getByRole('button', { name: 'Change setup' }).click();
  expect((await lineup(page)).map((r) => r.name)).toEqual(['Alex', 'Sam', 'Jordan', 'Riley']);
  // Keyboard drag: Riley up one place.
  const grip = page.getByRole('button', { name: 'Drag Riley to reorder' });
  await grip.focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(150);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await lineup(page)).map((r) => r.name)).toEqual(['Alex', 'Sam', 'Riley', 'Jordan']);
  await page.getByRole('button', { name: 'Start game' }).click();
  const s = await started(page);
  const ids = Object.fromEntries(PARCHEESI_DONE.players.map((p) => [p.id, p.name]));
  expect(s.seats.map((x) => ids[x.playerId])).toEqual(['Alex', 'Sam', 'Riley', 'Jordan']);
});

test('a deleted player is skipped, and a guest is reused', async ({ page }) => {
  const m = PARCHEESI_DONE.matches[0]!;
  const seed = {
    ...PARCHEESI_DONE,
    players: PARCHEESI_DONE.players.map((p) =>
      p.id === SAM.id ? { ...p, deletedAt: NOW - 60_000 } : p.id === RILEY.id ? { ...p, isGuest: true, hideFromStats: true } : p,
    ),
  };
  await openApp(page, `#/play/${m.id}/results`, seed);
  await page.getByRole('button', { name: 'Change setup' }).click();
  expect((await lineup(page)).map((r) => r.name)).toEqual(['Alex', 'Jordan', 'Riley']);
  await page.getByRole('button', { name: 'Start game' }).click();
  const s = await started(page);
  expect(s.seats.map((x) => x.playerId)).toContain(RILEY.id); // the same guest profile, not a new one
  const guests = await page.evaluate(async () => {
    const req = indexedDB.open('game-score-tracker');
    const dbh: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const q = dbh.transaction('players').objectStore('players').getAll();
    const ps: { isGuest: boolean }[] = await new Promise((r) => (q.onsuccess = () => r(q.result)));
    return ps.filter((p) => p.isGuest).length;
  });
  expect(guests).toBe(1);
});

test('backing out of the pre-filled setup creates no game; the finished game is in History', async ({ page }) => {
  const m = PARCHEESI_DONE.matches[0]!;
  await openApp(page, `#/play/${m.id}/results`, PARCHEESI_DONE);
  await page.getByRole('button', { name: 'Change setup' }).click();
  await expect(page.getByRole('heading', { name: 'Parcheesi setup' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Game Night' })).toBeVisible(); // Home
  await expect(page.getByText('In progress')).toHaveCount(0);
  await page.goto('./#/history');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Riley won · 4 players')).toBeVisible();
});

test('Play again is unavailable until a tie is settled, then P starts it from the keyboard', async ({ page }) => {
  const m = BLITZ_TIE.matches[0]!;
  await openApp(page, `#/play/${m.id}/results`, BLITZ_TIE);
  const tie = page.getByRole('dialog', { name: "It's a tie" });
  await expect(tie).toBeVisible();
  await tie.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeDisabled();
  await page.keyboard.press('p'); // not while the tie is open
  await expect(page).toHaveURL(/\/results$/);
  await page.getByRole('button', { name: 'Settle the tie' }).click();
  await tie.getByRole('button', { name: 'Shared win' }).click();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeEnabled();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' }).getByText('Play again (finalizes this game first)')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  // P is Play again: the next game starts at once.
  const s = await started(page);
  expect(s.finished).toBe(1);
});

for (const c of cases) {
  test(`Play again: ${c.game} — starts at once, same seats and options, the next player first`, async ({ page }) => {
    const m = c.fixture.matches[0]!;
    await openApp(page, `#/play/${m.id}/results`, c.fixture);
    await page.getByRole('button', { name: 'Play again' }).click();
    const s = await started(page);
    expect(s.finished).toBe(1);
    expect(s.inProgress).toBe(1);
    const seats = [...c.fixture.matchPlayers].sort((a, b) => a.seatOrder - b.seatOrder);
    const next = [...seats.slice(1), seats[0]!];
    expect(s.seats.map((x) => x.playerId)).toEqual(next.map((x) => x.playerId));
    expect(s.seats.map((x) => x.color)).toEqual(next.map((x) => x.color));
    if (c.key === 'flip7') expect(s.settings).toEqual({ edition: 'flipmas' });
    if (c.key === 'flip7' || c.key === 'dutchBlitz') expect(s.seats.map((x) => x.target)).toEqual(next.map((x) => x.target ?? (c.key === 'flip7' ? 200 : 75)));
  });
}

test('Done finalizes and goes Home; the three buttons fit without wrapping', async ({ page }) => {
  const m = PARCHEESI_DONE.matches[0]!;
  await openApp(page, `#/play/${m.id}/results`, PARCHEESI_DONE);
  for (const name of ['Play again', 'Change setup', 'Done']) {
    const b = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Game Night' })).toBeVisible();
  await page.goto('./#/history');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
});
