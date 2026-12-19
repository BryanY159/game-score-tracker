import { useState } from 'react';
import { COLOR_HEX, COLOR_NAME, PALETTE } from '../domain/colors';
import { isSingleEmoji, normalizeEmoji } from '../domain/emoji';
import { key, useShortcuts } from '../hooks/useShortcuts';
import { Button } from './Button';
import { NoWrap } from './NoWrap';
import { PlayerPill } from './PlayerPill';
import { Sheet } from './Sheet';
import type { PaletteColor, PlayerColor } from '../domain/types';

export const EMOJIS = [
  '🦊', '🐢', '🌵', '🐙', '🦉', '🐳', '🐻', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🐤', '🦄',
  '🐝', '🦋', '🐞', '🐬', '🦈', '🦖', '🐲', '🐱', '🐶', '🐰', '🦔', '🦩', '🌻', '🍄', '⭐', '🌈',
  '🔥', '⚡', '🍕', '🍩', '🎲', '🎯', '🚀', '🎸', '👑', '💎', '🍀', '🌙',
];

/**
 * FR-2 AC-4: the preset emoji, then any single emoji via Other…. A custom
 * emoji already on the profile shows as the selected tile, just before Other….
 */
export function EmojiPicker({
  value,
  onChange,
  name = '',
  color,
}: {
  value: string;
  onChange: (e: string) => void;
  /** For the preview pill in the Other… sheet. */
  name?: string;
  color?: PlayerColor;
}) {
  const [other, setOther] = useState(false);
  const custom = value && !EMOJIS.includes(value) ? value : null;
  const tile = (e: string) => (
    <button
      key={e}
      type="button"
      role="radio"
      aria-checked={value === e}
      aria-label={e}
      onClick={() => onChange(e)}
      className={`flex h-11 items-center justify-center rounded-[14px] text-2xl ${value === e ? 'bg-btn ring-2 ring-text' : 'bg-surface'}`}
    >
      {e}
    </button>
  );
  return (
    <>
      <div role="radiogroup" aria-label="Emoji" className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
        {EMOJIS.map(tile)}
        {custom && tile(custom)}
        <button
          type="button"
          onClick={() => setOther(true)}
          className="col-span-2 flex h-11 items-center justify-center rounded-[14px] border-[1.5px] border-border px-2 text-[15px] font-bold text-text"
        >
          <NoWrap>Other…</NoWrap>
        </button>
      </div>
      {other && (
        <OtherEmoji
          name={name}
          color={color}
          current={value}
          onCancel={() => setOther(false)}
          onUse={(e) => {
            onChange(e);
            setOther(false);
          }}
        />
      )}
    </>
  );
}

/** Any single emoji, typed or pasted (FR-2 AC-4). */
function OtherEmoji({
  name,
  color,
  current,
  onUse,
  onCancel,
}: {
  name: string;
  color?: PlayerColor;
  current: string;
  onUse: (e: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const emoji = normalizeEmoji(text);
  const valid = isSingleEmoji(emoji);
  const use = () => valid && onUse(emoji);
  useShortcuts('Other emoji', [{ keys: 'Enter', label: 'Use this emoji', match: key('Enter'), whileTyping: true, run: use }]);
  return (
    <Sheet
      title="Other emoji"
      onClose={onCancel}
      footer={
        <Button className="flex-1" disabled={!valid} onClick={use}>
          Use
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div aria-label="Preview">
          <PlayerPill name={name || 'New player'} emoji={valid ? emoji : current} color={color ?? 'blue'} />
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-bold text-text-2">Emoji</span>
          <input
            autoFocus
            value={text}
            aria-label="Emoji"
            aria-invalid={touched && !valid}
            aria-describedby="other-emoji-hint"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            onChange={(e) => {
              setText(e.target.value);
              setTouched(true);
            }}
            className="h-14 w-full rounded-[14px] border-[1.5px] border-border bg-bg px-3 text-center text-[32px] text-text outline-none focus:border-text"
          />
        </label>
        <p id="other-emoji-hint" className="m-0 text-[14px] leading-snug text-text-2">
          Tap 🌐 or 😀 on your keyboard to pick an emoji.
        </p>
        {touched && !valid && (
          <p role="alert" className="m-0 text-[14px] font-bold text-text">
            Enter a single emoji
          </p>
        )}
      </div>
    </Sheet>
  );
}

export function ColorPicker({
  value,
  onChange,
  colors = PALETTE,
  disabled = [],
}: {
  value: PaletteColor;
  onChange: (c: PaletteColor) => void;
  colors?: PaletteColor[];
  disabled?: PaletteColor[];
}) {
  return (
    <div role="radiogroup" aria-label="Color" className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={COLOR_NAME[c]}
          disabled={disabled.includes(c)}
          onClick={() => onChange(c)}
          className="flex h-11 items-center justify-center rounded-full disabled:opacity-25"
          style={{
            background: COLOR_HEX[c],
            boxShadow: value === c ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined,
          }}
        >
          {value === c && (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12l5 5L19 7" />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-[60px] shrink-0 items-center"
    >
      <span className={`relative block h-[31px] w-[51px] rounded-full transition-colors ${checked ? 'bg-text' : 'bg-border'}`}>
        <span
          className={`absolute top-0.5 left-0.5 block h-[27px] w-[27px] rounded-full shadow ${checked ? 'bg-bg' : 'bg-white'} transition-transform ${
            checked ? 'translate-x-5' : ''
          }`}
        />
      </span>
    </button>
  );
}
