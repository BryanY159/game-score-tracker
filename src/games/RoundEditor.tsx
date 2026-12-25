import { useState } from 'react';
import { Button } from '../components/Button';
import { NoWrap } from '../components/NoWrap';
import { Avatar } from '../components/PlayerPill';
import { Sheet } from '../components/Sheet';
import type { Seat } from '../db/repos/matches';
import { COLOR_HEX } from '../domain/colors';
import type { GameKey, Round, RoundEntry } from '../domain/types';
import { RoundEditSheet } from './dutchBlitz/RoundsSheets';
import { CLASSIC_RULES, FLIP7_BONUS, flip7Entries, flip7Score, hasFlip7, rawOf, roundScores, type Flip7Raw, type Flip7Rules } from './flip7/scoring';
import { Flip7ChoiceSheet } from './flip7/Flip7ChoiceSheet';
import { num } from '../domain/targets';
import { EntryPanel, type Panel } from './flip7/EntryPanel';

/** Edit one past round (FR-5 AC-4), with the right inputs for the game. */
export function RoundEditor(props: {
  gameKey: GameKey;
  /** Flip 7, 12 Days of Flipmas edition (Gift Card). */
  flipmas?: boolean;
  /** Flip 7's edition and Brutal Mode (FR-8 AC-15). */
  rules?: Flip7Rules;
  seats: Seat[];
  round: Round;
  onSave: (entries: RoundEntry[]) => void;
  onClose: () => void;
}) {
  if (props.gameKey === 'flip7') return <Flip7RoundEdit {...props} />;
  return <RoundEditSheet {...props} />;
}

/**
 * A past Flip 7 round (FR-8 AC-8): pick a player, then the keypad opens for
 * them by default; Back to cards switches to the card selector.
 */
function Flip7RoundEdit({
  seats,
  round,
  onSave,
  onClose,
  flipmas = false,
  rules = CLASSIC_RULES,
}: {
  seats: Seat[];
  round: Round;
  onSave: (e: RoundEntry[]) => void;
  onClose: () => void;
  flipmas?: boolean;
  rules?: Flip7Rules;
}) {
  const brutal = rules.edition === 'vengeance' && rules.brutal;
  const [choiceFor, setChoiceFor] = useState<string | null>(null);
  const [raws, setRaws] = useState<Record<string, Flip7Raw>>(() =>
    Object.fromEntries(seats.map((s) => [s.player.id, rawOf(round.entries.find((x) => x.playerId === s.player.id), 'number')])),
  );
  const [active, setActive] = useState(seats[0]!.player.id);
  const [panel, setPanel] = useState<Panel>('keypad');
  const ids = seats.map((s) => s.player.id);
  const raw = raws[active]!;
  const set = (input: Flip7Raw) => {
    let r = input;
    if (!hasFlip7(r) && r.flip7Choice) r = { ...r, flip7Choice: undefined };
    if (brutal && hasFlip7(r) && !r.flip7Choice) {
      r = { ...r, flip7Choice: { type: 'bonus' } };
      setChoiceFor(active);
    }
    setRaws((x) => ({ ...x, [active]: r }));
  };
  const listed = seats.map((s) => ({ playerId: s.player.id, raw: raws[s.player.id]! }));
  const points = roundScores(listed, rules);
  const next = () => setActive(ids[(ids.indexOf(active) + 1) % ids.length]!);
  const shown: Flip7Raw =
    panel === 'keypad'
      ? raw.mode === 'number'
        ? raw
        : // A cards round opens on the keypad with its score typed in, so it can be corrected.
          { mode: 'number', value: raw.bust ? null : flip7Score(raw, rules) - (hasFlip7(raw) && raw.flip7Choice?.type !== 'penalty' ? FLIP7_BONUS : 0), bust: raw.bust, flip7: hasFlip7(raw), flip7Choice: raw.flip7Choice }
      : raw.mode === 'cards'
        ? raw
        : { mode: 'cards', cards: [], mods: [], x2: false, bust: raw.bust };
  return (
    <Sheet
      title={`Edit round ${round.number}`}
      onClose={onClose}
      footer={
        <Button className="flex-1" onClick={() => onSave(flip7Entries(listed, rules))}>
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
        <EntryPanel
          name={seats.find((s) => s.player.id === active)!.player.name}
          raw={shown}
          panel={panel}
          onPanel={setPanel}
          onChange={set}
          onBust={() => {
            set(panel === 'keypad' ? { mode: 'number', value: null, bust: true, flip7: false } : { ...(shown as Extract<Flip7Raw, { mode: 'cards' }>), bust: true });
            next();
          }}
          onNext={next}
          flipmas={flipmas}
          rules={rules}
          flip7Choice={brutal && hasFlip7(raw) ? { label: raw.flip7Choice?.type === 'penalty' ? `−15 to ${seats.find((s) => s.player.id === (raw.flip7Choice as { targetPlayerId: string }).targetPlayerId)?.player.name ?? '?'}` : '+15', onOpen: () => setChoiceFor(active) } : null}
        />
        {choiceFor && (
          <Flip7ChoiceSheet
            name={seats.find((s) => s.player.id === choiceFor)!.player.name}
            withBonus={flip7Score({ ...raws[choiceFor]!, flip7Choice: { type: 'bonus' } }, rules)}
            others={seats.filter((s) => s.player.id !== choiceFor).map((s) => ({ seat: s, total: points[s.player.id] ?? 0 }))}
            onBonus={() => {
              setRaws((x) => ({ ...x, [choiceFor]: { ...x[choiceFor]!, flip7Choice: { type: 'bonus' } } }));
              setChoiceFor(null);
            }}
            onPenalty={(targetPlayerId) => {
              setRaws((x) => ({ ...x, [choiceFor]: { ...x[choiceFor]!, flip7Choice: { type: 'penalty', targetPlayerId } } }));
              setChoiceFor(null);
            }}
            onClose={() => setChoiceFor(null)}
          />
        )}
      </div>
    </Sheet>
  );
}
