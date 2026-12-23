/**
 * Vérifie les JSON de public/texts (même règles que l'import dans l'app) :
 *  - chaque lien #vocab / @grammaire existe
 *  - aucun kanji sans furigana
 *  - les lectures ne contiennent que des kana
 *  - signale les fiches jamais utilisées et les kanji absents de public/kanji/reference.json
 */
import { readFileSync, readdirSync } from 'node:fs';
import { textKanji, validateText } from '../src/lib/compile.ts';
import type { Text } from '../src/lib/types.ts';

const reference = JSON.parse(readFileSync('public/kanji/reference.json', 'utf8')) as Record<string, unknown>;
let errors = 0, warnings = 0;
for (const f of readdirSync('public/texts').filter(f => f.endsWith('.json') && f !== 'index.json')) {
  const t: Text = JSON.parse(readFileSync(`public/texts/${f}`, 'utf8'));
  console.log(`${f}`);
  const r = validateText(t);
  const noCard = [...textKanji(t)].filter(c => !reference[c]);
  if (noCard.length) r.warnings.push(`kanji sans fiche : ${noCard.join('')} (python3 scripts/build-kanji.py)`);
  r.errors.forEach(m => console.error('  ✗ ' + m));
  r.warnings.forEach(m => console.warn('  ⚠ ' + m));
  errors += r.errors.length; warnings += r.warnings.length;
}
console.log(errors ? `\n${errors} erreur(s), ${warnings} avertissement(s)` : `\nOK — ${warnings} avertissement(s)`);
process.exit(errors ? 1 : 0);
