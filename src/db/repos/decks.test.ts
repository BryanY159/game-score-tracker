import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScoreDb } from '../schema';
import { createDeck, deleteDeck, getDeck, listDecks, updateDeck } from './decks';
import { createPlayer } from './players';
import { exportAll, restoreAll } from '../../domain/backup/backup';
import { parseBackup } from '../../domain/backup/format';
import { applyMerge, previewMerge } from './merge';
import type { CardType } from '../../domain/decks/types';
import { DEFAULT_RULES } from '../../domain/decks/rules/model';
import { handOrderOf } from '../../domain/decks/handOrder';

let a: ScoreDb;
let b: ScoreDb;
beforeEach(() => {
  a = new ScoreDb(`a-${crypto.randomUUID()}`);
  b = new ScoreDb(`b-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await a.delete();
  await b.delete();
});
const cards = (...ls: [string, number][]): CardType[] => ls.map(([label, count]) => ({ id: crypto.randomUUID(), label, color: 'teal', count }));

describe('decks (FR-21 AC-4, AC-5)', () => {
  it('create, list by name, update, soft delete', async () => {
    const z = await createDeck(a, { name: '  Zeta  deck ', cards: cards(['1', 2]) });
    await createDeck(a, { name: 'alpha', cards: cards(['A', 1]) });
    expect(z.name).toBe('Zeta deck');
    expect((await listDecks(a)).map((d) => d.name)).toEqual(['alpha', 'Zeta deck']);
    const u = await updateDeck(a, z.id, { name: 'Zeta', cards: cards(['1', 3]) }, z.updatedAt);
    expect(u.updatedAt).toBeGreaterThan(z.updatedAt);
    await deleteDeck(a, z.id);
    expect(await getDeck(a, z.id)).toBeNull();
    expect((await a.decks.get(z.id))!.deletedAt).not.toBeNull();
  });
  it('save rules: a name, 1–500 cards, labels of 1–4 characters', async () => {
    await expect(createDeck(a, { name: ' ', cards: cards(['1', 1]) })).rejects.toThrow('Enter a name');
    await expect(createDeck(a, { name: 'x'.repeat(31), cards: cards(['1', 1]) })).rejects.toThrow('30 characters');
    await expect(createDeck(a, { name: 'Empty', cards: cards(['1', 0]) })).rejects.toThrow('at least one card');
    await expect(createDeck(a, { name: 'Big', cards: cards(['1', 99], ['2', 99], ['3', 99], ['4', 99], ['5', 99], ['6', 6]) })).rejects.toThrow('500 cards max');
    await expect(createDeck(a, { name: 'Long', cards: cards(['Wilds', 1]) })).rejects.toThrow('1 to 4 characters');
    // AC-5a: an empty label (or only spaces) can't be saved.
    await expect(createDeck(a, { name: 'Blank', cards: cards(['', 1]) })).rejects.toThrow('Add a label');
    await expect(createDeck(a, { name: 'Blank', cards: cards(['  ', 1]) })).rejects.toThrow('Add a label');
    // Any deck palette color saves; an unknown one doesn't.
    expect((await createDeck(a, { name: 'Cream', cards: [{ id: 'c1', label: '1', color: 'cream', count: 1 }] })).cards[0]!.color).toBe('cream');
    await expect(createDeck(a, { name: 'Bad', cards: [{ id: 'c2', label: '1', color: 'mauve' as never, count: 1 }] })).rejects.toThrow('Pick a color');
    expect((await createDeck(a, { name: 'Zeros kept', cards: cards(['1', 1], ['2', 0]) })).cards.length).toBe(2);
  });
});

describe('decks in backup and merge (FR-15 AC-3, FR-16)', () => {
  it('export and restore round-trip decks, deleted ones included', async () => {
    const d = await createDeck(a, { name: 'Mine', cards: cards(['1', 2]) });
    const gone = await createDeck(a, { name: 'Gone', cards: cards(['2', 1]) });
    await deleteDeck(a, gone.id);
    const file = parseBackup(JSON.stringify(await exportAll(a)));
    expect(file.schemaVersion).toBe(3);
    await restoreAll(b, file);
    expect((await listDecks(b)).map((x) => x.id)).toEqual([d.id]);
    expect(await b.decks.count()).toBe(2);
  });
  it('a schema v1 file (no decks) restores and merges as having none', async () => {
    await createPlayer(a, { name: 'Sam', emoji: '🐢', color: 'blue', hideFromStats: false });
    const v1 = await exportAll(a);
    const old = { ...v1, schemaVersion: 1, tables: { ...v1.tables } } as Record<string, unknown> & { tables: Record<string, unknown> };
    delete old.tables.decks;
    const file = parseBackup(JSON.stringify(old));
    expect(file.tables.decks).toEqual([]);
    await createDeck(b, { name: 'Kept', cards: cards(['1', 1]) });
    const plan = await previewMerge(b, file);
    expect(plan.counts.newDecks).toBe(0);
    await applyMerge(b, file);
    expect((await listDecks(b)).map((x) => x.name)).toEqual(['Kept']);
    await restoreAll(b, file);
    expect(await b.decks.count()).toBe(0);
  });
  it('a v2 file missing decks is damaged', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'game-score-tracker', schemaVersion: 2, exportedAt: 1, tables: { players: [], matches: [], matchPlayers: [], rounds: [], turnLogs: [], settings: [] } }))).toThrow('missing decks');
  });
  it('merge adds new decks, takes newer edits, keeps local newer ones, carries deletes, and is idempotent', async () => {
    const shared = await createDeck(a, { name: 'Shared', cards: cards(['1', 1]) }, 1000);
    const keepMine = await createDeck(a, { name: 'Keep mine', cards: cards(['1', 1]) }, 1000);
    const doomed = await createDeck(a, { name: 'Doomed', cards: cards(['1', 1]) }, 1000);
    await restoreAll(b, await exportAll(a));
    await createDeck(a, { name: 'Brand new', cards: cards(['N', 1]) }, 2000);
    await updateDeck(a, shared.id, { name: 'Shared v2', cards: shared.cards }, 3000);
    await updateDeck(b, keepMine.id, { name: 'Keep mine (iPad)', cards: keepMine.cards }, 5000);
    await updateDeck(a, keepMine.id, { name: 'Keep mine (iPhone)', cards: keepMine.cards }, 4000);
    await deleteDeck(a, doomed.id, 3000);
    const file = await exportAll(a);
    const plan = await previewMerge(b, file);
    expect(plan.counts.newDecks).toBe(1);
    await applyMerge(b, file);
    expect((await listDecks(b)).map((d) => d.name)).toEqual(['Brand new', 'Keep mine (iPad)', 'Shared v2']);
    expect(await getDeck(b, doomed.id)).toBeNull();
    const again = await previewMerge(b, file);
    expect(again.counts.added + again.counts.conflictsTakingIncoming).toBe(0);
  });
});

describe('card kinds, hand order and rules in storage (FR-22, M23)', () => {
  const kinds = (): CardType[] => [
    { id: 'n', label: '7', color: 'teal', count: 3, kind: 'number', points: 12 },
    { id: 'm', label: '×2', color: 'gold', count: 1, kind: 'modifier', mod: { op: 'times', n: 2 } },
    { id: 's', label: 'Sh', color: 'sky', count: 1, kind: 'action', action: { effect: 'shield', when: 'now', target: 'any' } },
  ];
  const rules = { ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points' as const, allowManual: true };
  it('saves and reads back kinds, rules (with allowManual) and hand order; a Shield is stored kept and self-targeted', async () => {
    const d = await createDeck(a, { name: 'Kinds', cards: kinds(), handOrder: 'low', rules });
    const back = (await getDeck(a, d.id))!;
    expect(back.handOrder).toBe('low');
    expect(back.rules).toMatchObject({ useRules: true, bustDuplicate: 'points', allowManual: true });
    expect(back.cards[0]).toMatchObject({ kind: 'number', points: 12 });
    expect(back.cards[2]!.action).toEqual({ effect: 'shield', when: 'keep', target: 'self' });
  });
  it('refuses bad card properties and rules that can never end a round', async () => {
    await expect(createDeck(a, { name: 'Bad', cards: [{ id: 'x', label: '×', color: 'red', count: 1, kind: 'modifier', mod: { op: 'times', n: 9 } }] })).rejects.toThrow('×N is −5 to 5, up to 2 decimals');
    await expect(createDeck(a, { name: 'Stuck', cards: kinds(), rules: { ...DEFAULT_RULES, useRules: true } })).rejects.toThrow('Add a way to bust or end the round');
    // Off rules save whatever they hold.
    expect((await createDeck(a, { name: 'Off', cards: kinds(), rules: { ...DEFAULT_RULES } })).rules!.useRules).toBe(false);
  });
  it('a v3 backup round-trips rules; a v2 file restores with the defaults (Number cards, Draw order, no rules)', async () => {
    const d = await createDeck(a, { name: 'Kinds', cards: kinds(), handOrder: 'high', rules });
    const file = parseBackup(JSON.stringify(await exportAll(a)));
    await restoreAll(b, file);
    expect(await getDeck(b, d.id)).toMatchObject({ handOrder: 'high', rules: { allowManual: true, bustDuplicate: 'points' } });
    const old = { app: 'game-score-tracker', schemaVersion: 2, exportedAt: 1, tables: { players: [], matches: [], matchPlayers: [], rounds: [], turnLogs: [], settings: [], decks: [{ id: 'v2', name: 'Old', cards: [{ id: 'c', label: '5', color: 'red', count: 2 }], createdAt: 1, updatedAt: 1, deletedAt: null }] } };
    const c = new ScoreDb(`c-${crypto.randomUUID()}`);
    await restoreAll(c, parseBackup(JSON.stringify(old)));
    const v2 = (await getDeck(c, 'v2'))!;
    expect(v2.rules).toBeNull();
    expect(handOrderOf(v2)).toBe('draw');
    expect(v2.cards[0]).toMatchObject({ kind: 'number' });
    await c.delete();
  });
  it('migration: Grouped hand order becomes Low to high, and targets an effect no longer allows become Another player (stored and restored)', async () => {
    const old = {
      app: 'game-score-tracker',
      schemaVersion: 3,
      exportedAt: 1,
      tables: {
        players: [],
        matches: [],
        matchPlayers: [],
        rounds: [],
        turnLogs: [],
        settings: [],
        decks: [
          {
            id: 'g',
            name: 'Grouped',
            handOrder: 'grouped',
            rules: null,
            cards: [
              { id: 'sw', label: 'Sw', color: 'red', count: 1, kind: 'action', action: { effect: 'swap', when: 'now', target: 'any' } },
              { id: 'gv', label: 'Gv', color: 'red', count: 1, kind: 'action', action: { effect: 'give', when: 'now', target: 'self' } },
              { id: 'st', label: 'St', color: 'red', count: 1, kind: 'action', action: { effect: 'steal', when: 'now', target: 'next' } },
              { id: 'ao', label: 'Ao', color: 'red', count: 1, kind: 'action', action: { effect: 'allOrNothing', when: 'now', target: 'other' } },
              { id: 'pk', label: 'Pk', color: 'red', count: 1, kind: 'action', action: { effect: 'putOut', when: 'now', target: 'self' } },
            ],
            createdAt: 1,
            updatedAt: 1,
            deletedAt: null,
          },
        ],
      },
    };
    const c = new ScoreDb(`c-${crypto.randomUUID()}`);
    await restoreAll(c, parseBackup(JSON.stringify(old)));
    const g = (await getDeck(c, 'g'))!;
    expect(g.handOrder).toBe('low');
    // Swap drops its saved Target (2026-12-31): always 'any'.
    expect(g.cards.map((t) => t.action!.target)).toEqual(['any', 'other', 'next', 'self', 'self']);
    expect((await listDecks(c)).find((d) => d.id === 'g')!.handOrder).toBe('low');
    await c.delete();
  });
});
