import type { ReactNode } from 'react';
import { DeckCard } from '../components/DeckCard';
import { NumField } from '../components/DeckFields';
import { NoWrap } from '../components/NoWrap';
import { Toggle } from '../components/Pickers';
import { Segmented } from '../components/Segmented';
import { rulesWarning, type DeckRules } from '../domain/decks/rules/model';
import { regretOn } from '../domain/decks/rules/regret';
import type { CardType } from '../domain/decks/types';

/** A titled group of options. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-[20px] bg-surface px-4 py-3" aria-label={title}>
      <NoWrap className="text-[13px] font-extrabold tracking-wide text-text-2 uppercase">{title}</NoWrap>
      {children}
    </section>
  );
}
/** One on/off option; what it needs (an N, a choice) shows under it while it's on. */
function Option({ label, on, onChange, children }: { label: string; on: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <NoWrap className="min-w-0 text-[16px] font-bold">{label}</NoWrap>
        <Toggle checked={on} onChange={onChange} label={label} />
      </div>
      {on && children}
    </div>
  );
}
const Note = ({ children }: { children: ReactNode }) => <p className="m-0 text-[14px] text-text-2">{children}</p>;

/** FR-22 AC-3: the Rules tab. Everything below Use rules is disabled until it's on. */
export function DeckRulesTab({ rules, onChange, types }: { rules: DeckRules; onChange: (r: DeckRules) => void; types: CardType[] }) {
  const set = (patch: Partial<DeckRules>) => onChange({ ...rules, ...patch });
  const off = !rules.useRules;
  const bustable = types.filter((t) => t.count > 0);
  return (
    <div className="flex flex-col gap-3" data-testid="rules-tab">
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-[20px] bg-surface px-4 py-2">
        <NoWrap className="text-[17px] font-extrabold">Use rules</NoWrap>
        <Toggle checked={rules.useRules} onChange={(v) => set({ useRules: v })} label="Use rules" />
      </div>
      <Note>
        {off
          ? 'Off: the table works as it does now, with no score kept. Turn on to keep score and save games.'
          : 'The table follows these rules, keeps score and saves each game to History.'}
      </Note>
      {rulesWarning(rules, types) && (
        <p role="status" className="m-0 rounded-[12px] bg-surface px-4 py-3 text-[15px] font-bold text-text" data-warning="">
          {rulesWarning(rules, types)}
        </p>
      )}
      <fieldset disabled={off} className={`m-0 flex min-w-0 flex-col gap-3 border-0 p-0 ${off ? 'opacity-45' : ''}`}>
        <Section title="Turns">
          <Segmented
            label="Turns"
            value={rules.turns}
            onChange={(v) => set({ turns: v })}
            options={[
              { value: 'one', label: 'One draw' },
              { value: 'untilStay', label: 'Until you stay' },
            ]}
          />
          <Note>{rules.turns === 'one' ? 'One card a turn. Hold your area to stay.' : 'Keep drawing until you hold to stay, or bust.'}</Note>
        </Section>

        <Section title="Bust">
          <Option label="Duplicate number" on={rules.bustDuplicate !== null} onChange={(v) => set({ bustDuplicate: v ? 'points' : null })}>
            <Segmented
              label="Compare duplicates"
              value={rules.bustDuplicate ?? 'points'}
              onChange={(v) => set({ bustDuplicate: v })}
              options={[
                { value: 'points', label: 'By points' },
                { value: 'label', label: 'By label' },
              ]}
            />
          </Option>
          <Option label="Round total over N" on={rules.bustOver !== null} onChange={(v) => set({ bustOver: v ? 30 : null })}>
            <NumField label="N" value={rules.bustOver ?? NaN} onChange={(n) => set({ bustOver: n })} />
          </Option>
          <Option label="Drawing a card" on={rules.bustType !== null} onChange={(v) => set({ bustType: v ? (bustable[0]?.id ?? '') : null })}>
            {bustable.length ? (
              <div role="radiogroup" aria-label="The card that busts" className="flex flex-wrap gap-1.5">
                {bustable.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={rules.bustType === t.id}
                    aria-label={`Bust on ${t.label || 'the card with no label'}`}
                    onClick={() => set({ bustType: t.id })}
                    className="flex h-11 min-w-11 items-center justify-center rounded-[10px]"
                    style={{ boxShadow: rules.bustType === t.id ? '0 0 0 3px var(--surface), 0 0 0 5px var(--text)' : undefined }}
                  >
                    <DeckCard label={t.label} color={t.color} size="sm" />
                  </button>
                ))}
              </div>
            ) : (
              <Note>Add cards first.</Note>
            )}
          </Option>
          <div className="flex flex-col gap-2">
            <NoWrap className="text-[13px] font-bold text-text-2">Bust score</NoWrap>
            <Segmented
              label="Bust score"
              value={rules.bustKeepPct === 0 ? 'zero' : 'keep'}
              onChange={(v) => set({ bustKeepPct: v === 'zero' ? 0 : 50 })}
              options={[
                { value: 'zero', label: 'Score 0' },
                { value: 'keep', label: 'Keep a %' },
              ]}
            />
            {rules.bustKeepPct !== 0 && <NumField label="Keep %" value={rules.bustKeepPct} onChange={(n) => set({ bustKeepPct: n })} />}
          </div>
          <Option label="Negatives count on a bust" on={rules.negOnBust} onChange={(v) => set({ negOnBust: v })}>
            <Note>Negative modifiers and negative Bonus points still count on a bust, and can be given to busted players.</Note>
          </Option>
        </Section>

        <Section title="Round ends">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <NoWrap className="min-w-0 text-[16px] font-bold">Everyone is out</NoWrap>
            <NoWrap className="text-[14px] font-bold text-text-2">Always</NoWrap>
          </div>
          <Option label="Someone has N numbers" on={rules.endNumbers !== null} onChange={(v) => set({ endNumbers: v ? 7 : null })}>
            <NumField label="N" value={rules.endNumbers ?? NaN} onChange={(n) => set({ endNumbers: n })} />
          </Option>
          <Option label="The deck runs out" on={rules.endDeckOut} onChange={(v) => set({ endDeckOut: v })}>
            <Note>An empty deck ends the round instead of reshuffling.</Note>
          </Option>
        </Section>

        <Section title="Scoring">
          <Option label="Unique numbers bonus" on={rules.bonus !== null} onChange={(v) => set({ bonus: v ? { n: 7, x: 15 } : null })}>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="N different" value={rules.bonus?.n ?? NaN} onChange={(n) => set({ bonus: { n, x: rules.bonus?.x ?? 15 } })} />
              <NumField label="Bonus +X" value={rules.bonus?.x ?? NaN} onChange={(x) => set({ bonus: { n: rules.bonus?.n ?? 7, x } })} />
            </div>
            <Note>Holding N Number cards with different values ends the round at once.</Note>
            <NoWrap className="text-[13px] font-bold text-text-2">Bonus goes to</NoWrap>
            <Segmented
              label="Bonus goes to"
              value={rules.bonusTo}
              onChange={(v) => set({ bonusTo: v })}
              options={[
                { value: 'self', label: 'Yourself' },
                { value: 'choice', label: 'Your choice' },
              ]}
            />
            {rules.bonusTo === 'choice' && <Note>Take +X, or give −X to any other player, after the round is scored.</Note>}
          </Option>
          <div className="flex flex-col gap-2">
            <NoWrap className="text-[13px] font-bold text-text-2">×N multiplies</NoWrap>
            <Segmented
              label="×N multiplies"
              value={rules.scope}
              onChange={(v) => set({ scope: v })}
              options={[
                { value: 'numbers', label: 'Number cards' },
                { value: 'total', label: 'Whole total' },
              ]}
            />
          </div>
        </Section>

        <Section title="Game end">
          <Segmented
            label="Game ends at"
            value={rules.end.kind}
            onChange={(k) => set({ end: { kind: k, n: k === 'target' ? 200 : 5 } })}
            options={[
              { value: 'target', label: 'Target score' },
              { value: 'rounds', label: 'Rounds' },
            ]}
          />
          <NumField label={rules.end.kind === 'target' ? 'Target score' : 'Rounds'} value={rules.end.n} onChange={(n) => set({ end: { ...rules.end, n } })} />
          <div className="flex flex-col gap-2">
            <NoWrap className="text-[13px] font-bold text-text-2">Winner</NoWrap>
            <Segmented
              label="Winner"
              value={rules.winner}
              onChange={(v) => set({ winner: v })}
              options={[
                { value: 'high', label: 'Highest' },
                { value: 'low', label: 'Lowest' },
              ]}
            />
          </div>
          <Note>A tie for the win plays one more round, until there's no tie.</Note>
        </Section>

        <Section title="Action cards">
          <Option label="Shields can be stolen" on={rules.stealShields} onChange={(v) => set({ stealShields: v })} />
          <Note>{rules.stealShields ? 'Steal and Swap can take a Shield.' : "Steal and Swap can't take a Shield. A hand of only Shields has nothing to take."}</Note>
        </Section>

        <Section title="Cards can target out players">
          <Segmented
            label="Cards can target out players"
            value={rules.outTargets}
            onChange={(v) => set({ outTargets: v })}
            columns={3}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'all', label: 'All cards' },
              { value: 'perCard', label: 'Per card' },
            ]}
          />
          <Note>
            {rules.outTargets === 'off'
              ? 'Only players still in can be targeted.'
              : rules.outTargets === 'all'
                ? 'Swap, Steal, Give, Draw N, Discard, Discard all and modifiers that go to a player can target players who stayed or were put out. Never a player who busted.'
                : 'Each of those cards has its own "Can target players who are out" setting. Never a player who busted.'}
          </Note>
        </Section>

        <Section title="Stays">
          <Option label="Regret tracker" on={regretOn(rules)} onChange={(v) => set({ regret: v })} />
          <Note>When a player stays, the next card is noted. Once it's drawn, their area shows whether staying was a good call or a regret.</Note>
        </Section>

        <Section title="Manual actions">
          <Option label="Allow manual actions" on={rules.allowManual} onChange={(v) => set({ allowManual: v })} />
          <Note>
            {rules.allowManual
              ? 'Discard, Give, Deal to, Put out and Skip stay available. Each use is marked manual in the round.'
              : 'Only rules and action cards move cards or change turns. Undo and hold to stay always work.'}
          </Note>
        </Section>
      </fieldset>
    </div>
  );
}
