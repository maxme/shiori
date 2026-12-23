/**
 * content/*.json (balisage) → public/texts/*.json (format final) + public/texts/index.json
 * + public/kanji/words.json (mots des textes pour chaque kanji, affichés dans les fiches kanji)
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { compileText, libraryEntry, type SourceText } from '../src/lib/compile.ts';
import { kanjiWords } from '../src/lib/kanji-words.ts';
import type { LibraryEntry, Text } from '../src/lib/types.ts';

const SRC = 'content';
const OUT = 'public/texts';
mkdirSync(OUT, { recursive: true });

const library: LibraryEntry[] = [];
const texts: Text[] = [];
for (const file of readdirSync(SRC).filter(f => f.endsWith('.json')).sort()) {
  const src: SourceText = JSON.parse(readFileSync(join(SRC, file), 'utf8'));
  const text = compileText(src);
  writeFileSync(join(OUT, `${text.id}.json`), JSON.stringify(text, null, 1) + '\n');
  library.push(libraryEntry(text));
  texts.push(text);
  console.log(`✓ ${file} → ${OUT}/${text.id}.json`);
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(library, null, 1) + '\n');
writeFileSync('public/kanji/words.json', JSON.stringify(kanjiWords(texts)) + '\n');
console.log(`✓ index.json (${library.length} texte(s))`);
