import { describe, expect, it } from 'vitest';
import { isSingleEmoji, normalizeEmoji } from './emoji';

const accepted = ['🦊', '👍🏽', '🇺🇸', '👨‍👩‍👧', '❤️', '#️⃣', ' 🎲 '];
const rejected = ['a', 'ab', 'A', '🦊🐢', '🦊 hi', 'hi 🦊', '', '   ', '1', '©'];

describe('a single emoji (FR-2 AC-4)', () => {
  for (const useRgi of [true, false]) {
    const label = useRgi ? 'with the RGI_Emoji regex' : 'with the fallback check';
    it(`accepts basic, skin-tone, flag and ZWJ emoji ${label}`, () => {
      for (const e of accepted) expect(isSingleEmoji(e, { useRgi }), e).toBe(true);
    });
    it(`rejects letters, two emoji, emoji plus text and empty values ${label}`, () => {
      for (const e of rejected) expect(isSingleEmoji(e, { useRgi }), JSON.stringify(e)).toBe(false);
    });
  }
  it('trims spaces', () => {
    expect(normalizeEmoji('  👍🏽 ')).toBe('👍🏽');
  });
});
