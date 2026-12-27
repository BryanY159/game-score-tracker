import type { RoundEntry } from '../../domain/types';

/** FR-8: number cards 0–12, modifiers +2…+10 and ×2. Action cards are left out (owner decision). */
export const NUMBER_CARDS = Array.from({ length: 13 }, (_, i) => i);
export const MODIFIERS = [2, 4, 6, 8, 10] as const;
export const FLIP7_BONUS = 15;
export const FLIP7_UNIQUE = 7;
/** 12 Days of Flipmas: the Gift Card modifier, a flat +10 (FR-8 AC-10). */
export const GIFT_CARD = 10;

/** FR-3 AC-5: which Flip 7 edition a game uses. Saved in Match.settings.edition; games without one are Classic. */
export type Flip7Edition = 'classic' | 'flipmas' | 'vengeance';
export function editionOf(settings: Record<string, unknown> | undefined): Flip7Edition {
  const e = settings?.edition;
  return e === 'flipmas' || e === 'vengeance' ? e : 'classic';
}

/** The scoring rules a game plays by: its edition, and Brutal Mode (With a Vengeance only, Match.settings.brutal). */
export interface Flip7Rules {
  edition: Flip7Edition;
  brutal: boolean;
}
export const CLASSIC_RULES: Flip7Rules = { edition: 'classic', brutal: false };
export function rulesOf(settings: Record<string, unknown> | undefined): Flip7Rules {
  const edition = editionOf(settings);
  return { edition, brutal: edition === 'vengeance' && settings?.brutal === true };
}

/** With a Vengeance (FR-8 AC-15): number cards 0–13 plus Lucky 13; ÷2 and minus cards −2…−10. */
export const VENGEANCE_NUMBERS = Array.from({ length: 14 }, (_, i) => i);
export const MINUS_CARDS = [2, 4, 6, 8, 10] as const;
export const LUCKY_13 = 13;

/** Brutal Mode: a Flip 7 either takes +15, or gives −15 to another player this round. */
export type Flip7Choice = { type: 'bonus' } | { type: 'penalty'; targetPlayerId: string };

export type Flip7Raw =
  | { mode: 'number'; value: number | null; bust: boolean; flip7: boolean; flip7Choice?: Flip7Choice }
  | {
      mode: 'cards';
      cards: number[];
      mods: number[];
      x2: boolean;
      bust: boolean;
      /** Flipmas Gift Card +10, kept apart from mods so it can be counted. */
      giftCard?: boolean;
      /** Vengeance: the Lucky 13 card (worth 13, a seventh unique card of its own). */
      lucky13?: boolean;
      /** Vengeance: ÷2 halves the number cards, rounding down. */
      divideBy2?: boolean;
      /** Vengeance: the minus cards, 2–10, subtracted. */
      minus?: number[];
      /** Vengeance Brutal Mode: what this player's Flip 7 did. */
      flip7Choice?: Flip7Choice;
    };

export type EntryMode = Flip7Raw['mode'];
export type CardsRaw = Extract<Flip7Raw, { mode: 'cards' }>;

export function blankRaw(mode: EntryMode): Flip7Raw {
  return mode === 'number' ? { mode, value: null, bust: false, flip7: false } : { mode, cards: [], mods: [], x2: false, bust: false };
}

/** Whether the player has entered anything this round. */
export function isEntered(raw: Flip7Raw): boolean {
  if (raw.bust) return true;
  if (raw.mode === 'number') return raw.value !== null;
  return raw.cards.length > 0 || raw.mods.length > 0 || !!raw.giftCard || !!raw.lucky13 || !!raw.divideBy2 || (raw.minus?.length ?? 0) > 0;
}

/** 7 different number cards (FR-8 AC-2): detected automatically in Cards mode. */
export function hasFlip7(raw: Flip7Raw): boolean {
  if (raw.bust) return false;
  return raw.mode === 'number' ? raw.flip7 : uniqueCards(raw) >= FLIP7_UNIQUE;
}

/** Different number cards selected: the 13 and Lucky 13 count as two (Vengeance). */
export function uniqueCards(raw: CardsRaw): number {
  return new Set(raw.cards).size + (raw.lucky13 ? 1 : 0);
}

/**
 * Round score.
 * Number mode (AC-1): the typed score, 0 on Bust, +15 with Flip 7!.
 * Cards mode (AC-2): number cards (doubled by ×2, which doubles number cards only: spec C-7)
 * + modifiers + 15 for 7 different numbers. Bust scores 0.
 */
export function flip7Score(raw: Flip7Raw, rules: Flip7Rules = CLASSIC_RULES): number {
  if (rules.edition === 'vengeance') return vengeanceScore(raw, rules);
  if (raw.bust) return 0;
  if (raw.mode === 'number') return (raw.value ?? 0) + (raw.flip7 ? FLIP7_BONUS : 0);
  const numbers = raw.cards.reduce((a, b) => a + b, 0) * (raw.x2 ? 2 : 1);
  const mods = raw.mods.reduce((a, b) => a + b, 0) + (raw.giftCard ? GIFT_CARD : 0);
  return numbers + mods + (hasFlip7(raw) ? FLIP7_BONUS : 0);
}

/**
 * Tapping a number card toggles it (FR-8 AC-2). A bust is only ever recorded with the Bust
 * button. Once 7 different numbers are in (a Flip 7 ends the turn), only removing one works.
 */
export function toggleNumber(raw: CardsRaw, n: number): CardsRaw {
  if (raw.bust) return raw;
  if (raw.cards.includes(n)) return { ...raw, cards: raw.cards.filter((c) => c !== n) };
  if (uniqueCards(raw) >= FLIP7_UNIQUE) return raw;
  return { ...raw, cards: [...raw.cards, n] };
}

/** Vengeance: Lucky 13 toggles like a number card. */
export function toggleLucky13(raw: CardsRaw): CardsRaw {
  if (raw.bust) return raw;
  if (raw.lucky13) return { ...raw, lucky13: false };
  return uniqueCards(raw) >= FLIP7_UNIQUE ? raw : { ...raw, lucky13: true };
}

export function toggleDivideBy2(raw: CardsRaw): CardsRaw {
  return raw.bust ? raw : { ...raw, divideBy2: !raw.divideBy2 };
}

/** Minus cards toggle; in Brutal Mode they can still be added to a busted player. */
export function toggleMinus(raw: CardsRaw, m: number): CardsRaw {
  const minus = raw.minus ?? [];
  return { ...raw, minus: minus.includes(m) ? minus.filter((x) => x !== m) : [...minus, m] };
}

/** Tapping a modifier toggles it too. */
/** Flipmas: the Gift Card toggles like any modifier, and stacks with the +10. */
export function toggleGiftCard(raw: CardsRaw): CardsRaw {
  return raw.bust ? raw : { ...raw, giftCard: !raw.giftCard };
}

export function toggleX2(raw: CardsRaw): CardsRaw {
  return raw.bust ? raw : { ...raw, x2: !raw.x2 };
}

export function toggleMod(raw: CardsRaw, m: number): CardsRaw {
  if (raw.bust) return raw;
  return { ...raw, mods: raw.mods.includes(m) ? raw.mods.filter((x) => x !== m) : [...raw.mods, m] };
}

export function flip7Entry(playerId: string, raw: Flip7Raw): RoundEntry {
  const flags: string[] = [];
  if (raw.bust) flags.push('bust');
  if (hasFlip7(raw)) flags.push('flip7');
  return { playerId, score: flip7Score(raw), raw: raw as unknown as Record<string, unknown>, flags };
}

export function rawOf(e: RoundEntry | undefined, mode: EntryMode): Flip7Raw {
  const r = e?.raw as Flip7Raw | undefined;
  return r && (r.mode === 'number' || r.mode === 'cards') ? r : blankRaw(mode);
}

/**
 * FR-8 AC-15: With a Vengeance, one player's own round score.
 * 1. Sum the number cards (the 13 and Lucky 13 are 13 each).
 * 2. The Zero without a Flip 7 makes that total 0.
 * 3. A Flip 7 is 7 different number cards (the Zero counts; 13 and Lucky 13 count as two).
 * 4. ÷2 halves the total, rounding down.  5. Minus cards are subtracted.
 * 6. Standard: the round can't go below 0. Brutal: no floor.
 * 7. A Flip 7 adds +15. In Brutal Mode a Flip 7 given away as −15 adds nothing here.
 * A bust scores 0, but in Brutal Mode minus cards still count against it.
 * The −15 a player is given by someone else is added at the round level (roundScores).
 */
function vengeanceScore(raw: Flip7Raw, rules: Flip7Rules): number {
  const flip7 = hasFlip7(raw);
  // Brutal Mode: a card-entered Flip 7 gets its +15 only once the choice is made (at Confirm round,
  // FR-8 AC-16); until then it's pending, with no bonus and no penalty. Rounds typed on the old
  // keypad keep their saved meaning: +15 unless the −15 was given away.
  const pending = rules.brutal && raw.mode === 'cards' && !raw.flip7Choice;
  const bonus = flip7 && !pending && !(rules.brutal && raw.flip7Choice?.type === 'penalty') ? FLIP7_BONUS : 0;
  if (raw.mode === 'number') {
    if (raw.bust) return 0;
    const v = raw.value ?? 0;
    return (rules.brutal ? v : Math.max(0, v)) + bonus;
  }
  const minus = (raw.minus ?? []).reduce((a, b) => a + b, 0);
  if (raw.bust) return rules.brutal ? -minus : 0;
  let numbers = raw.cards.reduce((a, b) => a + b, 0) + (raw.lucky13 ? LUCKY_13 : 0);
  if (raw.cards.includes(0) && !flip7) numbers = 0;
  if (raw.divideBy2) numbers = Math.floor(numbers / 2);
  const score = numbers - minus;
  return (rules.brutal ? score : Math.max(0, score)) + bonus;
}

/** The −15s a Brutal Flip 7 gave away this round, by the player who receives them. */
export function penaltiesGiven(entries: { playerId: string; raw: Flip7Raw }[], rules: Flip7Rules): Record<string, number> {
  const out: Record<string, number> = {};
  if (!(rules.edition === 'vengeance' && rules.brutal)) return out;
  for (const e of entries) {
    const c = e.raw.flip7Choice;
    if (c?.type === 'penalty' && hasFlip7(e.raw) && c.targetPlayerId !== e.playerId) out[c.targetPlayerId] = (out[c.targetPlayerId] ?? 0) - FLIP7_BONUS;
  }
  return out;
}

/** Everyone's round score: their own, plus any −15 given to them (Brutal). */
export function roundScores(entries: { playerId: string; raw: Flip7Raw }[], rules: Flip7Rules = CLASSIC_RULES): Record<string, number> {
  const given = penaltiesGiven(entries, rules);
  return Object.fromEntries(entries.map((e) => [e.playerId, flip7Score(e.raw, rules) + (given[e.playerId] ?? 0)]));
}

/** The round's saved entries, with round-level scores (FR-8 AC-15 penalties included). */
export function flip7Entries(entries: { playerId: string; raw: Flip7Raw }[], rules: Flip7Rules = CLASSIC_RULES): RoundEntry[] {
  const scores = roundScores(entries, rules);
  return entries.map((e) => ({ ...flip7Entry(e.playerId, e.raw), score: scores[e.playerId]! }));
}
