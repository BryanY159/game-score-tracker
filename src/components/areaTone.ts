/**
 * FR-21 AC-9 / FR-22 AC-8 (2027-01-02): an area's look by its player's state. Out (stayed or put out)
 * is tinted blue and busted red, each with a 1.5 pt inset border; the active and waiting areas keep
 * their FR-21 look. The values are §6 tokens (CSS variables that switch with the theme).
 */
export type AreaTone = 'out' | 'bust';

export interface AreaLook {
  background: string;
  /** The inset border, or none. */
  border: string | null;
  /** Secondary text in the area (the totals, the bust note): `--text-2` is set to this. */
  note: string;
  /** The status tag's class: background and text. */
  tag: string;
  /** The hand's opacity: a bust fades its cards. */
  handOpacity: number;
}

export function areaLook(tone: AreaTone | null | undefined, active: boolean): AreaLook {
  if (tone === 'out') return { background: 'var(--area-out-bg)', border: 'var(--area-out-border)', note: 'var(--area-out-note)', tag: 'bg-tag-out text-white', handOpacity: 1 };
  if (tone === 'bust')
    return { background: 'var(--area-bust-bg)', border: 'var(--area-bust-border)', note: 'var(--area-bust-note)', tag: 'bg-tag-bust text-white', handOpacity: 0.55 };
  return {
    background: active ? 'var(--table-active)' : 'var(--table-idle)',
    border: null,
    note: 'var(--text-2)',
    tag: active ? 'bg-btn text-btn-text' : 'bg-bg text-text',
    handOpacity: 1,
  };
}
