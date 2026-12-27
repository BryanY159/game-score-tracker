import type { Page } from '@playwright/test';

/**
 * Selection rings (the light "0 0 0 3px, 0 0 0 5px" box-shadow) that a clipping ancestor cuts off.
 * Returns a line per clipped ring, so `expect(...).toEqual([])` names the culprit.
 */
export function clippedRings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const shadow = getComputedStyle(el).boxShadow;
      if (!/0px 0px 0px 5px/.test(shadow)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const ring = { left: r.left - 5, top: r.top - 5, right: r.right + 5, bottom: r.bottom + 5 };
      // Scrolled out of view (in a list or off the page): not on screen, so nothing to clip.
      if (r.bottom <= 0 || r.top >= innerHeight) continue;
      let scrolledAway = false;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const b = a.getBoundingClientRect();
        // The clip edge is the padding box: inside the borders.
        const box = { left: b.left + a.clientLeft, top: b.top + a.clientTop, right: b.left + a.clientLeft + a.clientWidth, bottom: b.top + a.clientTop + a.clientHeight };
        // Only what's on screen counts: a ring scrolled out of a list is fine.
        const visible = r.bottom > box.top && r.top < box.bottom;
        if (!visible || r.top < box.top || r.bottom > box.bottom) {
          // Partly scrolled out of a scroll area: the scroll position, not the layout, hides the ring.
          scrolledAway = true;
          break;
        }
        const cut = ring.left < box.left - 0.5 || ring.top < box.top - 0.5 || ring.right > box.right + 0.5 || ring.bottom > box.bottom + 0.5;
        if (cut) out.push(`${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 30)} clipped by ${a.tagName}.${[...a.classList].slice(0, 4).join('.')}`);
      }
      if (!scrolledAway && (ring.top < -0.5 || ring.left < -0.5 || ring.right > innerWidth + 0.5)) out.push(`${el.getAttribute('aria-label')} off screen`);
    }
    return out;
  });
}
