import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaLook } from './areaTone';

/** 2027-01-02 (M33): each area state gets its §6 tokens, in both themes. */
const css = readFileSync(new URL('../styles/index.css', import.meta.url), 'utf8');
const light = css.slice(css.indexOf(':root {'), css.indexOf('@media (prefers-color-scheme: dark)'));
const dark = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf('@theme'));
const value = (block: string, name: string) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]?.toUpperCase();

function lum(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q);
  return (y! + 0.05) / (x! + 0.05);
};

describe('areaLook', () => {
  it('out: the blue tokens, the Out tag, cards at full opacity', () => {
    expect(areaLook('out', false)).toEqual({
      background: 'var(--area-out-bg)',
      border: 'var(--area-out-border)',
      note: 'var(--area-out-note)',
      tag: 'bg-tag-out text-white',
      handOpacity: 1,
    });
  });
  it('bust: the red tokens, the Bust tag, cards at 55%', () => {
    expect(areaLook('bust', false)).toEqual({
      background: 'var(--area-bust-bg)',
      border: 'var(--area-bust-border)',
      note: 'var(--area-bust-note)',
      tag: 'bg-tag-bust text-white',
      handOpacity: 0.55,
    });
  });
  it('active and waiting are unchanged: no border, the FR-21 backgrounds', () => {
    expect(areaLook(null, true)).toMatchObject({ background: 'var(--table-active)', border: null, tag: 'bg-btn text-btn-text', handOpacity: 1 });
    expect(areaLook(undefined, false)).toMatchObject({ background: 'var(--table-idle)', border: null, tag: 'bg-bg text-text', handOpacity: 1 });
  });
});

describe('§6 area tokens', () => {
  const want = {
    light: {
      'area-out-bg': '#D5E3F7',
      'area-out-border': '#8DAEE0',
      'area-out-note': '#2B4470',
      'area-bust-bg': '#F8D8DB',
      'area-bust-border': '#E0949B',
      'area-bust-note': '#9B1C1C',
    },
    dark: {
      'area-out-bg': '#1B3354',
      'area-out-border': '#34578C',
      'area-out-note': '#B9CAE6',
      'area-bust-bg': '#4A1C21',
      'area-bust-border': '#7A2D34',
      'area-bust-note': '#FCA5A5',
    },
  };
  for (const [theme, block] of [
    ['light', light],
    ['dark', dark],
  ] as const)
    it(`${theme}: the values, and every text on the tints passes WCAG AA`, () => {
      for (const [k, v] of Object.entries(want[theme])) expect(value(block, k), k).toBe(v);
      const text = value(block, 'text') ?? value(light, 'text')!;
      for (const tone of ['out', 'bust']) {
        const bg = want[theme][`area-${tone}-bg` as keyof (typeof want)['light']];
        // Notes are 14–17 pt bold; held to 4.5:1 anyway. Names use --text.
        expect(contrast(bg, want[theme][`area-${tone}-note` as keyof (typeof want)['light']])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(bg, text)).toBeGreaterThanOrEqual(4.5);
      }
    });
  it('the status tags are the same in both modes, white text at 4.5:1 or more', () => {
    expect(css).toMatch(/--color-tag-out:\s*#3a5a8c/i);
    expect(css).toMatch(/--color-tag-bust:\s*#b91c1c/i);
    expect(contrast('#3A5A8C', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#B91C1C', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });
});
