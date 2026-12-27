import { blankRaw, hasFlip7, isEntered, type Flip7Raw } from './scoring';

/**
 * FR-8 AC-18 (added 2026-12-27): Transfer a hand that was entered on the wrong player. The whole hand
 * moves (cards, modifiers, Bust, the Zero and Lucky 13, Gift Card, ÷2, minus cards, Flip 7).
 * B empty: A's hand moves to B and A is cleared. Both have hands: they swap. A empty, B has one: B's
 * moves to A. Neither: nothing (B is shown dimmed).
 */
export const hasHand = (raw: Flip7Raw) => isEntered(raw);

export function canTransfer(raws: Record<string, Flip7Raw>, a: string, b: string): boolean {
  return a !== b && (hasHand(raws[a]!) || hasHand(raws[b]!));
}

/**
 * The round's entries after the transfer, or null when there's nothing to move. A Brutal Flip 7 choice
 * doesn't move with its hand: the hand's Flip 7 is chosen again ("Flip 7 · choose", or at Save round
 * in the Rounds editor), since a −15 aimed at the new owner would be a self-penalty.
 */
export function transferHands(raws: Record<string, Flip7Raw>, a: string, b: string): Record<string, Flip7Raw> | null {
  if (!canTransfer(raws, a, b)) return null;
  const strip = (r: Flip7Raw): Flip7Raw => (hasFlip7(r) && r.flip7Choice ? { ...r, flip7Choice: undefined } : r);
  const ra = raws[a]!;
  const rb = raws[b]!;
  const empty = blankRaw('cards');
  return {
    ...raws,
    [a]: hasHand(rb) ? strip(rb) : empty,
    [b]: hasHand(ra) ? strip(ra) : empty,
  };
}

/** Who to select after a transfer: the next player in seat order after A with no hand, wrapping; else A. */
export function nextAfterTransfer(ids: string[], raws: Record<string, Flip7Raw>, a: string): string {
  const i = ids.indexOf(a);
  const order = [...ids.slice(i + 1), ...ids.slice(0, i + 1)];
  return order.find((id) => !hasHand(raws[id]!)) ?? a;
}
