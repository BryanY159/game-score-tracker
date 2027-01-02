import { useSyncExternalStore } from 'react';

/**
 * Layout debug (2027-01-02, Settings › Advanced; off by default): outlines the table's areas and
 * keeps a short on-screen log of their layout switches and resizes, to catch flicker on a phone.
 * Device-only (localStorage), never in the database or backups.
 */
const KEY = 'game-night:layout-debug';
export interface LayoutEvent {
  id: number;
  at: number;
  area: string;
  kind: 'switch' | 'resize';
  detail: string;
}
const MAX = 40;
let on = read();
let log: LayoutEvent[] = [];
let next = 1;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setLayoutDebug(v: boolean) {
  on = v;
  try {
    if (v) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: on for this visit only */
  }
  if (!v) log = [];
  notify();
}

export function logLayout(area: string, kind: LayoutEvent['kind'], detail: string) {
  if (!on) return;
  log = [...log.slice(-(MAX - 1)), { id: next++, at: performance.now(), area, kind, detail }];
  notify();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useLayoutDebug = (): boolean => useSyncExternalStore(subscribe, () => on);
export const useLayoutLog = (): LayoutEvent[] => useSyncExternalStore(subscribe, () => log);
