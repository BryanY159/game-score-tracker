import type { RegretTally } from './decks/rules/regret';
import { perPlayer, type StatRow, type StatSection } from './flip7Stats';
import type { GameRecord, StatKey, StatPlayer } from './stats';

/**
 * The regret tracker's stats (2027-01-02), per player for one deck: good calls, regrets, the regret
 * rate, points missed and bonuses missed. Only players with a verdict show.
 */
const tallyOf = (v: unknown): RegretTally | null => {
  const t = v as Partial<RegretTally> | undefined;
  return t && typeof t.good === 'number' && typeof t.regret === 'number' ? { good: t.good, regret: t.regret, missed: t.missed ?? 0, bonuses: t.bonuses ?? 0 } : null;
};

export function regretTotals(records: GameRecord[], key: StatKey, players: StatPlayer[]): { playerId: string; t: RegretTally }[] {
  const by = new Map<string, RegretTally>();
  for (const r of records)
    if (r.gameKey === key)
      for (const s of r.seats) {
        const t = tallyOf(s.details.regret);
        if (!t) continue;
        const a = by.get(s.playerId);
        by.set(s.playerId, a ? { good: a.good + t.good, regret: a.regret + t.regret, missed: a.missed + t.missed, bonuses: a.bonuses + t.bonuses } : t);
      }
  return players.flatMap((p) => {
    const t = by.get(p.id);
    return t && t.good + t.regret > 0 ? [{ playerId: p.id, t }] : [];
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function regretSection(records: GameRecord[], key: StatKey, players: StatPlayer[]): StatSection[] {
  const all = regretTotals(records, key, players);
  if (!all.length) return [];
  const rate = (t: RegretTally) => t.regret / (t.good + t.regret);
  const rows = [
    perPlayer(
      'goodCalls',
      'Good calls',
      'Stays where the next card would have hurt.',
      all.map(({ playerId, t }) => ({ playerId, n: t.good, value: String(t.good) })),
    ),
    perPlayer(
      'regrets',
      'Regrets',
      'Stays where the next card would have helped.',
      all.map(({ playerId, t }) => ({ playerId, n: t.regret, value: String(t.regret) })),
      -1,
    ),
    perPlayer(
      'regretRate',
      'Regret rate',
      'Regrets as a share of their judged stays.',
      all.map(({ playerId, t }) => ({ playerId, n: rate(t), value: pct(rate(t)) })),
      -1,
    ),
    perPlayer(
      'missed',
      'Points missed',
      'Points the next card would have added, in total.',
      all.map(({ playerId, t }) => ({ playerId, n: t.missed, value: String(t.missed) })),
      -1,
    ),
    perPlayer(
      'bonusesMissed',
      'Bonuses missed',
      'Times the next card would have reached the unique numbers bonus.',
      all.map(({ playerId, t }) => ({ playerId, n: t.bonuses, value: String(t.bonuses) })),
      -1,
    ),
  ].filter((x): x is StatRow => !!x);
  return [{ title: 'Regret tracker', rows }];
}
