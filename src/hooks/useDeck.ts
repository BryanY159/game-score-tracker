import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { getDeck } from '../db/repos/decks';
import { presetById } from '../domain/decks/presets';
import type { CardType } from '../domain/decks/types';

/** A deck by route id: a saved deck, or "preset:<key>". `undefined` while loading, `null` if missing. */
export function useDeck(id: string | undefined): { name: string; cards: CardType[] } | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const preset = presetById(id);
    if (preset) return { name: preset.name, cards: preset.cards };
    const d = await getDeck(db, id);
    return d ? { name: d.name, cards: d.cards } : null;
  }, [id]);
}
