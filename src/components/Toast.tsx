import { useEffect, useSyncExternalStore } from 'react';
import { NoWrap } from './NoWrap';

/**
 * A short message at the bottom of the screen with one action (2027-01-02: "Deleted 2 games · Undo").
 * It lasts about 5 s, across navigation; a new one replaces it.
 */
export const TOAST_MS = 5000;
interface ToastMsg {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}
let current: ToastMsg | null = null;
let next = 1;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
export function showToast(text: string, action?: ToastMsg['action']) {
  current = { id: next++, text, action };
  notify();
}
export function hideToast() {
  current = null;
  notify();
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export function ToastHost() {
  const t = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (!t) return;
    const id = t.id;
    const timer = setTimeout(() => current?.id === id && hideToast(), TOAST_MS);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-50 flex justify-center px-4">
      <div role="status" data-toast="" className="pointer-events-auto flex min-h-12 max-w-full items-center gap-3 rounded-[24px] bg-btn py-1 pr-1 pl-4 text-btn-text shadow-lg">
        <NoWrap truncate className="text-[15px] font-bold">
          {t.text}
        </NoWrap>
        {t.action && (
          <button
            type="button"
            onClick={() => {
              t.action!.run();
              hideToast();
            }}
            className="h-11 shrink-0 rounded-[22px] px-4 text-[15px] font-extrabold underline underline-offset-2"
          >
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
