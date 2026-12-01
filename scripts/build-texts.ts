/**
 * content/*.json (balisage) → public/texts/*.json (format final) + public/texts/index.json
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseMarkup } from './markup.ts';
import type { Text, LibraryEntry } from '../src/lib/types.ts';

interface SourceText extends Omit<Text, 'sections'> {
  sections: { heading: { ja: string; fr: string }; paragraphs: { ja: string; fr: string }[] }[];
}

const SRC = 'content';
const OUT = 'public/texts';
mkdirSync(OUT, { recursive: true });

const library: LibraryEntry[] = [];
for (const file of readdirSync(SRC).filter(f => f.endsWith('.json')).sort()) {
  const src: SourceText = JSON.parse(readFileSync(join(SRC, file), 'utf8'));
  const text: Text = {
    ...src,
    sections: src.sections.map(sec => ({
      heading: { ja: parseMarkup(sec.heading.ja), fr: sec.heading.fr },
      paragraphs: sec.paragraphs.map(p => ({ ja: parseMarkup(p.ja), fr: p.fr })),
    })),
  };
  writeFileSync(join(OUT, `${text.id}.json`), JSON.stringify(text, null, 1) + '\n');
  library.push({
    id: text.id, title: text.title, level: text.level, description: text.description,
    vocabCount: Object.keys(text.vocab).length,
    paragraphCount: text.sections.reduce((n, s) => n + s.paragraphs.length, 0),
  });
  console.log(`✓ ${file} → ${OUT}/${text.id}.json`);
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(library, null, 1) + '\n');
console.log(`✓ index.json (${library.length} texte(s))`);
