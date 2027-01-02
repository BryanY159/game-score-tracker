import { useRef, useState } from 'react';
import { HoldButton } from './HoldButton';
import { MinusIcon, PlusIcon } from './Icons';

/**
 * +/− stepper for small counts (FR-18 AC-1), on a neutral background.
 * `typeable` (FR-21 AC-5, 2027-01-02): tap the number to type it, on the numeric keypad, with the
 * current value selected; it saves on blur or Done (Enter), clamped to min–max. `scrollSafe`: see
 * HoldButton (for steppers in a scrolling list).
 */
export function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  typeable = false,
  scrollSafe = false,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  label: string;
  typeable?: boolean;
  scrollSafe?: boolean;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const done = useRef(false);
  const commit = () => {
    if (typing === null || done.current) return;
    done.current = true;
    const n = parseInt(typing, 10);
    setTyping(null);
    if (Number.isFinite(n)) {
      const v = Math.min(max, Math.max(min, n));
      if (v !== value) onChange(v);
    }
  };
  return (
    <div className="flex shrink-0 items-center gap-1">
      <HoldButton
        aria-label={`Fewer ${label}`}
        canStep={value > min}
        scrollSafe={scrollSafe}
        onStep={() => onChange(value - 1)}
        className="flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-text text-text disabled:opacity-30"
      >
        <MinusIcon width={18} height={18} />
      </HoldButton>
      {typing !== null ? (
        <input
          autoFocus
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint="done"
          maxLength={2}
          aria-label={`Number of ${label}`}
          value={typing}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setTyping(e.target.value.replace(/\D/g, '').slice(0, 2))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              done.current = true;
              setTyping(null);
            }
          }}
          className="tabular h-11 w-11 rounded-xl border-[1.5px] border-text bg-bg text-center text-xl font-extrabold text-text outline-none"
        />
      ) : typeable ? (
        <button
          type="button"
          aria-label={`${value} ${label}, tap to type`}
          onClick={() => {
            done.current = false;
            setTyping(String(value));
          }}
          className="tabular flex h-11 w-11 items-center justify-center rounded-xl text-xl font-extrabold text-text"
        >
          {value}
        </button>
      ) : (
        <span className="tabular w-8 text-center text-xl font-extrabold" aria-label={`${value} ${label}`}>
          {value}
        </span>
      )}
      <HoldButton
        aria-label={`More ${label}`}
        canStep={value < max}
        scrollSafe={scrollSafe}
        onStep={() => onChange(value + 1)}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-btn text-btn-text disabled:opacity-30"
      >
        <PlusIcon width={18} height={18} />
      </HoldButton>
    </div>
  );
}
