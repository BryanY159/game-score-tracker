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
