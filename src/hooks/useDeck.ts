import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { getDeck } from '../db/repos/decks';
import { presetById } from '../domain/decks/presets';
import type { CardType } from '../domain/decks/types';
import { handOrderOf, type HandOrder } from '../domain/decks/handOrder';
import type { DeckRules } from '../domain/decks/rules/model';

/** A deck by route id: a saved deck, or "preset:<key>". `undefined` while loading, `null` if missing. */
export function useDeck(id: string | undefined): { name: string; cards: CardType[]; handOrder: HandOrder; rules: DeckRules | null } | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const preset = presetById(id);
    // Presets use Draw order (AC-20): duplicate one to change it.
    if (preset) return { name: preset.name, cards: preset.cards, handOrder: 'draw' as const, rules: null };
    const d = await getDeck(db, id);
    return d ? { name: d.name, cards: d.cards, handOrder: handOrderOf(d), rules: d.rules ?? null } : null;
  }, [id]);
}
