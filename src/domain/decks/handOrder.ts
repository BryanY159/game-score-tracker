import type { Card, CardType } from './types';

/** FR-21 AC-20: how a deck's hands are shown. Draw order is the default. */
export type HandOrder = 'draw' | 'high' | 'low' | 'grouped';
export const HAND_ORDERS: HandOrder[] = ['draw', 'high', 'low', 'grouped'];
export const isHandOrder = (v: unknown): v is HandOrder => typeof v === 'string' && (HAND_ORDERS as string[]).includes(v);
/** A missing or unknown value (an older deck or backup) is Draw order. */
export const handOrderOf = (d: { handOrder?: unknown }): HandOrder => (isHandOrder(d.handOrder) ? d.handOrder : 'draw');

/** What hand order reads from a card type. Kind and points come with deck rules (FR-22). */
type Sortable = Pick<CardType, 'label'> & { kind?: 'number' | 'modifier' | 'action'; points?: number };

/** The number in a label: "−3" is −3, "+4" is 4, "×2" is 2, "10♥" is 10. `null` when there's none. */
export function labelNumber(label: string): number | null {
  const m = /([−-]?)(\d+)/.exec(label);
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] ? -n : n;
}

/** A card's value: its points if it has them, else the number in its label (or `null`). */
export function cardValue(type: Sortable): number | null {
  return typeof type.points === 'number' ? type.points : labelNumber(type.label);
}

/** A card's type id: cards are "<typeId>#<copy>". */
export const typeIdOf = (card: Card): string => card.id.slice(0, card.id.lastIndexOf('#'));

const KIND_RANK = { number: 0, modifier: 1, action: 2 } as const;

/**
 * The hand as shown (AC-20). Stable: ties keep draw order. Cards with no number go after those
 * with one, alphabetically by label. Grouped: Numbers low to high, then Modifiers, then Actions.
 */
export function sortHand<C extends Card>(cards: readonly C[], types: readonly (Sortable & { id: string })[], order: HandOrder): C[] {
  if (order === 'draw') return [...cards];
  const byId = new Map<string, Sortable>();
  for (const t of types) byId.set(t.id, t);
  const info = cards.map((c, i) => {
    const t = byId.get(typeIdOf(c)) ?? { label: c.label };
    return { c, i, v: cardValue(t), kind: KIND_RANK[t.kind ?? 'number'] };
  });
  const dir = order === 'high' ? -1 : 1;
  info.sort((a, b) => {
    if (order === 'grouped' && a.kind !== b.kind) return a.kind - b.kind;
    if (a.v === null || b.v === null) {
      if (a.v !== b.v) return a.v === null ? 1 : -1;
      return a.c.label.localeCompare(b.c.label) || a.i - b.i;
    }
    return (a.v - b.v) * dir || a.i - b.i;
  });
  return info.map((x) => x.c);
}
