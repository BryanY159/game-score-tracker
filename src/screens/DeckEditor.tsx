import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, IconButton } from '../components/Button';
import { BottomToolbar } from '../components/BottomToolbar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DeckCard } from '../components/DeckCard';
import { GameHeader } from '../components/GameChrome';
import { NoWrap } from '../components/NoWrap';
import { DeckColorGrid } from '../components/DeckColorGrid';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { SortableList } from '../components/SortableList';
import { Stepper } from '../components/Stepper';
import { db } from '../db/schema';
import { createDeck, DeckValidationError, getDeck, updateDeck } from '../db/repos/decks';
import { addRange, copyName, duplicateCards, duplicateType, nextColor, newType, rangePreview, roomLeft, setCount, totalCards, validLabel } from '../domain/decks/build';
import { MAX_CARDS, MAX_COUNT, MAX_LABEL, MAX_NAME, type CardType } from '../domain/decks/types';
import { handOrderOf, type HandOrder } from '../domain/decks/handOrder';
import {
  alwaysKept,
  AON_WARNING,
  DEFAULT_ACTION,
  DEFAULT_RULES,
  defaultMod,
  EFFECT_LABEL,
  fixedTarget,
  pickTwo,
  kindOf,
  normalizeAction,
  pointsOf,
  rulesOf,
  numberBadge,
  typeProblem,
  type ActionSpec,
  type CardKind,
  type DeckRules,
  type Effect,
  type Modifier,
  type OutTargets,
  GOES_TO,
  GOES_TO_LABEL,
  normalizeMod,
  outEligibleType,
  MAX_STEPS,
  normalizeStep,
  STEP_TARGET_LABEL,
  stepEffects,
  stepsOf,
  stepTargetsOffered,
  timesLabel,
  TIMES_MAX,
  TIMES_MIN,
  TIMES_STEP,
  withSteps,
  type Step,
} from '../domain/decks/rules/model';
import { DeckRulesTab } from './DeckRulesTab';
import { DECK_HUES, type DeckColor } from '../domain/decks/palette';
import { plural } from './Decks';
import { field, IntField, NumField, TimesField, toInt } from '../components/DeckFields';
import { Toggle } from '../components/Pickers';
import { labelNumber } from '../domain/decks/handOrder';

/** A hyphen typed before a number becomes the real minus sign the app uses ("−5"). */
export function normalizeLabel(label: string): string {
  return label.trim().replace(/^-(?=\d)/, '−');
}

/** The editor starts fresh for each deck (Duplicate opens the copy in place of the original). */
export function DeckEditorRoute() {
  const { deckId } = useParams();
  return <DeckEditor key={deckId ?? 'new'} />;
}

/** FR-21 AC-5: create (`/decks/new`) or edit (`/decks/:deckId/edit`) a custom deck. */
function DeckEditor() {
  const { deckId } = useParams();
  const navigate = useNavigate();
  const isNew = !deckId;
  const [loaded, setLoaded] = useState<{ name: string; cards: CardType[]; handOrder: HandOrder; rules: DeckRules } | null>(
    isNew ? { name: 'New deck', cards: [], handOrder: 'draw', rules: DEFAULT_RULES } : null,
  );
  const [name, setName] = useState('New deck');
  const [rows, setRows] = useState<CardType[]>([]);
  const [handOrder, setHandOrder] = useState<HandOrder>('draw');
  const [rules, setRules] = useState<DeckRules>(DEFAULT_RULES);
  const [tab, setTab] = useState<'cards' | 'rules'>('cards');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [rowMenu, setRowMenu] = useState<CardType | null>(null);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dupConfirm, setDupConfirm] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (isNew) return;
    void getDeck(db, deckId!).then((d) => {
      if (!d) return setMissing(true);
      setLoaded({ name: d.name, cards: d.cards, handOrder: handOrderOf(d), rules: rulesOf(d) });
      setRules(rulesOf(d));
      setName(d.name);
      setHandOrder(handOrderOf(d));
      setRows(d.cards);
    });
  }, [deckId, isNew]);

  const dirty = useMemo(
    () =>
      !!loaded &&
      (name !== loaded.name || handOrder !== loaded.handOrder || JSON.stringify(rules) !== JSON.stringify(loaded.rules) || JSON.stringify(rows) !== JSON.stringify(loaded.cards)),
    [loaded, name, rows, handOrder, rules],
  );
  const total = totalCards(rows);
  const full = roomLeft(rows) === 0;
  const change = (next: CardType[]) => {
    setRows(next);
    setError('');
  };

  if (missing) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <GameHeader title="Deck not found" backTo="/decks" />
      </div>
    );
  }
  if (!loaded) return null;

  // Untouched rules are stored as none, like an older deck.
  const storedRules = JSON.stringify(rules) === JSON.stringify(DEFAULT_RULES) ? null : rules;
  async function save() {
    try {
      if (isNew) await createDeck(db, { name, cards: rows, handOrder, rules: storedRules });
      else await updateDeck(db, deckId!, { name, cards: rows, handOrder, rules: storedRules });
      navigate('/decks');
    } catch (e) {
      if (e instanceof DeckValidationError) setError(e.message);
      else throw e;
    }
  }
  async function duplicateDeck() {
    setDupConfirm(false);
    try {
      const cards = duplicateCards(rows);
      // The copy's card types get new ids: keep the bust card pointing at its copy.
      const bustType = storedRules?.bustType ? (cards[rows.findIndex((r) => r.id === storedRules.bustType)]?.id ?? null) : null;
      const copy = await createDeck(db, { name: copyName(name), cards, handOrder, rules: storedRules && { ...storedRules, bustType } });
      navigate(`/decks/${copy.id}/edit`, { replace: true });
    } catch (e) {
      if (e instanceof DeckValidationError) setError(e.message);
      else throw e;
    }
  }

  const editingRow = rows.find((r) => r.id === editing) ?? null;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
      <GameHeader title={isNew ? 'New deck' : 'Edit deck'} onBack={() => (dirty ? setLeaving(true) : navigate('/decks'))} />
      <div className="flex flex-1 flex-col gap-4 px-4 pb-6">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-bold text-text-2">Name</span>
          <input
            value={name}
            maxLength={MAX_NAME}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            className={field}
          />
        </label>
        <Segmented
          label="Deck editor"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cards', label: 'Cards' },
            { value: 'rules', label: rules.useRules ? 'Rules · On' : 'Rules' },
          ]}
        />
        {tab === 'cards' ? (
          <>
            <div className="flex flex-col gap-1">
              <NoWrap className="text-[13px] font-bold text-text-2">Hand order</NoWrap>
              <Segmented
                label="Hand order"
                value={handOrder}
                onChange={setHandOrder}
                columns={3}
                options={[
                  { value: 'draw', label: 'Draw order' },
                  { value: 'high', label: 'High to low' },
                  { value: 'low', label: 'Low to high' },
                ]}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2" aria-live="polite">
              <NoWrap className="tabular text-[17px] font-extrabold" data-testid="deck-total">
                {plural(total, 'card')}
              </NoWrap>
              {full && <NoWrap className="text-[14px] font-bold text-text-2">{MAX_CARDS} cards max</NoWrap>}
            </div>
            {rows.length > 0 ? (
              <SortableList
                items={rows}
                getId={(r) => r.id}
                getLabel={(r) => (r.label ? `card ${r.label}` : 'card with no label')}
                onReorder={change}
                render={(r) => (
                  <div className="flex flex-col" data-type-row={r.label}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(r.id)}
                        aria-label={r.label ? `Edit card ${r.label}` : 'Edit card with no label'}
                        className="flex h-[60px] shrink-0 items-center rounded-[10px]"
                      >
                        <DeckCard label={r.label} color={r.color} badge={numberBadge(r)} />
                      </button>
                      {/* FR-22: what the card does, when it isn't a plain Number worth its label. */}
                      <NoWrap className="min-w-0 flex-1 text-[14px] font-bold text-text-2" data-kind-tag="">
                        {kindTag(r)}
                      </NoWrap>
                      <Stepper
                        value={r.count}
                        min={0}
                        max={Math.min(MAX_COUNT, r.count + roomLeft(rows))}
                        label={`${r.label || 'unlabeled'} cards`}
                        typeable
                        scrollSafe
                        onChange={(v) => change(setCount(rows, r.id, v))}
                      />
                      <IconButton label={r.label ? `More for card ${r.label}` : 'More for card with no label'} onClick={() => setRowMenu(r)}>
                        <span aria-hidden="true" className="text-xl leading-none font-extrabold">
                          ⋯
                        </span>
                      </IconButton>
                    </div>
                    {/* AC-5a: an empty label can't be saved. Its own line, so it never squeezes the row (NFR-6). */}
                    {!r.label && <NoWrap className="text-[14px] font-extrabold text-red">Add a label</NoWrap>}
                  </div>
                )}
              />
            ) : (
              <p className="m-0 rounded-[20px] bg-surface px-4 py-6 text-center text-[15px] text-text-2">Add cards one at a time, or a range of numbers.</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  // FR-21 AC-5a: the new card's label sheet opens at once, empty and focused.
                  const t = newType(rows);
                  change([...rows, t]);
                  setEditing(t.id);
                }}
              >
                Add card
              </Button>
              <Button variant="outline" disabled={full} onClick={() => setRangeOpen(true)}>
                Add range
              </Button>
            </div>
          </>
        ) : (
          <DeckRulesTab
            rules={rules}
            types={rows}
            onChange={(r) => {
              setRules(r);
              setError('');
            }}
          />
        )}
        {error && (
          <p role="alert" className="m-0 text-[15px] font-bold text-text">
            {error}
          </p>
        )}
      </div>
      <BottomToolbar>
        {!isNew && (
          <Button variant="secondary" onClick={() => (dirty ? setDupConfirm(true) : duplicateDeck())}>
            Duplicate
          </Button>
        )}
        <Button className="flex-1" onClick={save}>
          Save
        </Button>
      </BottomToolbar>

      {editingRow && (
        <CardSheet
          row={editingRow}
          bonusOn={rules.bonus !== null}
          outMode={rules.useRules ? rules.outTargets : 'off'}
          maxCount={Math.min(MAX_COUNT, editingRow.count + roomLeft(rows))}
          onClose={() => setEditing(null)}
          onSave={(patch) => change(rows.map((r) => (r.id === editingRow.id ? { ...r, ...patch } : r)))}
        />
      )}
      {rowMenu && (
        <Sheet title={rowMenu.label ? `Card ${rowMenu.label}` : 'Card with no label'} onClose={() => setRowMenu(null)} closeLabel="Close">
          <div className="flex flex-col gap-2 pb-2">
            <Button
              variant="secondary"
              onClick={() => {
                change(duplicateType(rows, rowMenu.id));
                setRowMenu(null);
              }}
            >
              Duplicate
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                change(rows.filter((r) => r.id !== rowMenu.id));
                setRowMenu(null);
              }}
            >
              Delete
            </Button>
          </div>
        </Sheet>
      )}
      {rangeOpen && (
        <RangeSheet
          rows={rows}
          onClose={() => setRangeOpen(false)}
          onAdd={(next) => {
            change(next);
            setRangeOpen(false);
          }}
        />
      )}
      {leaving && (
        <ConfirmDialog
          title="Leave without saving?"
          body="Your changes to this deck will be lost."
          confirmLabel="Leave"
          onCancel={() => setLeaving(false)}
          onConfirm={() => navigate('/decks')}
        />
      )}
      {dupConfirm && (
        <ConfirmDialog
          title="Duplicate with your changes?"
          body={`The copy gets your changes. ${loaded.name} stays as it was last saved.`}
          confirmLabel="Duplicate"
          onCancel={() => setDupConfirm(false)}
          onConfirm={duplicateDeck}
        />
      )}
    </div>
  );
}

const SHORT_EFFECT: Record<Effect, string> = {
  give: 'Give',
  skip: 'Skip',
  drawN: 'Draw',
  putOut: 'Put out',
  shield: 'Shield',
  drawAgain: 'Again',
  swap: 'Swap',
  discard: 'Discard',
  steal: 'Steal',
  allOrNothing: 'All in',
  discardAll: 'Clear',
  bonus: 'Bonus',
};
const signedText = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
/** A step in short: "Draw 2", "+10 bonus", "Put out". */
const stepTag = (s: Step) => (s.effect === 'drawN' ? `Draw ${s.n ?? 2}` : s.effect === 'bonus' ? `${signedText(s.n ?? 0)} bonus` : SHORT_EFFECT[s.effect]);
/** A short tag for a card row: "12 pts", "×2", "+4", "Skip", "Draw 2". Empty for a Number worth its label. */
export function kindTag(t: CardType): string {
  const k = kindOf(t);
  if (k === 'modifier') return t.mod ? (t.mod.op === 'times' ? timesLabel(t.mod.n) : signedText(t.mod.n)) : '';
  if (k === 'action') {
    if (!t.action) return '';
    // A combo: "2 steps" (the sheet lists them); a full list doesn't fit the row (NFR-6).
    const steps = stepsOf(t.action);
    const tag = steps.length > 1 ? `${steps.length} steps` : stepTag(steps[0]!);
    return typeof t.action.asNumber === 'number' ? `${tag} · ${t.action.asNumber}` : tag;
  }
  return t.points !== undefined && t.points !== pointsOf({ label: t.label }) ? `${t.points} pts` : '';
}

/** FR-22 AC-2: one card type's properties: label, color, count and kind (Number, Modifier, Action). */
function CardSheet({
  row,
  maxCount,
  bonusOn,
  outMode,
  onClose,
  onSave,
}: {
  row: CardType;
  maxCount: number;
  /** The deck's unique numbers bonus is on (All or nothing needs it). */
  bonusOn: boolean;
  /** Cards can target out players (AC-3): Per card shows the card's own toggle. */
  outMode: OutTargets;
  onClose: () => void;
  onSave: (patch: Partial<CardType>) => void;
}) {
  const [label, setLabel] = useState(row.label);
  const [color, setColor] = useState<DeckColor>(row.color);
  const [count, setCount] = useState(row.count);
  const [kind, setKind] = useState<CardKind>(kindOf(row));
  // Points stay "from the label" until they're edited.
  const [points, setPoints] = useState<number | undefined>(row.points);
  const [mod, setMod] = useState<Modifier>(row.mod ?? defaultMod(row.label));
  const [action, setAction] = useState<ActionSpec>(normalizeAction(row.action ?? DEFAULT_ACTION));
  const armed = useRef(false);
  const clean = normalizeLabel(label);
  // An empty label may be kept for now (the row then says "Add a label"); Save refuses it.
  const labelOk = clean === '' || validLabel(clean);
  const patch: Partial<CardType> = {
    label: clean,
    color,
    count,
    kind,
    points: kind === 'number' ? points : row.points,
    mod: kind === 'modifier' ? normalizeMod(mod) : row.mod,
    action: kind === 'action' ? normalizeAction(action) : row.action,
  };
  const problem = typeProblem({ ...row, ...patch } as CardType);
  const ok = labelOk && !problem;
  const done = () => {
    if (!ok) return;
    onSave(patch);
    onClose();
  };
  // ×N: a label still at its default ("×2", or empty) follows the value, where it fits (4 characters).
  const setTimes = (m: Modifier) => {
    const was = mod.op === 'times' ? timesLabel(mod.n) : null;
    const next = m.op === 'times' && !Number.isNaN(m.n) ? timesLabel(m.n) : null;
    if (next && (clean === '' || clean === was) && next.length <= MAX_LABEL) setLabel(next);
    setMod(m);
  };
  // FR-22 AC-2 (2026-12-31): the Steps list. One step is open for editing at a time.
  const steps = stepsOf(action);
  // A combo opens with its steps collapsed, so the list reads at a glance.
  const [open, setOpen] = useState(steps.length > 1 ? -1 : 0);
  const setSteps = (st: Step[]) => setAction(withSteps(action, st.map(normalizeStep)));
  const setStep = (i: number, st: Step) => setSteps(steps.map((x, k) => (k === i ? st : x)));
  const move = (i: number, d: -1 | 1) => {
    const st = [...steps];
    [st[i], st[i + d]] = [st[i + d]!, st[i]!];
    setSteps(st);
    setOpen(i + d);
  };
  // Per card: "Can target players who are out", on eligible cards only (hidden under Off and All).
  const outToggle = outMode === 'perCard' && outEligibleType({ kind, mod: normalizeMod(mod), action: normalizeAction(action) }) && (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <NoWrap className="min-w-0 text-[16px] font-bold">Can target players who are out</NoWrap>
      <Toggle
        checked={kind === 'modifier' ? !!mod.targetOut : steps.some((x) => x.targetOut)}
        label="Can target players who are out"
        // On a combo it applies to every step that can target out players.
        onChange={(v) => (kind === 'modifier' ? setMod({ ...mod, targetOut: v }) : setSteps(steps.map((x) => ({ ...x, targetOut: v }))))}
      />
    </div>
  );
  return (
    <Sheet
      title="Edit card"
      onClose={onClose}
      footer={
        <Button className="flex-1" disabled={!ok} onClick={done}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex items-center gap-3">
          <DeckCard label={ok ? clean : row.label} color={color} badge={kind === 'action' ? numberBadge({ kind, action }) : undefined} />
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[13px] font-bold text-text-2">Label, up to {MAX_LABEL} characters</span>
            <input
              value={label}
              // AC-5a: focused at once (the keyboard opens), with all of an existing label selected
              // so typing replaces it.
              autoFocus
              placeholder="?"
              onFocus={(e) => {
                e.currentTarget.select();
                armed.current = true;
              }}
              // The first tap after focusing would put the caret where you tapped: select all instead.
              // Later taps place the caret as usual.
              onPointerUp={(e) => {
                if (!armed.current) return;
                armed.current = false;
                const el = e.currentTarget;
                requestAnimationFrame(() => el.select());
              }}
              autoComplete="off"
              autoCapitalize="off"
              enterKeyHint="done"
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && done()}
              className={`${field} placeholder:text-text-2`}
            />
          </label>
        </div>
        {!labelOk && <p className="m-0 text-[14px] font-bold text-text-2">Use 1 to {MAX_LABEL} characters.</p>}
        <DeckColorGrid value={color} onChange={setColor} />
        <div className="flex items-center justify-between gap-3">
          <NoWrap className="text-[13px] font-bold text-text-2">Count</NoWrap>
          <Stepper value={count} min={0} max={maxCount} label={`${clean || 'unlabeled'} cards`} typeable scrollSafe onChange={setCount} />
        </div>
        <div className="flex flex-col gap-2">
          <NoWrap className="text-[13px] font-bold text-text-2">Kind (used when the deck has rules)</NoWrap>
          <Segmented
            label="Kind"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'number', label: 'Number' },
              { value: 'modifier', label: 'Modifier' },
              { value: 'action', label: 'Action' },
            ]}
          />
        </div>
        {kind === 'number' && <NumField label="Points" signed value={points ?? pointsOf({ label: clean })} onChange={(n) => setPoints(n)} />}
        {kind === 'modifier' && (
          <div className="flex flex-col gap-2">
            <Segmented
              label="Modifier"
              value={mod.op}
              onChange={(op) => setTimes({ ...mod, op, n: op === 'times' ? 2 : mod.op === 'plus' ? mod.n : 1 })}
              options={[
                { value: 'plus', label: '+N' },
                { value: 'times', label: '×N' },
              ]}
            />
            {mod.op === 'plus' ? (
              <NumField label="N (−99 to 99)" signed value={mod.n} onChange={(n) => setMod({ ...mod, n })} />
            ) : (
              <TimesField label="N (−5 to 5)" min={TIMES_MIN} max={TIMES_MAX} step={TIMES_STEP} value={mod.n} onChange={(n) => setTimes({ ...mod, n })} />
            )}
            <NoWrap className="text-[13px] font-bold text-text-2">Goes to</NoWrap>
            <Segmented
              label="Goes to"
              value={mod.goesTo ?? 'self'}
              onChange={(goesTo) => setMod({ ...mod, goesTo })}
              columns={2}
              options={GOES_TO.map((t) => ({ value: t, label: GOES_TO_LABEL[t] }))}
            />
            {outToggle}
          </div>
        )}
        {kind === 'action' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2" data-steps="">
              <NoWrap className="text-[13px] font-bold text-text-2">Steps</NoWrap>
              {steps.map((st, i) => (
                <StepEditor
                  key={i}
                  i={i}
                  of={steps.length}
                  step={st}
                  open={open === i}
                  bonusOn={bonusOn}
                  onOpen={() => setOpen(i)}
                  onChange={(x) => setStep(i, x)}
                  onUp={i > 0 ? () => move(i, -1) : undefined}
                  onDown={i < steps.length - 1 ? () => move(i, 1) : undefined}
                  onDelete={
                    steps.length > 1
                      ? () => {
                          setSteps(steps.filter((_, k) => k !== i));
                          setOpen(Math.max(0, Math.min(open, steps.length - 2)));
                        }
                      : undefined
                  }
                />
              ))}
              {steps.length < MAX_STEPS && steps[0]!.effect !== 'shield' && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSteps([...steps, { effect: 'putOut', target: 'same1' }]);
                    setOpen(steps.length);
                  }}
                >
                  Add step
                </Button>
              )}
            </div>
            {alwaysKept(action.effect) && steps.length === 1 ? (
              <p className="m-0 text-[14px] text-text-2">Always kept: it cancels your next bust by itself.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <NoWrap className="text-[13px] font-bold text-text-2">When drawn</NoWrap>
                <Segmented
                  label="When drawn"
                  value={action.when}
                  onChange={(when) => setAction({ ...action, when })}
                  options={[
                    { value: 'now', label: 'Resolve now' },
                    { value: 'keep', label: 'Keep' },
                  ]}
                />
              </div>
            )}
            <div className="flex min-h-11 items-center justify-between gap-3">
              <NoWrap className="min-w-0 text-[16px] font-bold">Also counts as a number</NoWrap>
              <Toggle
                checked={action.asNumber !== undefined}
                label="Also counts as a number"
                onChange={(v) => setAction(v ? { ...action, asNumber: labelNumber(clean) ?? 0 } : (({ asNumber: _a, ...rest }) => (void _a, rest))(action))}
              />
            </div>
            {action.asNumber !== undefined && <NumField label="Number value (−99 to 999)" signed value={action.asNumber} onChange={(n) => setAction({ ...action, asNumber: n })} />}
            {outToggle}
          </div>
        )}
        {problem && (
          <p role="alert" className="m-0 text-[14px] font-bold text-text">
            {problem}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/**
 * One step of an action card (FR-22 AC-2, 2026-12-31): a row with its summary and its Up, Down and
 * Delete buttons; open, it shows the step's Effect, its settings and its Target.
 */
function StepEditor({
  i,
  of,
  step,
  open,
  bonusOn,
  onOpen,
  onChange,
  onUp,
  onDown,
  onDelete,
}: {
  i: number;
  of: number;
  step: Step;
  open: boolean;
  bonusOn: boolean;
  onOpen: () => void;
  onChange: (s: Step) => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete?: () => void;
}) {
  const n = i + 1;
  const targets = stepTargetsOffered(step.effect, i);
  const icon = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg text-text disabled:opacity-30';
  const summary = fixedTarget(step.effect) ? stepTag(step) : pickTwo(step.effect) ? `${stepTag(step)} · Any two` : `${stepTag(step)} · ${STEP_TARGET_LABEL[step.target]}`;
  return (
    <div className="flex flex-col gap-2 rounded-[16px] bg-surface p-2" data-step={n}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Step ${n}: ${summary}`}
        onClick={onOpen}
        className="flex h-11 min-w-0 items-center gap-2 rounded-[12px] px-2 text-left"
      >
        <NoWrap className="shrink-0 text-[15px] font-extrabold">{`Step ${n}`}</NoWrap>
        <NoWrap truncate data-user-text="" className="text-[15px] font-bold text-text-2">
          {summary}
        </NoWrap>
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-1 pb-1">
          <div role="radiogroup" aria-label={`Step ${n} effect`} className="flex flex-col gap-1">
            <NoWrap className="text-[13px] font-bold text-text-2">Effect</NoWrap>
            {stepEffects(i, of).map((e) => (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={step.effect === e}
                onClick={() => onChange(normalizeStep({ ...step, effect: e }, i))}
                className={`flex h-11 items-center justify-between gap-2 rounded-[12px] px-3 text-left text-[15px] ${step.effect === e ? 'bg-bg font-extrabold' : 'font-bold'}`}
              >
                <NoWrap className="min-w-0">{EFFECT_LABEL[e]}</NoWrap>
                {step.effect === e && (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                    <path d="M5 12l5 5L19 7" />
                  </svg>
                )}
              </button>
            ))}
          </div>
          {step.effect === 'drawN' && <NumField label="N (1 to 5)" value={step.n ?? NaN} onChange={(v) => onChange({ ...step, n: v })} />}
          {step.effect === 'bonus' && <NumField label="Points (−99 to 99)" signed value={step.n ?? NaN} onChange={(v) => onChange({ ...step, n: v })} />}
          {step.effect === 'discardAll' && (
            <div className="flex flex-col gap-2">
              <NoWrap className="text-[13px] font-bold text-text-2">Discard</NoWrap>
              <Segmented
                label="Discard"
                value={step.discardWhat ?? 'all'}
                onChange={(discardWhat) => onChange({ ...step, discardWhat })}
                options={[
                  { value: 'all', label: 'Everything' },
                  { value: 'numbers', label: 'Number cards only' },
                ]}
              />
            </div>
          )}
          {step.effect === 'allOrNothing' && !bonusOn && (
            <p role="status" className="m-0 rounded-[12px] bg-bg px-3 py-2 text-[14px] font-bold text-text" data-warning="">
              {AON_WARNING}
            </p>
          )}
          {pickTwo(step.effect) && (
            <div className="flex flex-col gap-1" data-pick-two="">
              <NoWrap className="text-[13px] font-bold text-text-2">Target</NoWrap>
              <NoWrap className="text-[16px] font-bold">Pick any two players</NoWrap>
            </div>
          )}
          {!fixedTarget(step.effect) && !pickTwo(step.effect) && (
            <div className="flex flex-col gap-2">
              <NoWrap className="text-[13px] font-bold text-text-2">Target</NoWrap>
              <Segmented
                label={`Step ${n} target`}
                value={step.target}
                onChange={(target) => onChange({ ...step, target })}
                columns={targets.length === 3 ? 3 : 2}
                options={targets.map((t) => ({ value: t, label: STEP_TARGET_LABEL[t] }))}
              />
            </div>
          )}
          {of > 1 && (
            <div className="flex justify-end gap-2">
              <button type="button" aria-label={`Move step ${n} up`} disabled={!onUp} onClick={onUp} className={icon}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
              <button type="button" aria-label={`Move step ${n} down`} disabled={!onDown} onClick={onDown} className={icon}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              <button type="button" aria-label={`Delete step ${n}`} disabled={!onDelete} onClick={onDelete} className={icon}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** AC-5 Add range: from, to, step, a count each, a prefix or suffix, one color or a palette cycle. */
function RangeSheet({ rows, onClose, onAdd }: { rows: CardType[]; onClose: () => void; onAdd: (rows: CardType[]) => void }) {
  const [from, setFrom] = useState('0');
  const [to, setTo] = useState('10');
  const [step, setStep] = useState('1');
  const [count, setCount] = useState('1');
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [mode, setMode] = useState<'one' | 'cycle'>('one');
  const [color, setColor] = useState<DeckColor>(nextColor(rows));
  const res = addRange(rows, { from: toInt(from), to: toInt(to), step: toInt(step), count: toInt(count), prefix, suffix, color: mode === 'cycle' ? 'cycle' : color, start: color });
  const added = res.ok ? res.types.slice(rows.length) : [];
  return (
    <Sheet
      title="Add range"
      onClose={onClose}
      footer={
        <Button className="flex-1" disabled={!res.ok} onClick={() => res.ok && onAdd(res.types)}>
          Add
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <IntField label="From" value={from} onChange={setFrom} signed />
          <IntField label="To" value={to} onChange={setTo} signed />
          <IntField label="Step" value={step} onChange={setStep} />
          <IntField label="Count each" value={count} onChange={setCount} />
          <label className="flex min-w-0 flex-col gap-1">
            <NoWrap className="text-[13px] font-bold text-text-2">Prefix</NoWrap>
            <input value={prefix} maxLength={3} autoComplete="off" autoCapitalize="off" placeholder="e.g. +" onChange={(e) => setPrefix(e.target.value)} className={field} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <NoWrap className="text-[13px] font-bold text-text-2">Suffix</NoWrap>
            <input value={suffix} maxLength={3} autoComplete="off" autoCapitalize="off" placeholder="e.g. ×" onChange={(e) => setSuffix(e.target.value)} className={field} />
          </label>
        </div>
        <Segmented
          label="Range color"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'one', label: 'One color' },
            { value: 'cycle', label: 'Cycle colors' },
          ]}
        />
        {mode === 'cycle' && <NoWrap className="text-[13px] font-bold text-text-2">Starting color</NoWrap>}
        {/* Cycle colors steps through the 20 hues, so only they can start it. */}
        <DeckColorGrid value={color} onChange={setColor} colors={mode === 'cycle' ? DECK_HUES : undefined} label={mode === 'cycle' ? 'Starting color' : 'Color'} />
        <div className="flex min-h-[60px] items-center gap-1.5 overflow-hidden" aria-hidden="true">
          {added.slice(0, 8).map((t) => (
            <DeckCard key={t.id} label={t.label} color={t.color} size="sm" />
          ))}
        </div>
        <p className="m-0 text-[15px] font-bold" role="status" data-testid="range-preview">
          {res.ok ? rangePreview({ ok: true, types: added, labels: res.labels }) : res.error}
        </p>
      </div>
    </Sheet>
  );
}
