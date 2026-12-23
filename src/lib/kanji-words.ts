import type { Text } from './types.ts';
import { textKanji } from './compile.ts';

/** Mot du lexique d'un texte (t : id du texte, tt : son titre français) */
export interface KanjiWord { w: string; r: string; fr: string; t: string; tt: string }
/** in : nombre de textes dont un paragraphe contient ce kanji ; w : mots de leur lexique */
export type KanjiWords = Record<string, { in: number; w: KanjiWord[] }>;

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

/** Pour chaque kanji, les mots du lexique des textes qui l'utilisent */
export function kanjiWords(texts: Text[]): KanjiWords {
  const out: KanjiWords = {};
  const at = (c: string) => (out[c] ??= { in: 0, w: [] });
  for (const text of texts) {
    for (const c of textKanji(text)) at(c).in++;
    for (const v of Object.values(text.vocab))
      for (const c of new Set(v.word))
        if (HAN.test(c)) at(c).w.push({ w: v.word, r: v.reading, fr: v.fr, t: text.id, tt: text.title.fr });
  }
  return out;
}
