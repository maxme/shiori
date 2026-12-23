import { describe, expect, it } from 'vitest';
import { fromItems, mergeItems, stampItems, toItems, type Entry } from '../src/lib/merge';

const entry = (v: unknown, t: number, i?: Record<string, number>): Entry => ({ v: JSON.stringify(v), t, ...(i ? { i } : {}) });
const val = (e: Entry) => JSON.parse(e.v);

describe('mergeItems', () => {
  it('donne le même résultat dans les deux sens', () => {
    const a = entry({ x: 1, y: 2 }, 10, { x: 5, y: 10, z: 9 });
    const b = entry({ x: 3, z: 4 }, 12, { x: 12, y: 3, z: 8 });
    expect(mergeItems('positions', a, b)).toEqual(mergeItems('positions', b, a));
    expect(val(mergeItems('positions', a, b))).toEqual({ x: 3, y: 2 }); // z supprimé après son dernier changement
  });

  it('même date, valeurs différentes : même choix sur les deux appareils', () => {
    const a = entry({ x: 1 }, 5, { x: 5 }), b = entry({ x: 2 }, 5, { x: 5 });
    expect(mergeItems('quiz', a, b).v).toBe(mergeItems('quiz', b, a).v);
  });

  it('ignore une valeur distante illisible', () => {
    expect(val(mergeItems('read', entry(['a'], 1), { v: '{cassé', t: 99 }))).toEqual(['a']);
  });
});

describe('éléments', () => {
  it('validated : aller-retour, index triés comme des nombres', () => {
    const v = { 'texte-01': [0, 2, 10], b: [1] };
    expect(fromItems('validated', toItems('validated', v))).toEqual(v);
  });

  it("ne date que ce qui change, et après la date connue même si l'horloge retarde", () => {
    expect(stampItems('read', ['a', 'b'], ['b', 'c'], { a: 500, b: 7 }, 100)).toEqual({ a: 501, b: 7, c: 100 });
  });
});
