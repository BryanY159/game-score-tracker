import { useEffect } from 'react';

type Sentinel = { release: () => Promise<void> };
type WakeLockNav = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<Sentinel> };
};

/**
 * FR-21 AC-19: keep the screen on while `on`, re-requested when the app comes back to the
 * foreground (iOS drops the lock when it's hidden). Where the API is missing it does nothing.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    const nav = navigator as WakeLockNav;
    if (!on || !nav.wakeLock) return;
    let lock: Sentinel | null = null;
    let live = true;
    const request = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock!.request('screen').then(
        (l) => (live ? (lock = l) : void l.release()),
        () => {}, // refused (low battery, not allowed): the screen just sleeps as usual
      );
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
