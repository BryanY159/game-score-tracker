import { useRef, useState } from 'react';
import { NoWrap } from '../../components/NoWrap';
import { CLASSIC_RULES, FLIP7_BONUS, FLIP7_UNIQUE, MINUS_CARDS, MODIFIERS, NUMBER_CARDS, VENGEANCE_NUMBERS, flip7Score, hasFlip7, toggleDivideBy2, toggleGiftCard, toggleLucky13, toggleMinus, toggleMod, toggleNumber, toggleX2, uniqueCards, GIFT_CARD, type Flip7Raw, type Flip7Rules } from './scoring';
import { num } from '../../domain/targets';
import { FLIP7 } from './tokens';
import { digitOf, isEscape, isMinus, isPlus, key, shiftDigitOf, useShortcuts, type Shortcut } from '../../hooks/useShortcuts';

type Cards = Extract<Flip7Raw, { mode: 'cards' }>;
type Typed = Extract<Flip7Raw, { mode: 'number' }>;
export type Panel = 'cards' | 'keypad';
type CardOrder = 'asc' | 'desc';
const CARD_ORDER_KEY = 'flip7.cardOrder';
function readCardOrder(): CardOrder {
  try {
    return localStorage.getItem(CARD_ORDER_KEY) === 'desc' ? 'desc' : 'asc';
  } catch {
    return 'asc';
  }
}

const blankCards: Cards = { mode: 'cards', cards: [], mods: [], x2: false, bust: false };
const blankTyped: Typed = { mode: 'number', value: null, bust: false, flip7: false };
// The selected ring and ✓ use the Text color: the mockup's #1F2430 in light mode, light in dark mode so they show.
const ring = '0 0 0 3px var(--surface), 0 0 0 5px var(--text)';
const outlined = (width: number) => ({ WebkitTextStroke: `${width}px ${FLIP7.numeralOutline}`, paintOrder: 'stroke fill' as const });

/** "(3+5+8+12) + 4 = 32", "2×(3+5) + 4 + 15 = 35", "Typed 23", "Bust". */
export function sumLine(raw: Flip7Raw, rules: Flip7Rules = CLASSIC_RULES): string {
  if (rules.edition === 'vengeance') return vengeanceSum(raw, rules);
  if (raw.bust) return 'Bust';
  if (raw.mode === 'number') return raw.value === null ? 'Not entered' : `Typed ${raw.value}${raw.flip7 ? ` + ${FLIP7_BONUS}` : ''}`;
  if (!raw.cards.length && !raw.mods.length && !raw.giftCard) return 'No cards yet';
  const nums = raw.cards.length ? `${raw.x2 ? '2×' : ''}(${raw.cards.join('+')})` : '';
  const parts = [nums, ...raw.mods.map(String), ...(raw.giftCard ? [`Gift ${GIFT_CARD}`] : []), ...(hasFlip7(raw) ? [String(FLIP7_BONUS)] : [])].filter(Boolean);
  return `${parts.join(' + ')} =`;
}

/** "(1+3+13+L13) ÷2 − 4 + 15 =", "Zero → 0 =", "Bust − 6 =" (FR-8 AC-15). */
function vengeanceSum(raw: Flip7Raw, rules: Flip7Rules): string {
  const bonus = hasFlip7(raw) ? (rules.brutal && raw.flip7Choice?.type === 'penalty' ? ' · −15 given' : ` + ${FLIP7_BONUS}`) : '';
  if (raw.mode === 'number') {
    if (raw.bust) return 'Bust';
    return raw.value === null ? 'Not entered' : `Typed ${num(raw.value)}${bonus}`;
  }
  const minus = (raw.minus ?? []).map((m) => ` − ${m}`).join('');
  if (raw.bust) return minus && rules.brutal ? `Bust${minus} =` : 'Bust';
  const parts = [...raw.cards, ...(raw.lucky13 ? ['L13'] : [])];
  if (!parts.length && !minus && !raw.divideBy2) return 'No cards yet';
  const zeroed = raw.cards.includes(0) && !hasFlip7(raw);
  const nums = zeroed ? 'Zero → 0' : parts.length ? `(${parts.join('+')})` : '0';
  return `${nums}${raw.divideBy2 ? ' ÷2' : ''}${minus}${bonus} =`;
}

/**
 * The Flip 7 entry panel (FR-8): the card selector (mockup Flip7Cards) and the
 * keypad (Flip7Keypad), shared by play and the past-round editor.
 */
export function EntryPanel({
  name,
  raw,
  panel,
  onPanel,
  onChange,
  onBust,
  onNext,
  nextLabel = 'Next player',
  note,
  onEnter,
  flipmas = false,
  strip = null,
  rules = CLASSIC_RULES,
  flip7Choice = null,
}: {
  /** The game's edition and Brutal Mode (FR-8 AC-15). Flipmas also still comes from `flipmas`. */
  rules?: Flip7Rules;
  /** Brutal Mode: the Flip 7 choice made for this player, and how to change it (FR-8 AC-16). */
  flip7Choice?: { label: string; onOpen: () => void } | null;
  /** FR-8 AC-12/14: "12 more to beat Kylie · 11 more ties", while anyone is projected over. Information only. */
  strip?: { before: string; name?: string; after?: string } | null;
  /** 12 Days of Flipmas edition: adds the Gift Card +10 modifier (FR-8 AC-10). */
  flipmas?: boolean;
  /** Enter (FR-20 AC-2); defaults to onNext. Play makes it Confirm round once everyone is in. */
  onEnter?: () => void;
  /** Shown instead of "No cards yet", e.g. "Typed 31" when the score came from the keypad. */
  note?: string;
  name: string;
  raw: Flip7Raw;
  panel: Panel;
  onPanel: (p: Panel) => void;
  onChange: (r: Flip7Raw) => void;
  /** Bust, then move on. */
  onBust: () => void;
  onNext: () => void;
  nextLabel?: string;
}) {
  const vengeance = rules.edition === 'vengeance';
  const brutal = vengeance && rules.brutal;
  const giftCards = flipmas || rules.edition === 'flipmas';
  const cards = raw.mode === 'cards' ? raw : blankCards;
  const typed = raw.mode === 'number' ? raw : blankTyped;
  const input = useRef<HTMLInputElement>(null);
  // "+" waits for 2/4/6/8/0 to pick a modifier (FR-20 AC-2).
  const [plus, setPlus] = useState(false);
  // FR-8 AC-13: number cards 0→12 or 12→0, remembered on this device. Keys still map to card values.
  const [order, setOrderState] = useState<CardOrder>(readCardOrder);
  const setOrder = (o: CardOrder) => {
    setOrderState(o);
    try {
      localStorage.setItem(CARD_ORDER_KEY, o);
    } catch {
      // Storage blocked: the choice just isn't remembered.
    }
  };
  // The keypad's sign: Brutal Mode allows a negative round score (FR-8 AC-15).
  const [negative, setNegative] = useState(false);
  const neg = typed.value !== null && typed.value !== 0 ? typed.value < 0 : negative;
  const text = typed.value === null ? '' : String(Math.abs(typed.value));
  const setValue = (v: number | null) => onChange({ ...typed, value: v, bust: false });
  const flipSign = () => {
    setNegative(!neg);
    if (typed.value) setValue(-typed.value);
  };
  // Every card is a toggle: tap to select, tap again to unselect (FR-8 AC-2).
  const tapCard = (n: number) => {
    const next = toggleNumber(cards, n);
    if (next !== cards) onChange(next);
  };
  const typeDigit = (d: number) => {
    if (text.length >= 3) return;
    const v = Number((text === '0' ? '' : text) + d);
    setValue(neg && v !== 0 ? -v : v);
  };
  const tapLucky = () => {
    const next = toggleLucky13(cards);
    if (next !== cards) onChange(next);
  };
  const enter = onEnter ?? onNext;
  const common: Shortcut[] = [
    { keys: 'B', label: 'Bust', match: key('b'), run: onBust },
    { keys: 'Enter', label: 'Next player, or Confirm round when everyone is in', match: key('Enter'), run: enter, whileTyping: true },
  ];
  const keys: Shortcut[] =
    panel === 'keypad'
      ? [
          { keys: '0–9', label: 'Type the score', match: (e) => digitOf(e) !== null, run: (e) => typeDigit(digitOf(e)!) },
          { keys: 'Delete', label: 'Delete a digit', match: key('Backspace'), run: () => setValue(text.length > 1 ? Number(text.slice(0, -1)) : null) },
          { keys: 'F', label: 'Flip 7!', match: key('f'), run: () => onChange({ ...typed, flip7: !typed.flip7, bust: false }) },
          ...(brutal ? [{ keys: '−', label: 'Negative score (Brutal Mode)', match: isMinus, run: flipSign }] : []),
          { keys: 'K', label: 'Back to cards', match: key('k'), run: () => onPanel('cards') },
          ...common,
        ]
      : [
          {
            keys: '0–9',
            label: 'Number card (press again to remove)',
            match: (e) => digitOf(e) !== null,
            run: (e) => {
              const d = digitOf(e)!;
              setPlus(false);
              if (!plus) tapCard(d);
              else if (vengeance && [2, 4, 6, 8, 0].includes(d)) {
                if (!cards.bust || brutal) onChange(toggleMinus(cards, d === 0 ? 10 : d));
              } else if (cards.bust) return;
              else if ([2, 4, 6, 8, 0].includes(d)) onChange(toggleMod(cards, d === 0 ? 10 : d));
            },
          },
          ...(vengeance
            ? [
                { keys: '⇧1 ⇧2 ⇧3 ⇧4', label: 'Cards 10, 11, 12 and 13 (toggle)', match: (e: Parameters<Shortcut['match']>[0]) => [1, 2, 3, 4].includes(shiftDigitOf(e) ?? -1), run: (e: Parameters<Shortcut['run']>[0]) => tapCard(9 + shiftDigitOf(e)!) },
                { keys: 'L', label: 'Lucky 13 (toggle)', match: key('l'), run: tapLucky },
                { keys: '/', label: '÷2 (toggle)', match: (e: Parameters<Shortcut['match']>[0]) => key('/')(e) || e.code === 'NumpadDivide', run: () => onChange(toggleDivideBy2(cards)) },
                { keys: '− then 2/4/6/8/0', label: 'Minus card, toggle (−0 is −10)', match: isMinus, run: () => setPlus((p) => !p) },
              ]
            : [
                { keys: '⇧1 ⇧2 ⇧3', label: 'Cards 10, 11 and 12 (toggle)', match: (e: Parameters<Shortcut['match']>[0]) => [1, 2, 3].includes(shiftDigitOf(e) ?? -1), run: (e: Parameters<Shortcut['run']>[0]) => tapCard(9 + shiftDigitOf(e)!) },
                { keys: '+ then 2/4/6/8/0', label: 'Modifier, toggle (+0 is +10)', match: isPlus, run: () => setPlus((p) => !p) },
                { keys: 'X', label: '×2 (toggle)', match: key('x'), run: () => !cards.bust && onChange(toggleX2(cards)) },
              ]),
          { keys: 'C', label: 'Clear', match: key('c'), run: () => onChange(blankCards) },
          ...(giftCards
            ? [{ keys: 'G', label: 'Gift Card +10 (toggle)', match: key('g'), run: () => !cards.bust && onChange(toggleGiftCard(cards)) }]
            : []),
          { keys: 'K', label: 'Open the keypad', match: key('k'), run: () => onPanel('keypad') },
          ...common,
          // A stray key cancels a waiting "+".
          { keys: '', label: '', listed: false, enabled: plus, match: (e) => isEscape(e) || e.key.length === 1, run: () => setPlus(false) },
        ];
  useShortcuts(`Flip 7: ${name}`, keys);

  if (panel === 'keypad') {
    const digit = (d: string) => (
      <button key={d} type="button" onClick={() => typeDigit(Number(d))} className="tabular h-12 rounded-[14px] bg-bg text-[22px] font-bold text-text">
        {d}
      </button>
    );
    return (
      <div className="flex flex-col gap-2 rounded-[24px] bg-surface p-3" role="group" aria-label={`${name}'s score keypad`}>
        <div className="flex items-center justify-between gap-2">
          <NoWrap truncate className="text-[15px] font-bold">
            {name}
          </NoWrap>
          <button type="button" onClick={() => onPanel('cards')} className="flex h-11 shrink-0 items-center gap-1.5 rounded-[22px] border-[1.5px] border-text bg-bg px-3 text-[14px] font-extrabold text-text">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="5" width="8" height="12" rx="2" />
              <rect x="13" y="7" width="8" height="12" rx="2" />
            </svg>
            <NoWrap>Back to cards</NoWrap>
          </button>
        </div>
        {strip && <Strip strip={strip} />}
        <input
          ref={input}
          aria-label={`${name}'s round score`}
          inputMode="numeric"
          pattern="[0-9]*"
          value={typed.bust ? '' : `${neg && text ? '−' : ''}${text}`}
          placeholder={typed.bust ? 'Bust' : '0'}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '').slice(0, 3);
            const minus = brutal && /^[-−]/.test(e.target.value);
            setValue(d === '' ? null : minus && Number(d) !== 0 ? -Number(d) : Number(d));
          }}
          onKeyDown={(e) => {
            // F marks a Flip 7 even while the field has focus (FR-20 AC-2).
            if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              onChange({ ...typed, flip7: !typed.flip7, bust: false });
            }
          }}
          className="tabular h-12 w-full bg-transparent text-center text-[40px] leading-none font-extrabold text-text outline-none placeholder:text-text-2"
        />
        <div className="grid grid-cols-4 gap-1.5">
          {['1', '2', '3'].map(digit)}
          <button type="button" onClick={onBust} className="h-12 rounded-[14px] text-[16px] font-extrabold" style={{ background: FLIP7.bust, color: FLIP7.bustText }}>
            <NoWrap>Bust</NoWrap>
          </button>
          {['4', '5', '6'].map(digit)}
          <button
            type="button"
            aria-pressed={typed.flip7}
            onClick={() => onChange({ ...typed, flip7: !typed.flip7, bust: false })}
            className={`h-12 rounded-[14px] border-[1.5px] border-text text-[15px] font-extrabold ${typed.flip7 ? 'bg-text text-bg' : 'bg-bg text-text'}`}
          >
            <NoWrap>Flip 7!</NoWrap>
          </button>
          {['7', '8', '9'].map(digit)}
          <button type="button" aria-label="Delete" onClick={() => setValue(text.length > 1 ? Number(text.slice(0, -1)) : null)} className="flex h-12 items-center justify-center rounded-[14px] bg-bg text-text">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 5H9l-6 7 6 7h12z" />
              <path d="M17 9l-6 6M11 9l6 6" />
            </svg>
          </button>
          {brutal ? (
            <button type="button" aria-label="Negative score" aria-pressed={neg} onClick={flipSign} className={`h-12 rounded-[14px] text-[24px] font-bold ${neg ? 'bg-text text-bg' : 'bg-bg text-text'}`}>
              −
            </button>
          ) : (
            <span />
          )}
          {digit('0')}
          <NextButton label={nextLabel} onClick={onNext} />
        </div>
      </div>
    );
  }

  const full = uniqueCards(cards) >= FLIP7_UNIQUE;
  // The highest card: 12, or 13 in With a Vengeance.
  const top = vengeance ? 13 : 12;
  return (
    <div className="flex flex-col gap-2 rounded-[24px] bg-surface p-3" role="group" aria-label={`${name}'s cards`}>
      {/* A long sum moves to its own line rather than cutting the heading short (NFR-6). */}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="flex min-w-0 max-w-full items-center gap-1">
          <NoWrap truncate className="text-[15px] font-bold">
            {name}'s cards
          </NoWrap>
          <button
            type="button"
            onClick={() => setOrder(order === 'asc' ? 'desc' : 'asc')}
            aria-label={order === 'asc' ? `Cards 0 to ${top}. Tap to show ${top} to 0.` : `Cards ${top} to 0. Tap to show 0 to ${top}.`}
            className="tabular -my-1.5 flex h-11 min-w-11 shrink-0 items-center justify-center"
          >
            {/* A 30 px chip inside a 44 pt target. */}
            <span className="flex h-[30px] items-center rounded-full border-[1.5px] border-border bg-bg px-2.5 text-[13px] font-extrabold text-text">
              <NoWrap>{order === 'asc' ? `0→${top}` : `${top}→0`}</NoWrap>
            </span>
          </button>
        </span>
        <NoWrap className="ml-auto text-[14px] text-text-2" aria-label="Round sum">
          {plus && <b className="mr-1.5 text-text" aria-label="Modifier: press 2, 4, 6, 8 or 0">+…</b>}
          {note && raw.mode === 'cards' && !raw.cards.length && !raw.mods.length && !raw.giftCard && !raw.lucky13 && !raw.divideBy2 && !raw.minus?.length && !raw.bust ? note : sumLine(raw, rules)}
          {raw.mode === 'cards' && (raw.bust ? brutal && !!cards.minus?.length : cards.cards.length + cards.mods.length > 0 || !!cards.giftCard || !!cards.lucky13 || !!cards.minus?.length || !!cards.divideBy2) && (
            <b className="tabular ml-1 text-xl text-text">{num(flip7Score(raw, rules))}</b>
          )}
        </NoWrap>
      </div>
      {strip && <Strip strip={strip} />}
      {flip7Choice && (
        <button type="button" onClick={flip7Choice.onOpen} className="flex h-11 items-center justify-between gap-2 rounded-[10px] border-[1.5px] border-border bg-bg px-3 text-[14px] font-bold text-text">
          <NoWrap>Flip 7: {flip7Choice.label}</NoWrap>
          <NoWrap className="text-text-2">Change</NoWrap>
        </button>
      )}
      <div className="grid grid-cols-5 gap-1.5">
        {(vengeance
          ? order === 'asc'
            ? [...VENGEANCE_NUMBERS, LUCKY]
            : [LUCKY, ...[...VENGEANCE_NUMBERS].reverse()]
          : order === 'asc'
            ? NUMBER_CARDS
            : [...NUMBER_CARDS].reverse()
        ).map((n) => {
          // The Zero (and Lucky 13) get the special striped style in every edition (§6); it scores as a normal 0.
          if (n === LUCKY || n === 0) {
            const lucky = n === LUCKY;
            const on = lucky ? !!cards.lucky13 : cards.cards.includes(0);
            return (
              <button
                key={lucky ? 'lucky' : 0}
                type="button"
                aria-label={lucky ? 'Lucky 13' : vengeance ? 'The Zero' : 'Card 0'}
                aria-pressed={on}
                disabled={cards.bust || (full && !on)}
                onClick={() => (lucky ? tapLucky() : tapCard(0))}
                data-special=""
                className="tabular relative h-11 rounded-[10px] border-2 text-[26px] font-black disabled:opacity-40"
                style={{ background: FLIP7.numberCard, borderColor: FLIP7.specialBorder, boxShadow: on ? ring : undefined }}
              >
                <span aria-hidden="true" style={stripedNumeral}>
                  {lucky ? 13 : 0}
                </span>
                {on && <Check />}
              </button>
            );
          }
          const on = cards.cards.includes(n);
          return (
            <button
              key={n}
              type="button"
              aria-label={`Card ${n}`}
              aria-pressed={on}
              disabled={cards.bust || (full && !on)}
              onClick={() => tapCard(n)}
              className="tabular relative h-11 rounded-[10px] border-[1.5px] text-[26px] font-black disabled:opacity-40"
              style={{ background: FLIP7.numberCard, borderColor: FLIP7.numberCardBorder, color: n === 13 ? FLIP7.numeral13 : FLIP7.numerals[n], boxShadow: on ? ring : undefined, ...outlined(1.5) }}
            >
              {n}
              {on && <Check />}
            </button>
          );
        })}
        {/* Flipmas: the Gift Card fills the two spaces after the last number tile (FR-8 AC-10). */}
        {giftCards && (
          <button
            type="button"
            data-gift-card=""
            aria-pressed={!!cards.giftCard}
            disabled={cards.bust}
            onClick={() => onChange(toggleGiftCard(cards))}
            className="relative col-span-2 h-11 rounded-[10px] border-[1.5px] px-2 text-[16px] font-extrabold disabled:opacity-40"
            style={{ background: FLIP7.giftCard, borderColor: FLIP7.giftCardBorder, color: FLIP7.giftCardText, boxShadow: cards.giftCard ? ring : undefined }}
          >
            <NoWrap>Gift Card +{GIFT_CARD}</NoWrap>
            {cards.giftCard && <Check />}
          </button>
        )}
      </div>
      {/* Modifiers: one row of 6 in every edition (Vengeance: ÷2 and the minus cards). */}
      {vengeance ? (
        <div className="grid grid-cols-6 gap-1.5">
          {[
            { key: '÷2', label: 'Divide by 2', on: !!cards.divideBy2, disabled: cards.bust, press: () => onChange(toggleDivideBy2(cards)) },
            ...MINUS_CARDS.map((m) => ({ key: `−${m}`, label: `Minus ${m}`, on: !!cards.minus?.includes(m), disabled: cards.bust && !brutal, press: () => onChange(toggleMinus(cards, m)) })),
          ].map((m) => (
            <button
              key={m.key}
              type="button"
              aria-label={m.label}
              aria-pressed={m.on}
              disabled={m.disabled}
              onClick={m.press}
              className="tabular relative h-11 rounded-[10px] border-[1.5px] text-[20px] font-black disabled:opacity-40"
              style={{ background: FLIP7.minusCard, borderColor: FLIP7.minusCardBorder, color: FLIP7.minusNumeral, boxShadow: m.on ? ring : undefined, ...outlined(1.2) }}
            >
              {m.key}
              {m.on && <Check />}
            </button>
          ))}
        </div>
      ) : (
      <div className="grid grid-cols-6 gap-1.5">
        {[...MODIFIERS.map((m) => ({ key: `+${m}`, on: cards.mods.includes(m), press: () => onChange(toggleMod(cards, m)) })), { key: '×2', on: cards.x2, press: () => onChange(toggleX2(cards)) }].map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={m.on}
            disabled={cards.bust}
            onClick={m.press}
            className="tabular relative h-11 rounded-[10px] border-[1.5px] text-[20px] font-black disabled:opacity-40"
            style={{ background: FLIP7.modifierCard, borderColor: FLIP7.modifierCardBorder, color: FLIP7.modifierNumeral, boxShadow: m.on ? ring : undefined, ...outlined(1.2) }}
          >
            {m.key}
            {m.on && <Check />}
          </button>
        ))}
      </div>
      )}
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" aria-pressed={raw.bust} onClick={onBust} className="h-11 rounded-[14px] text-[16px] font-extrabold" style={{ background: FLIP7.bust, color: FLIP7.bustText }}>
          <NoWrap>Bust</NoWrap>
        </button>
        <button type="button" onClick={() => onChange(blankCards)} className="h-11 rounded-[14px] border-[1.5px] border-text bg-bg text-[16px] font-bold text-text">
          <NoWrap>Clear</NoWrap>
        </button>
        <NextButton label={nextLabel} onClick={onNext} />
      </div>

    </div>
  );
}

/** Lucky 13 in the tile list (Vengeance). */
const LUCKY = -13;

/** The Zero and Lucky 13: a striped rainbow numeral with the dark outline (spec §6, Vengeance). */
const stripes = FLIP7.specialStripes;
const stripedNumeral: React.CSSProperties = {
  backgroundImage: `repeating-linear-gradient(135deg, ${stripes[0]} 0 4px, ${stripes[1]} 4px 8px, ${stripes[2]} 8px 12px, ${stripes[3]} 12px 13.5px, ${stripes[4]} 13.5px 17.5px)`,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
  WebkitTextStroke: `1.5px ${FLIP7.numeralOutline}`,
};

function NextButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-[14px] bg-btn text-[16px] font-extrabold text-btn-text">
      <NoWrap>{label}</NoWrap>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/** The ✓ badge on a selected card (mockup Flip7Cards), number or modifier. */
function Check() {
  return (
    <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full" style={{ background: 'var(--text)', WebkitTextStroke: '0' }} aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth="3.5" strokeLinecap="round">
        <path d="M5 12l5 5L19 7" />
      </svg>
    </span>
  );
}

/** One line under the panel header (NFR-6): only the leader's name may truncate. */
function Strip({ strip }: { strip: { before: string; name?: string; after?: string } }) {
  const text = `${strip.before}${strip.name ?? ''}${strip.after ?? ''}`;
  return (
    <p className="m-0 flex min-w-0 items-baseline rounded-[10px] bg-bg px-2.5 py-1 text-[14px] font-bold text-text" role="status" aria-label={text}>
      {/* Spaces at the edges of each piece would collapse between flex items: keep them. */}
      <NoWrap>{strip.before.replace(/ $/, '\u00a0')}</NoWrap>
      {strip.name && (
        <NoWrap truncate className="min-w-0">
          {strip.name}
        </NoWrap>
      )}
      {strip.after && <NoWrap className="shrink-0">{strip.after.replace(/^ /, '\u00a0')}</NoWrap>}
    </p>
  );
}
