import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from './helpers';
import { dayChecks, dayKey, getActivity, mergeActivity, recordChecks, undoCheck, type Activity } from '../src/lib/activity';
import { dueReviews } from '../src/lib/review';
import type { Text } from '../src/lib/types';

beforeEach(() => vi.stubGlobal('localStorage', new MemoryStorage()));
afterEach(() => vi.unstubAllGlobals());
const today = () => dayChecks(getActivity().days[dayKey()]);

describe('paragraphes lus par jour', () => {
  it('cocher, décocher, recocher compte une seule fois', () => {
    recordChecks('t', [0]); undoCheck('t', 0); recordChecks('t', [0]); recordChecks('t', [0]);
    expect(today()).toBe(1);
    undoCheck('t', 0);
    expect(today()).toBe(0);
  });

  it('fusion : additionne deux appareils et respecte la dernière annulation', () => {
    const day = (paras: Record<string, number>, checks = 0): Activity => ({ days: { d: { min: 0, checks, texts: {}, paras } }, quiz: [], wk: [] });
    const a = day({ 't/0': 10, 't/1': 10 }, 4), b = day({ 't/0': -20, 't/2': 5 }, 4);
    const m = mergeActivity(a, b);
    expect(dayChecks(m.days.d)).toBe(4 + 2); // 4 : ancien compteur, puis t/1 et t/2
    expect(JSON.stringify(m)).toBe(JSON.stringify(mergeActivity(b, a)));
  });
});

describe('à relire', () => {
  const para = (v: string) => ({ ja: [{ v, parts: [v] }], fr: '' });
  const text = {
    id: 't', title: { ja: '', fr: '' }, level: 'N3', grammar: {},
    vocab: { rare: { word: '稀', reading: 'まれ', fr: '' }, commun: { word: '普通', reading: 'ふつう', fr: '' } },
    sections: [{ heading: { ja: [], fr: '' }, paragraphs: [para('commun'), para('commun'), para('rare'), { ja: ['かな'], fr: '' }] }],
  } as unknown as Text;
  const act = (days: Record<string, Record<string, number>>): Activity => ({
    days: Object.fromEntries(Object.entries(days).map(([k, paras]) => [k, { min: 0, checks: 0, texts: {}, paras }])), quiz: [], wk: [],
  });
  const due = (a: Activity, day: string) => dueReviews([text], { t: [0, 1, 2, 3] }, a, day).map(r => r.p);

  it('met les mots les moins vus en premier et ignore un paragraphe sans mot', () => {
    expect(due(act({}), '2026-12-23')).toEqual([2, 0, 1]);
  });

  it('attend 2 jours après la première lecture, 7 après la deuxième', () => {
    const once = act({ '2026-12-20': { 't/2': 1 } });
    expect(due(once, '2026-12-21')).not.toContain(2);
    expect(due(once, '2026-12-22')).toContain(2);
    const twice = act({ '2026-12-20': { 't/2': 1 }, '2026-12-22': { 't/2': 1 } });
    expect(due(twice, '2026-12-28')).not.toContain(2);
    expect(due(twice, '2026-12-29')).toContain(2);
  });
});
