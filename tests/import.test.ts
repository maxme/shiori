import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from './helpers';
import { analyze, backupJson, EXAMPLE_TEXT, extractJson, getImported, restoreBackup, saveImported } from '../src/lib/import';
import { kanjiWords } from '../src/lib/kanji-words';
import { getEntry, set } from '../src/lib/store';
import { stripReadings } from '../src/lib/text';

beforeEach(() => vi.stubGlobal('localStorage', new MemoryStorage()));
afterEach(() => vi.unstubAllGlobals());
const change = (fn: (t: any) => void) => { const t = JSON.parse(EXAMPLE_TEXT); fn(t); return JSON.stringify(t); };

describe("réponse d'un LLM", () => {
  it("l'exemple d'aide est valide, sans crochets dans les exemples de grammaire", () => {
    const { text, report } = analyze(EXAMPLE_TEXT);
    expect(report).toEqual({ errors: [], warnings: [] });
    expect(JSON.stringify(text!.grammar)).not.toMatch(/\[[ぁ-ん]/);
  });

  it('lit un bloc ```json entouré de texte, avec une virgule finale', () => {
    expect(extractJson('Voici :\n```json\n{"a": [1, 2,],}\n```\nBonne lecture !').value).toEqual({ a: [1, 2] });
  });

  it('refuse un kanji sans lecture et une fiche inconnue', () => {
    const { report } = analyze(change(t => { t.sections[0].paragraphs[0].ja = '食べる。{朝[あさ]#inconnu}'; }));
    expect(report.errors.join()).toContain('kanji sans lecture « 食 »');
    expect(report.errors.join()).toContain('fiche vocab inconnue #inconnu');
  });

  it("renomme un id déjà pris par un texte intégré", () => {
    expect(analyze(EXAMPLE_TEXT, ['mon-premier-texte']).text!.id).toBe('mon-premier-texte-2');
  });

  it('retire les lectures entre crochets des exemples', () => {
    expect(stripReadings('雨[あめ]が降[ふ]っています。')).toBe('雨が降っています。');
  });
});

it('fiches kanji : mots du lexique des textes', () => {
  const words = kanjiWords([analyze(EXAMPLE_TEXT).text!]);
  expect(words['散'].w.map(w => w.w)).toEqual(['散歩']);
  expect(words['犬']).toEqual({ in: 1, w: [] });
});

describe('sauvegarde', () => {
  it('restaure les textes et fusionne la progression', () => {
    saveImported(analyze(EXAMPLE_TEXT).text!);
    set('validated', { 'mon-premier-texte': [0] });
    const backup = backupJson();
    vi.stubGlobal('localStorage', new MemoryStorage());
    set('validated', { autre: [1] });
    expect(restoreBackup(backup)).toEqual({ texts: 1, progress: true });
    expect(getImported().map(t => t.id)).toEqual(['mon-premier-texte']);
    expect(JSON.parse(getEntry('validated')!.v)).toEqual({ autre: [1], 'mon-premier-texte': [0] });
  });

  it("lit une sauvegarde de l'ancienne version", () => {
    const text = analyze(EXAMPLE_TEXT).text!;
    expect(restoreBackup(JSON.stringify({ shiori: 1, texts: [text] }))).toEqual({ texts: 1, progress: false });
  });
});
