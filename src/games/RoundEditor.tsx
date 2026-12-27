import { useState } from 'react';
import { Button } from '../components/Button';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { Sheet } from '../components/Sheet';
import type { Seat } from '../db/repos/matches';
import { COLOR_HEX } from '../domain/colors';
import type { GameKey, Round, RoundEntry } from '../domain/types';
import { RoundEditSheet } from './dutchBlitz/RoundsSheets';
import { CLASSIC_RULES, blankRaw, flip7Entries, hasFlip7, rawOf, roundScores, type Flip7Raw, type Flip7Rules } from './flip7/scoring';
import { Flip7ChoiceSheet } from './flip7/Flip7ChoiceSheet';
import { pendingChoices, withChoice } from './flip7/brutalChoice';
import { nextAfterTransfer, transferHands } from './flip7/transfer';
import { TransferSheet } from './flip7/TransferSheet';
import { num } from '../domain/targets';
import { EntryPanel, sumLine, NextButton } from './flip7/EntryPanel';

/** Edit one past round (FR-5 AC-4), with the right inputs for the game. */
export function RoundEditor(props: {
  gameKey: GameKey;
  /** Flip 7, 12 Days of Flipmas edition (Gift Card). */
  flipmas?: boolean;
  /** Flip 7's edition and Brutal Mode (FR-8 AC-15). */
  rules?: Flip7Rules;
  /** Flip 7 Brutal: totals from the other confirmed rounds and each player's target, for the choice sheet. */
  standings?: { banked: Record<string, number>; targets: Record<string, number> };
  seats: Seat[];
  round: Round;
  onSave: (entries: RoundEntry[]) => void;
  onClose: () => void;
}) {
  if (props.gameKey === 'flip7') return <Flip7RoundEdit {...props} />;
  return <RoundEditSheet {...props} />;
}

/**
 * A past Flip 7 round (FR-8 AC-8): pick a player and correct their cards in the
 * card selector, with the round's saved cards pre-selected. A round typed on the
 * old keypad shows "Typed 31": Keep (the default) or Re-enter with cards.
 * Saving without touching anything keeps the round exactly as it was.
 */
function Flip7RoundEdit({
  seats,
  round,
  onSave,
  onClose,
  flipmas = false,
  rules = CLASSIC_RULES,
  standings,
}: {
  standings?: { banked: Record<string, number>; targets: Record<string, number> };
  seats: Seat[];
  round: Round;
  onSave: (e: RoundEntry[]) => void;
  onClose: () => void;
  flipmas?: boolean;
  rules?: Flip7Rules;
}) {
  const brutal = rules.edition === 'vengeance' && rules.brutal;
  // FR-8 AC-16: the Brutal choice sheet, to change a saved choice, or at Save round for pending ones.
  const [choice, setChoice] = useState<{ queue: string[]; raws: Record<string, Flip7Raw> } | { change: string } | null>(null);
  const [raws, setRaws] = useState<Record<string, Flip7Raw>>(() =>
    Object.fromEntries(seats.map((s) => [s.player.id, rawOf(round.entries.find((x) => x.playerId === s.player.id), 'number')])),
  );
  const [active, setActive] = useState(seats[0]!.player.id);
  const [touched, setTouched] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const ids = seats.map((s) => s.player.id);
  const context = standings ?? { banked: {}, targets: Object.fromEntries(ids.map((id) => [id, 200])) };
  const raw = raws[active]!;
  const set = (input: Flip7Raw) => {
    let r = input;
    if (!hasFlip7(r) && r.flip7Choice) r = { ...r, flip7Choice: undefined };
    setTouched(true);
    setRaws((x) => ({ ...x, [active]: r }));
  };
  const listed = seats.map((s) => ({ playerId: s.player.id, raw: raws[s.player.id]! }));
  const points = roundScores(listed, rules);
  const next = () => setActive(ids[(ids.indexOf(active) + 1) % ids.length]!);
  const cardsOf = (r: Flip7Raw) => (r.mode === 'cards' ? r : ({ ...blankRaw('cards'), bust: r.bust } as Extract<Flip7Raw, { mode: 'cards' }>));
  const name = seats.find((s) => s.player.id === active)!.player.name;
  return (
    <Sheet
      title={`Edit round ${round.number}`}
      onClose={onClose}
      footer={
        <Button
          className="flex-1"
          onClick={() => {
            if (!touched) return onSave(round.entries);
            const pending = pendingChoices(ids, raws, rules);
            if (pending.length) setChoice({ queue: pending, raws });
            else onSave(flip7Entries(listed, rules));
          }}
        >
          Save round
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {seats.map((s) => {
          const r = raws[s.player.id]!;
          const on = s.player.id === active;
          return (
            <button
              key={s.mp.id}
              type="button"
              aria-pressed={on}
              onClick={() => setActive(s.player.id)}
              className="flex h-12 items-center gap-2.5 rounded-3xl pr-4 pl-1.5 text-left text-white"
              style={{ background: COLOR_HEX[s.mp.color], boxShadow: on ? '0 0 0 3px var(--bg), 0 0 0 5px var(--text)' : undefined }}
            >
              <Avatar emoji={s.player.emoji} size={36} />
              <NoWrap truncate className="flex-1 text-base font-bold">
                {s.player.name}
              </NoWrap>
              <NoWrap className="tabular text-[17px] font-extrabold">{r.bust && !points[s.player.id] ? 'Bust' : num(points[s.player.id] ?? 0)}</NoWrap>
            </button>
          );
        })}
        {raw.mode === 'number' ? (
          // A round typed on the old keypad: it has no cards to show.
          <div className="flex flex-col gap-2 rounded-[24px] bg-surface p-3" role="group" aria-label={`${name}'s typed score`}>
            <div className="flex items-baseline justify-between gap-2">
              <NoWrap truncate className="text-[15px] font-bold">
                {name}
              </NoWrap>
              <NoWrap className="tabular text-[15px] font-extrabold">{raw.bust ? 'Typed: Bust' : sumLine(raw, rules)}</NoWrap>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed="true"
                onClick={next}
                className="h-11 rounded-[14px] border-[1.5px] border-text bg-text text-[15px] font-extrabold text-bg"
              >
                <NoWrap>Keep</NoWrap>
              </button>
              <button
                type="button"
                onClick={() => set(blankRaw('cards'))}
                className="h-11 rounded-[14px] border-[1.5px] border-text bg-bg text-[15px] font-extrabold text-text"
              >
                <NoWrap>Re-enter with cards</NoWrap>
              </button>
            </div>
            <NextButton label="Next player" onClick={next} />
          </div>
        ) : (
          <EntryPanel
            name={name}
            raw={raw}
            onChange={set}
            onBust={() => {
              set({ ...cardsOf(raw), bust: true });
              next();
            }}
            onNext={next}
            flipmas={flipmas}
            rules={rules}
            onTransfer={() => setTransferOpen(true)}
            flip7Choice={
              brutal && hasFlip7(raw)
                ? {
                    label: !raw.flip7Choice ? 'choose at Save' : raw.flip7Choice.type === 'penalty' ? `−15 to ${seats.find((s) => s.player.id === (raw.flip7Choice as { targetPlayerId: string }).targetPlayerId)?.player.name ?? '?'}` : '+15',
                    onOpen: () => setChoice({ change: active }),
                  }
                : null
            }
          />
        )}
        {transferOpen && (
          <TransferSheet
            from={active}
            seats={seats}
            raws={raws}
            points={points}
            onClose={() => setTransferOpen(false)}
            onPick={(to) => {
              // FR-8 AC-18: a moved Brutal Flip 7 loses its saved choice and is chosen again at Save round.
              const moved = transferHands(raws, active, to);
              setTransferOpen(false);
              if (!moved) return;
              setTouched(true);
              setRaws(moved);
              setActive(nextAfterTransfer(ids, moved, active));
            }}
          />
        )}
        {choice && (
          <Flip7ChoiceSheet
            key={'queue' in choice ? choice.queue[0] : choice.change}
            flipper={'queue' in choice ? choice.queue[0]! : choice.change}
            seats={seats}
            context={{ ids, banked: context.banked, targets: context.targets, raws: 'queue' in choice ? choice.raws : raws, rules }}
            initial={'change' in choice ? (raws[choice.change]!.flip7Choice ?? null) : null}
            action={'queue' in choice ? 'save round' : 'done'}
            onConfirm={(c) => {
              if ('change' in choice) {
                setTouched(true);
                setRaws((x) => withChoice(x, choice.change, c));
                return setChoice(null);
              }
              const final = withChoice(choice.raws, choice.queue[0]!, c);
              const rest = choice.queue.slice(1);
              if (rest.length) return setChoice({ queue: rest, raws: final });
              setChoice(null);
              onSave(flip7Entries(ids.map((id) => ({ playerId: id, raw: final[id]! })), rules));
            }}
            onClose={() => setChoice(null)}
          />
        )}
      </div>
    </Sheet>
  );
}
