import { DECK_HUES, type DeckColor } from './palette';
import { MAX_CARDS, MAX_COUNT, MAX_LABEL, type Card, type CardType } from './types';

export type NewId = () => string;
const defaultId: NewId = () => crypto.randomUUID();

/** "−5" with a real minus sign (U+2212), as the app writes negatives everywhere. */
export function numberLabel(n: number): string {
  return n < 0 ? `−${-n}` : String(n);
}

export function totalCards(types: readonly CardType[]): number {
  return types.reduce((sum, t) => sum + t.count, 0);
}

/** How many more cards fit under the 500 cap. */
export function roomLeft(types: readonly CardType[]): number {
  return Math.max(0, MAX_CARDS - totalCards(types));
}

export interface RangeInput {
  from: number;
  to: number;
  /** 1 or more; the direction comes from from/to. */
  step: number;
  /** Copies of each value, 0–99. */
  count: number;
  prefix?: string;
  suffix?: string;
  /** One color for every value, or 'cycle' through the palette starting at `start`. */
  color: DeckColor | 'cycle';
  /** Where the cycle starts (default: red). */
  start?: DeckColor;
}

export type RangeResult = { ok: true; types: CardType[]; labels: string[] } | { ok: false; error: string };

/** FR-21 AC-5 Add range: "from 0 to 12 step 1", "+2 to +10 step 2", "−5 to 5". Doesn't apply the cap; see `addRange`. */
export function expandRange(r: RangeInput, newId: NewId = defaultId): RangeResult {
  if (![r.from, r.to, r.step, r.count].every(Number.isInteger)) return { ok: false, error: 'Use whole numbers.' };
  if (r.step < 1) return { ok: false, error: 'The step must be 1 or more.' };
  if (r.count < 0 || r.count > MAX_COUNT) return { ok: false, error: `Each count is 0 to ${MAX_COUNT}.` };
  const dir = r.to >= r.from ? 1 : -1;
  const values: number[] = [];
  for (let v = r.from; dir > 0 ? v <= r.to : v >= r.to; v += dir * r.step) {
    values.push(v);
    if (values.length > MAX_CARDS) return { ok: false, error: `That's more than ${MAX_CARDS} cards.` };
  }
  const labels = values.map((v) => `${r.prefix ?? ''}${numberLabel(v)}${r.suffix ?? ''}`);
  const long = labels.find((l) => [...l].length > MAX_LABEL);
  if (long) return { ok: false, error: `"${long}" is longer than ${MAX_LABEL} characters.` };
  if (labels.some((l) => !l.trim())) return { ok: false, error: 'Every card needs a label.' };
  const first = Math.max(0, DECK_HUES.indexOf(r.start ?? 'redLight'));
  const types = labels.map((label, i) => ({
    id: newId(),
    label,
    color: r.color === 'cycle' ? DECK_HUES[(first + i) % DECK_HUES.length]! : r.color,
    count: r.count,
  }));
  return { ok: true, types, labels };
}

/** Adds a range to a deck, refusing it if the deck would pass 500 cards. */
export function addRange(types: readonly CardType[], r: RangeInput, newId: NewId = defaultId): RangeResult {
  const res = expandRange(r, newId);
  if (!res.ok) return res;
  if (totalCards(res.types) > roomLeft(types)) return { ok: false, error: `${MAX_CARDS} cards max.` };
  return { ok: true, types: [...types, ...res.types], labels: res.labels };
}

/** "0, 1, 2 … 12 · 13 cards" (AC-5 preview). */
export function rangePreview(r: RangeResult & { ok: true }): string {
  const l = r.labels;
  const shown = l.length <= 5 ? l.join(', ') : `${l.slice(0, 3).join(', ')} … ${l[l.length - 1]}`;
  const n = totalCards(r.types);
  return `${shown} · ${n} ${n === 1 ? 'card' : 'cards'}`;
}

/** The next palette color after the last row's (Add card). */
export function nextColor(types: readonly CardType[]): DeckColor {
  const last = types[types.length - 1];
  // After a neutral (not in the hue list), start the hues again.
  return last ? DECK_HUES[(DECK_HUES.indexOf(last.color) + 1) % DECK_HUES.length]! : DECK_HUES[0]!;
}

/** AC-5 Add card: one new type, "?", count 1 (0 if the deck is full). */
export function newType(types: readonly CardType[], newId: NewId = defaultId): CardType {
  return { id: newId(), label: '', color: nextColor(types), count: roomLeft(types) > 0 ? 1 : 0 };
}

/** Sets a row's count within 0–99 and the deck cap. */
export function setCount(types: readonly CardType[], id: string, count: number): CardType[] {
  return types.map((t) => {
    if (t.id !== id) return t;
    const max = Math.min(MAX_COUNT, t.count + roomLeft(types));
    return { ...t, count: Math.max(0, Math.min(max, Math.round(count))) };
  });
}

export function validLabel(label: string): boolean {
  const n = [...label.trim()].length;
  return n >= 1 && n <= MAX_LABEL;
}

/** Duplicate one row, right after it, with a new id (the cap may lower its count). */
export function duplicateType(types: readonly CardType[], id: string, newId: NewId = defaultId): CardType[] {
  const i = types.findIndex((t) => t.id === id);
  if (i < 0) return [...types];
  const t = types[i]!;
  const copy = { ...t, id: newId(), count: Math.min(t.count, roomLeft(types)) };
  return [...types.slice(0, i + 1), copy, ...types.slice(i + 1)];
}

/** Duplicate a whole deck's rows, with new ids (AC-4, AC-5). */
export function duplicateCards(types: readonly CardType[], newId: NewId = defaultId): CardType[] {
  return types.map((t) => ({ ...t, id: newId() }));
}

/** "Copy of Standard 52", trimmed to the 30-character name limit. */
export function copyName(name: string): string {
  return `Copy of ${name}`.slice(0, 30);
}

/** Every physical card in display order (count 0 types left out). */
export function toCards(types: readonly CardType[]): Card[] {
  return types.flatMap((t) => Array.from({ length: t.count }, (_, k) => ({ id: `${t.id}#${k}`, label: t.label, color: t.color })));
}

/** The list row's sample card: the first type that's in the deck. */
export function sampleCard(types: readonly CardType[]): CardType | null {
  return types.find((t) => t.count > 0) ?? null;
}
