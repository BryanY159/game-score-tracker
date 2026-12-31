import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, defaultMod, kindOf, normalizeAction, normalizeDeck, normalizeType, pointsOf, rulesOf, rulesProblem, typeProblem, usesRules, type DeckRules } from './model';
import type { CardType } from '../types';

const ty = (label: string, extra: Partial<CardType> = {}): CardType => ({ id: `t-${label}`, label, color: 'blue', count: 1, ...extra });
const on = (r: Partial<DeckRules> = {}): DeckRules => ({ ...DEFAULT_RULES, useRules: true, bustDuplicate: 'points', ...r });

describe('card properties (FR-22 AC-2)', () => {
  it('an older card is a Number worth its label', () => {
    expect(kindOf(ty('7'))).toBe('number');
    expect(pointsOf(ty('7'))).toBe(7);
    expect(pointsOf(ty('−3'))).toBe(-3);
    expect(pointsOf(ty('Wild'))).toBe(0);
    expect(pointsOf(ty('K', { points: 13 }))).toBe(13);
  });
  it('a new modifier reads its label', () => {
    expect(defaultMod('×2')).toEqual({ op: 'times', n: 2 });
    expect(defaultMod('+4')).toEqual({ op: 'plus', n: 4 });
    expect(defaultMod('×9')).toEqual({ op: 'plus', n: 9 }); // ×9 is out of range
    expect(defaultMod('Bonus')).toEqual({ op: 'plus', n: 1 });
  });
  it('normalizes: kinds default, a Shield is always kept and targets the drawer, Draw again targets the drawer, Draw N gets an N', () => {
    expect(normalizeType(ty('5'))).toEqual({ id: 't-5', label: '5', color: 'blue', count: 1, kind: 'number' });
    expect(normalizeType(ty('×2', { kind: 'modifier' })).mod).toEqual({ op: 'times', n: 2 });
    expect(normalizeType(ty('Go', { kind: 'action' })).action).toEqual({ effect: 'give', when: 'now', target: 'other' });
    expect(normalizeAction({ effect: 'shield', when: 'now', target: 'any' })).toEqual({ effect: 'shield', when: 'keep', target: 'self' });
    expect(normalizeAction({ effect: 'drawAgain', when: 'keep', target: 'next' })).toEqual({ effect: 'drawAgain', when: 'keep', target: 'self' });
    expect(normalizeAction({ effect: 'drawN', when: 'now', target: 'next' }).n).toBe(2);
  });
  it("checks each kind's numbers", () => {
    expect(typeProblem(ty('1', { points: 999 }))).toBeNull();
    expect(typeProblem(ty('1', { points: 1000 }))).toMatch('Points');
    expect(typeProblem(ty('1', { points: -100 }))).toMatch('Points');
    expect(typeProblem(ty('+', { kind: 'modifier', mod: { op: 'plus', n: 100 } }))).toMatch('+N');
    expect(typeProblem(ty('×', { kind: 'modifier', mod: { op: 'times', n: 6 } }))).toMatch('×N');
    expect(typeProblem(ty('×', { kind: 'modifier', mod: { op: 'times', n: 5 } }))).toBeNull();
    expect(typeProblem(ty('D', { kind: 'action', action: { effect: 'drawN', n: 6, when: 'now', target: 'any' } }))).toMatch('Draw N');
    expect(typeProblem(ty('D', { kind: 'action', action: { effect: 'drawN', n: 3, when: 'now', target: 'any' } }))).toBeNull();
  });
});

describe('rules (FR-22 AC-3, AC-4)', () => {
  it('defaults: off, one draw a turn, no bust, numbers-only ×N, target 200, highest wins, no manual actions', () => {
    expect(DEFAULT_RULES).toMatchObject({
      useRules: false,
      turns: 'one',
      bustDuplicate: null,
      bustKeepPct: 0,
      scope: 'numbers',
      end: { kind: 'target', n: 200 },
      winner: 'high',
      allowManual: false,
    });
  });
  it('an older deck has no rules; a stored rules object gains any option added since (allowManual false)', () => {
    expect(usesRules({})).toBe(false);
    expect(rulesOf({})).toEqual(DEFAULT_RULES);
    const old = { useRules: true, bustDuplicate: 'label' } as unknown as DeckRules;
    expect(rulesOf({ rules: old })).toMatchObject({ useRules: true, bustDuplicate: 'label', allowManual: false });
    expect(normalizeDeck({ cards: [ty('1')] }).rules).toBeNull();
    expect(normalizeDeck({ cards: [ty('1')], rules: old }).rules!.allowManual).toBe(false);
  });
  it('rules that are off always save', () => {
    expect(rulesProblem({ ...DEFAULT_RULES, bustOver: NaN }, [])).toBeNull();
  });
  it('needs a way to bust or end the round', () => {
    const none = on({ bustDuplicate: null });
    expect(rulesProblem(none, [])).toBe('Add a way to bust or end the round');
    expect(rulesProblem({ ...none, endDeckOut: true }, [])).toBeNull();
    expect(rulesProblem({ ...none, endNumbers: 7 }, [])).toBeNull();
    expect(rulesProblem({ ...none, bonus: { n: 7, x: 15 } }, [])).toBeNull();
    expect(rulesProblem({ ...none, bustOver: 30 }, [])).toBeNull();
    expect(rulesProblem(on(), [])).toBeNull();
  });
  it('needs N on each turned-on option, and the bust card must still exist', () => {
    expect(rulesProblem(on({ bustOver: NaN }), [])).toMatch('Round total over N');
    expect(rulesProblem(on({ endNumbers: 0 }), [])).toMatch('N Number cards');
    expect(rulesProblem(on({ bonus: { n: 7, x: NaN } }), [])).toMatch('bonus');
    expect(rulesProblem(on({ end: { kind: 'target', n: NaN } }), [])).toMatch('target score');
    expect(rulesProblem(on({ end: { kind: 'rounds', n: 0 } }), [])).toMatch('number of rounds');
    expect(rulesProblem(on({ bustKeepPct: 101 }), [])).toMatch('0 to 100');
    expect(rulesProblem(on({ bustType: 't-X' }), [ty('X')])).toBeNull();
    expect(rulesProblem(on({ bustType: 't-gone' }), [ty('X')])).toBe('Pick the card that busts');
  });
});
