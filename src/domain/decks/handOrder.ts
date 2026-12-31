import type { Card, CardType } from './types';

/** FR-21 AC-20: how a deck's hands are shown. Draw order is the default. */
export type HandOrder = 'draw' | 'high' | 'low';
export const HAND_ORDERS: HandOrder[] = ['draw', 'high', 'low'];
export const isHandOrder = (v: unknown): v is HandOrder => typeof v === 'string' && (HAND_ORDERS as string[]).includes(v);
/** A missing or unknown value (an older deck or backup) is Draw order. The retired Grouped is Low to high. */
export const handOrderOf = (d: { handOrder?: unknown }): HandOrder => (d.handOrder === 'grouped' ? 'low' : isHandOrder(d.handOrder) ? d.handOrder : 'draw');

/** What hand order reads from a card type. Kind, points, modifiers and actions come with deck rules (FR-22). */
type Sortable = Pick<CardType, 'label'> & {
  kind?: 'number' | 'modifier' | 'action';
  points?: number;
  mod?: { n: number };
  action?: { asNumber?: number };
};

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

/**
 * The hand as shown (AC-20). Both value orders group by kind: Number cards (and actions that also
 * count as numbers, by their Number value), then modifiers, both by value in the chosen direction,
 * then actions in draw order. Stable: ties keep draw order. Cards with no number go last in their
 * group, alphabetically by label.
 */
export function sortHand<C extends Card>(cards: readonly C[], types: readonly (Sortable & { id: string })[], order: HandOrder): C[] {
  if (order === 'draw') return [...cards];
  const byId = new Map<string, Sortable>();
  for (const t of types) byId.set(t.id, t);
  const info = cards.map((c, i) => {
    const t = byId.get(typeIdOf(c)) ?? { label: c.label };
    const kind = t.kind ?? 'number';
    if (kind === 'action' && typeof t.action?.asNumber === 'number') return { c, i, g: 0, v: t.action.asNumber as number | null };
    if (kind === 'action') return { c, i, g: 2, v: null };
    if (kind === 'modifier') return { c, i, g: 1, v: t.mod ? t.mod.n : labelNumber(t.label) };
    return { c, i, g: 0, v: cardValue(t) };
  });
  const dir = order === 'high' ? -1 : 1;
  info.sort((a, b) => {
    if (a.g !== b.g) return a.g - b.g;
    if (a.g === 2) return a.i - b.i;
    if (a.v === null || b.v === null) {
      if (a.v !== b.v) return a.v === null ? 1 : -1;
      return a.c.label.localeCompare(b.c.label) || a.i - b.i;
    }
    return (a.v - b.v) * dir || a.i - b.i;
  });
  return info.map((x) => x.c);
}
