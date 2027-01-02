import type { Page } from '@playwright/test';

/**
 * The flicker hunt's detector (2027-01-02). After an action, every table area is watched for about
 * 1.5 s: its layout class (TableArea's `data-layout-class`) may switch at most once, the area itself
 * may resize at most once, and its hand box may not keep resizing. A ResizeObserver loop error
 * anywhere fails too.
 */
export const WATCH_MS = 1500;
export interface AreaWatch {
  name: string;
  classes: string[];
  area: number;
  hand: number;
  lastHandAt: number;
  /** The hand box's last few sizes, for the report. */
  sizes: string[];
}

/** Installs the recorders; call before the page loads. */
export async function installFlickerWatch(page: Page) {
  await page.addInitScript(() => {
    type Rec = { name: string; classes: string[]; area: number; hand: number; lastHandAt: number; sizes: string[]; t0: number; stop: () => void };
    const w = window as unknown as { __flicker: { errors: string[]; recs: Rec[]; start: () => void; stop: () => Omit<Rec, 't0' | 'stop'>[] } };
    w.__flicker = {
      errors: [],
      recs: [],
      start() {
        this.recs.forEach((r) => r.stop());
        this.recs = [...document.querySelectorAll<HTMLElement>('[data-area]')].map((el) => {
          const t0 = performance.now();
          const rec: Rec = { name: el.dataset.area ?? '?', classes: [el.dataset.layoutClass ?? ''], area: 0, hand: 0, lastHandAt: 0, sizes: [], t0, stop: () => {} };
          const mo = new MutationObserver(() => {
            const c = el.dataset.layoutClass ?? '';
            if (c !== rec.classes.at(-1)) rec.classes.push(c);
          });
          mo.observe(el, { attributes: true, attributeFilter: ['data-layout-class'] });
          const hand = el.querySelector('[role="group"]');
          const last = new Map<Element, string>();
          const ro = new ResizeObserver((entries) => {
            for (const e of entries) {
              const size = `${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`;
              const was = last.get(e.target);
              last.set(e.target, size);
              // The first report is the size at the start.
              if (was === undefined || was === size) continue;
              if (e.target === el) rec.area++;
              else {
                rec.hand++;
                rec.sizes = [...rec.sizes.slice(-5), size];
                rec.lastHandAt = performance.now() - t0;
              }
            }
          });
          ro.observe(el);
          if (hand) ro.observe(hand);
          rec.stop = () => {
            mo.disconnect();
            ro.disconnect();
          };
          return rec;
        });
      },
      stop() {
        this.recs.forEach((r) => r.stop());
        return this.recs.map(({ name, classes, area, hand, lastHandAt, sizes }) => ({ name, classes, area, hand, lastHandAt, sizes }));
      },
    };
    const loop = (m: string) => /ResizeObserver loop/i.test(m) && w.__flicker.errors.push(m);
    window.addEventListener('error', (e) => loop(String(e.message)));
    const orig = console.error;
    console.error = (...a: unknown[]) => {
      loop(a.map(String).join(' '));
      orig(...a);
    };
  });
}

/** What's wrong with one watched window, or null. */
export function flickerProblem(areas: AreaWatch[], errors: string[]): string | null {
  if (errors.length) return `ResizeObserver loop: ${errors[0]}`;
  for (const a of areas) {
    if (a.classes.length > 2) return `${a.name}: layout class switched ${a.classes.length - 1} times (${a.classes.join(' → ')})`;
    if (a.area > 1) return `${a.name}: the area resized ${a.area} times`;
    // A Resolving slot comes and goes (2 resizes), a chip row appears (1): more is a loop.
    if (a.hand > 4) return `${a.name}: the hand box resized ${a.hand} times (${a.sizes.join(', ')}; ${a.classes.at(-1)})`;
  }
  return null;
}

/** Runs `act` with every area watched, from just before it until about 1.5 s after it. */
export async function watched(page: Page, act: () => Promise<void>, ms = WATCH_MS): Promise<string | null> {
  await page.evaluate(() => (window as unknown as { __flicker: { start: () => void } }).__flicker.start());
  await act();
  await page.waitForTimeout(ms);
  const { areas, errors } = await page.evaluate(() => {
    const f = (window as unknown as { __flicker: { stop: () => AreaWatch[]; errors: string[] } }).__flicker;
    const out = { areas: f.stop(), errors: [...f.errors] };
    f.errors.length = 0;
    return out;
  });
  return flickerProblem(areas, errors);
}
