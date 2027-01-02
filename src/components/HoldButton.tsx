import { useEffect, useRef, type ButtonHTMLAttributes } from 'react';

/** Repeat timing (FR-18 AC-1): starts after ~400 ms, then speeds up while held. */
export const HOLD_DELAY_MS = 400;
const START_INTERVAL_MS = 160;
const MIN_INTERVAL_MS = 50;
const SPEED_UP = 0.85;
/** Scroll-safe (FR-21 AC-5, 2027-01-02): a press that moves more than this isn't a tap. */
export const TAP_SLOP_PX = 8;
/** Scroll-safe: taps are ignored while the page scrolls, and for this long after it stops. */
export const AFTER_SCROLL_MS = 250;

// The last time the person scrolled anything on the page, for scroll-safe steppers. Only scrolls
// from a finger or a wheel count (and the momentum after them): a sheet closing or a row scrolled
// into view by the app isn't a scroll the person is in the middle of.
let lastScrollAt = -Infinity;
let lastGestureAt = -Infinity;
let listening = 0;
const GESTURE_MS = 500;
const onGesture = () => (lastGestureAt = performance.now());
const onScroll = () => {
  const now = performance.now();
  if (now - lastGestureAt < GESTURE_MS || now - lastScrollAt < AFTER_SCROLL_MS) lastScrollAt = now;
};
const LISTEN: [string, EventListener][] = [
  ['scroll', onScroll],
  ['touchmove', onGesture],
  ['wheel', onGesture],
];
const recentlyScrolled = () => performance.now() - lastScrollAt < AFTER_SCROLL_MS;

/**
 * A stepper button that repeats while held. A tap steps exactly once. Holding
 * repeats until the finger lifts, slides off, or `canStep` turns false (the
 * value hit its limit). iOS text selection and the long-press menu are off.
 *
 * `scrollSafe` (2027-01-02, for lists that scroll): nothing happens on the press itself. A tap steps
 * when the finger lifts without moving more than a few points, and not while (or just after) the
 * list scrolls. Holding still for ~400 ms steps and starts the repeat; moving first cancels.
 */
export function HoldButton({
  onStep,
  canStep,
  scrollSafe = false,
  className = '',
  style,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { onStep: () => void; canStep: boolean; scrollSafe?: boolean }) {
  // Latest callbacks for the timers, which outlive the render that started them.
  const step = useRef(onStep);
  const allowed = useRef(canStep);
  useEffect(() => {
    step.current = onStep;
    allowed.current = canStep;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holding = useRef(false);
  /** Scroll-safe: the press in progress. `repeating` once the hold has started stepping. */
  const press = useRef<{ x: number; y: number; id: number; at: number; repeating: boolean } | null>(null);

  useEffect(() => {
    if (!scrollSafe) return;
    if (listening++ === 0) for (const [t, f] of LISTEN) document.addEventListener(t, f, { capture: true, passive: true });
    return () => {
      if (--listening === 0) for (const [t, f] of LISTEN) document.removeEventListener(t, f, { capture: true });
    };
  }, [scrollSafe]);

  const stop = () => {
    holding.current = false;
    press.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const repeat = (interval: number) => {
    timer.current = setTimeout(() => {
      if (!holding.current || !allowed.current) return stop();
      step.current();
      repeat(Math.max(MIN_INTERVAL_MS, interval * SPEED_UP));
    }, interval);
  };

  const handlers = scrollSafe
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
          if (e.button !== 0 || !allowed.current) return;
          stop();
          // No pointer capture: the list must be free to scroll from here.
          press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, at: performance.now(), repeating: false };
          holding.current = true;
          timer.current = setTimeout(() => {
            const p = press.current;
            // A still hold, with no scroll since the press began: step now, then repeat.
            if (!p || lastScrollAt >= p.at - AFTER_SCROLL_MS || !allowed.current) return stop();
            p.repeating = true;
            step.current();
            repeat(START_INTERVAL_MS);
          }, HOLD_DELAY_MS);
        },
        onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
          const p = press.current;
          if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_SLOP_PX) stop();
        },
        onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
          const p = press.current;
          stop();
          if (!p || p.id !== e.pointerId || p.repeating || !allowed.current) return;
          // A tap: lifted where it started, with no scroll during the press or just before it.
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_SLOP_PX || recentlyScrolled() || lastScrollAt >= p.at - AFTER_SCROLL_MS) return;
          step.current();
        },
        onPointerCancel: stop,
        onPointerLeave: stop,
      }
    : {
        onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
          if (e.button !== 0 || !allowed.current) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          holding.current = true;
          step.current();
          timer.current = setTimeout(() => repeat(START_INTERVAL_MS), HOLD_DELAY_MS - START_INTERVAL_MS);
        },
        onPointerUp: stop,
        onPointerCancel: stop,
        onPointerLeave: stop,
        onLostPointerCapture: stop,
      };

  return (
    <button
      type="button"
      disabled={!canStep || rest.disabled}
      {...rest}
      className={`touch-manipulation select-none [-webkit-touch-callout:none] ${className}`}
      style={{ WebkitUserSelect: 'none', ...style }}
      {...handlers}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Pointer presses are handled above; this keeps the keyboard (Enter/Space) working.
        if (e.detail === 0 && allowed.current) step.current();
      }}
    />
  );
}
