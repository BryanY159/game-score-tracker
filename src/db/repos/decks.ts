import type { ScoreDb } from '../schema';
import { newRecord, softDelete, touch } from '../record';
import { totalCards, validLabel } from '../../domain/decks/build';
import { MAX_CARDS, MAX_COUNT, MAX_NAME, type CardType, type Deck } from '../../domain/decks/types';
import { isDeckColor } from '../../domain/decks/palette';
import { handOrderOf } from '../../domain/decks/handOrder';
import { normalizeDeck, normalizeType, rulesOf, rulesProblem, typeProblem } from '../../domain/decks/rules/model';

export class DeckValidationError extends Error {}

export type DeckInput = Pick<Deck, 'name' | 'cards' | 'handOrder' | 'rules'>;

/** Saved decks, not deleted, by name (FR-21 AC-4). */
export async function listDecks(db: ScoreDb): Promise<Deck[]> {
  return (await db.decks.toArray())
    .filter((d) => d.deletedAt === null)
    .map((d) => normalizeDeck(d))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export async function getDeck(db: ScoreDb, id: string): Promise<Deck | null> {
  const d = await db.decks.get(id);
  return d && d.deletedAt === null ? normalizeDeck(d) : null;
}

/** AC-5 save rules: a 1–30 character name, at least one card, 500 at most, valid rows. */
export function validateDeck(input: DeckInput): DeckInput {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) throw new DeckValidationError('Enter a name');
  if (name.length > MAX_NAME) throw new DeckValidationError(`Use ${MAX_NAME} characters or fewer`);
  const cards: CardType[] = input.cards.map((c) => normalizeType({ ...c, label: c.label.trim() }));
  if (cards.some((c) => !c.label)) throw new DeckValidationError('Add a label');
  if (cards.some((c) => !validLabel(c.label))) throw new DeckValidationError('Every card needs a label of 1 to 4 characters');
  if (cards.some((c) => !isDeckColor(c.color))) throw new DeckValidationError('Pick a color for every card');
  if (cards.some((c) => !Number.isInteger(c.count) || c.count < 0 || c.count > MAX_COUNT)) throw new DeckValidationError(`Counts are 0 to ${MAX_COUNT}`);
  const total = totalCards(cards);
  if (total < 1) throw new DeckValidationError('Add at least one card');
  if (total > MAX_CARDS) throw new DeckValidationError(`${MAX_CARDS} cards max`);
  for (const c of cards) {
    const p = typeProblem(c);
    if (p) throw new DeckValidationError(`Card ${c.label}: ${p}`);
  }
  // FR-22 AC-4. Rules that were never turned on are stored as none.
  const rules = input.rules ? rulesOf(input) : null;
  if (rules) {
    const p = rulesProblem(rules, cards.filter((c) => c.count > 0));
    if (p) throw new DeckValidationError(p);
  }
  return { name, cards, handOrder: handOrderOf(input), rules };
}

export async function createDeck(db: ScoreDb, input: DeckInput, now: number = Date.now()): Promise<Deck> {
  const deck: Deck = newRecord(validateDeck(input), now);
  await db.decks.add(deck);
  return deck;
}

export async function updateDeck(db: ScoreDb, id: string, input: DeckInput, now: number = Date.now()): Promise<Deck> {
  const old = await getDeck(db, id);
  if (!old) throw new DeckValidationError('This deck was deleted');
  const deck = touch(old, validateDeck(input), now);
  await db.decks.put(deck);
  return deck;
}

export async function deleteDeck(db: ScoreDb, id: string, now: number = Date.now()): Promise<void> {
  const old = await db.decks.get(id);
  if (old && old.deletedAt === null) await db.decks.put(softDelete(old, now));
}
