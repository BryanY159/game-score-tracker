import type { BustReason } from './engine';

/** FR-22 AC-8: "Bust · duplicate 5", "Bust · over 30", "Bust · Kick". */
export function bustText(b: BustReason): string {
  return b.kind === 'duplicate' ? `Bust · duplicate ${b.label}` : b.kind === 'over' ? `Bust · over ${b.n}` : `Bust · ${b.label}`;
}
