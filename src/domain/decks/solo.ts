import { toCards } from './build';
import { nextSeed, seeded, shuffle } from './shuffle';
import type { Card, CardType } from './types';

/**
 * FR-21 AC-6: one shared face-up pile. `deck[0]` is the top card; `pile` is newest last.
 * The state carries its own seed, so every shuffle is replayable in tests.
 */
export interface SoloState {
  deck: Card[];
  pile: Card[];
  seed: number;
}

export type SoloAction = { type: 'flip' } | { type: 'undo' } | { type: 'shuffleIn' } | { type: 'reset' };

function shuffled(cards: Card[], seed: number): { cards: Card[]; seed: number } {
  const rng = seeded(seed);
  const out = shuffle(cards, rng);
  return { cards: out, seed: nextSeed(rng) };
}

export function startSolo(types: readonly CardType[], seed: number): SoloState {
  const s = shuffled(toCards(types), seed);
  return { deck: s.cards, pile: [], seed: s.seed };
}

export function solo(state: SoloState, action: SoloAction, types: readonly CardType[]): SoloState {
  switch (action.type) {
    case 'flip': {
      const [top, ...rest] = state.deck;
      return top ? { ...state, deck: rest, pile: [...state.pile, top] } : state;
    }
    case 'undo': {
      // The last flipped card goes back on top of the deck.
      const last = state.pile[state.pile.length - 1];
      return last ? { ...state, deck: [last, ...state.deck], pile: state.pile.slice(0, -1) } : state;
    }
    case 'shuffleIn': {
      if (!state.pile.length) return state;
      const s = shuffled([...state.deck, ...state.pile], state.seed);
      return { deck: s.cards, pile: [], seed: s.seed };
    }
    case 'reset':
      return startSolo(types, state.seed);
  }
}

/** The recent-flips strip: the last 8, newest first. */
export function recent(state: SoloState, n = 8): Card[] {
  return state.pile.slice(-n).reverse();
}
