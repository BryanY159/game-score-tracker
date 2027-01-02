import type { Page } from '@playwright/test';

/**
 * 2027-01-02 (M33): every text in a tinted area (out or bust) passes WCAG AA against what's behind
 * it: 4.5:1, or 3:1 for large text (24 px, or 18.7 px bold). Cards are left out: a bust fades them
 * on purpose, and their labels have their own check (§6 deck palette). Returns the failures.
 */
export function tintContrast(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1]!.split(',').map((x) => parseFloat(x));
      return { r: r!, g: g!, b: b!, a };
    };
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const behind = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0.5) return c;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const bad: string[] = [];
    for (const area of document.querySelectorAll('[data-tone]')) {
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement!;
        if (!n.textContent?.trim() || el.closest('[data-deck-card], .sr-only, [data-measure], [aria-hidden="true"]')) continue;
        const cs = getComputedStyle(el);
        const fg = parse(cs.color)!;
        const bg = behind(el);
        const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const ratio = (hi! + 0.05) / (lo! + 0.05);
        const size = parseFloat(cs.fontSize);
        const large = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5)) bad.push(`${area.getAttribute('data-tone')}: "${n.textContent.trim()}" ${ratio.toFixed(2)}:1`);
      }
    }
    return bad;
  });
}
