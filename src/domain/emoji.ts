/**
 * FR-2 AC-4: a profile's emoji must be exactly one emoji. That includes
 * multi-part emoji: skin tones (👍🏽), flags (🇺🇸), keycaps (#️⃣) and joined
 * (ZWJ) sequences (👨‍👩‍👧). Checked as one user-perceived character
 * (Intl.Segmenter) that is an RGI emoji. Where the `v` regex flag isn't
 * supported, a looser Unicode-property check stands in.
 */
const RGI: RegExp | null = (() => {
  try {
    return new RegExp('^\\p{RGI_Emoji}$', 'v');
  } catch {
    return null;
  }
})();

// Fallback: one emoji-like unit (pictograph, flag pair or keycap) with optional
// modifiers, variation selectors, tags and ZWJ-joined parts.
// Text-style symbols such as © only count with the emoji selector (U+FE0F).
const PART = '(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F)\\p{Emoji_Modifier}?';
const FALLBACK = new RegExp(
  `^(?:\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|${PART}(?:[\\u{E0020}-\\u{E007F}])*(?:\\u200D${PART})*)$`,
  'u',
);

function graphemeCount(s: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length;
  }
  return s.length === 0 ? 0 : 1; // without a segmenter, the regex alone decides
}

/** Spaces around the value are ignored. */
export function normalizeEmoji(input: string): string {
  return input.trim();
}

export function isSingleEmoji(input: string, { useRgi = true }: { useRgi?: boolean } = {}): boolean {
  const s = normalizeEmoji(input);
  if (!s || graphemeCount(s) !== 1) return false;
  return useRgi && RGI ? RGI.test(s) : FALLBACK.test(s);
}
