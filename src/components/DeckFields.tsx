import { useState } from 'react';
import { NoWrap } from './NoWrap';

export const field = 'h-11 w-full rounded-[14px] border-[1.5px] border-border bg-bg px-3 text-[17px] text-text outline-none focus:border-text';

/** A whole number field with a ± button (the iPhone number pad has no minus key). */
export function IntField({ label, value, onChange, signed = false }: { label: string; value: string; onChange: (v: string) => void; signed?: boolean }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <NoWrap className="text-[13px] font-bold text-text-2">{label}</NoWrap>
      <span className="flex gap-1">
        {signed && (
          <button
            type="button"
            aria-label={`Change the sign of ${label}`}
            onClick={() => onChange(value.startsWith('−') || value.startsWith('-') ? value.slice(1) : `−${value}`)}
            className="h-11 w-11 shrink-0 rounded-[14px] bg-surface text-[17px] font-extrabold text-text"
          >
            ±
          </button>
        )}
        <input
          value={value}
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9−-]/g, ''))}
          className={`${field} tabular min-w-0`}
        />
      </span>
    </label>
  );
}
export const toInt = (v: string): number => (v.trim() === '' || v === '−' || v === '-' ? NaN : Number(v.replace('−', '-')));

/** An IntField over a number: NaN shows as empty (a missing N), and editing gives NaN until it's a number. */
export function NumField({ label, value, onChange, signed = false }: { label: string; value: number; onChange: (v: number) => void; signed?: boolean }) {
  const shown = Number.isNaN(value) ? '' : String(value).replace('-', '−');
  return <IntField label={label} value={shown} signed={signed} onChange={(v) => onChange(toInt(v))} />;
}

/**
 * A ×N value (2026-12-31): −5 to 5, up to 2 decimal places. The − and + buttons move it by 0.25;
 * the field takes typed values ("0.5", "−1"). NaN while the typed text isn't a number yet.
 */
export function TimesField({ label, value, onChange, min, max, step }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number }) {
  const fmt = (n: number) => (Number.isNaN(n) ? '' : String(n).replace('-', '−'));
  const [text, setText] = useState(fmt(value));
  const bump = (d: number) => {
    const base = Number.isNaN(value) ? 1 : value;
    const n = Math.min(max, Math.max(min, Math.round((base + d) / step) * step));
    const v = Math.round(n * 100) / 100;
    setText(fmt(v));
    onChange(v);
  };
  const btn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-surface text-[20px] font-extrabold text-text disabled:opacity-30';
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <NoWrap className="text-[13px] font-bold text-text-2">{label}</NoWrap>
      <span className="flex gap-1">
        <button type="button" aria-label={`Lower ${label}`} disabled={!Number.isNaN(value) && value <= min} onClick={() => bump(-step)} className={btn}>
          −
        </button>
        <input
          value={text}
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          onChange={(e) => {
            const t = e.target.value.replace(/[^0-9.,−-]/g, '').replace(',', '.');
            setText(t);
            onChange(toDec(t));
          }}
          className={`${field} tabular min-w-0`}
        />
        <button type="button" aria-label={`Raise ${label}`} disabled={!Number.isNaN(value) && value >= max} onClick={() => bump(step)} className={btn}>
          +
        </button>
      </span>
    </label>
  );
}
export const toDec = (v: string): number => {
  const t = v.trim().replace('−', '-');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
};
