/**
 * Vérifie les JSON de public/texts :
 *  - chaque lien #vocab / @grammaire existe
 *  - aucun kanji sans furigana
 *  - les lectures ne contiennent que des kana
 *  - signale les fiches jamais utilisées
 */
import { readFileSync, readdirSync } from 'node:fs';
import { KANJI } from './markup.ts';
import type { Text, Piece, Segment } from '../src/lib/types.ts';

const KANA = /^[぀-ゟ゠-ヿー]+$/;
let errors = 0, warnings = 0;
const err = (m: string) => { errors++; console.error('  ✗ ' + m); };
const warn = (m: string) => { warnings++; console.warn('  ⚠ ' + m); };

for (const f of readdirSync('public/texts').filter(f => f.endsWith('.json') && f !== 'index.json')) {
  const t: Text = JSON.parse(readFileSync(`public/texts/${f}`, 'utf8'));
  console.log(`${f}`);
  for (const k of ['id', 'title', 'level', 'vocab', 'grammar', 'sections'] as const)
    if (!(k in t)) err(`champ manquant : ${k}`);
  const usedV = new Set<string>(), usedG = new Set<string>();

  const checkPiece = (p: Piece, where: string) => {
    if (typeof p === 'string') {
      const k = [...p].filter(c => KANJI.test(c));
      if (k.length) err(`kanji sans lecture « ${k.join('')} » dans ${where}`);
    } else {
      if (![...p.w].every(c => KANJI.test(c))) err(`base de furigana non-kanji « ${p.w} » dans ${where}`);
      if (!KANA.test(p.r)) err(`lecture invalide « ${p.r} » pour ${p.w} dans ${where}`);
    }
  };
  const checkSegs = (segs: Segment[], where: string) => {
    for (const s of segs) {
      if (typeof s === 'object' && 'parts' in s) {
        if (s.v) { usedV.add(s.v); if (!t.vocab[s.v]) err(`fiche vocab inconnue #${s.v} dans ${where}`); }
        if (s.g) { usedG.add(s.g); if (!t.grammar[s.g]) err(`grammaire inconnue @${s.g} dans ${where}`); }
        s.parts.forEach(p => checkPiece(p, where));
      } else checkPiece(s, where);
    }
  };
  t.sections.forEach((sec, i) => {
    checkSegs(sec.heading.ja, `section ${i + 1} (titre)`);
    sec.paragraphs.forEach((p, j) => {
      checkSegs(p.ja, `section ${i + 1} §${j + 1}`);
      if (!p.fr?.trim()) err(`traduction manquante section ${i + 1} §${j + 1}`);
    });
  });
  for (const [id, v] of Object.entries(t.vocab)) {
    if (!usedV.has(id)) warn(`fiche vocab #${id} jamais utilisée`);
    if (!KANA.test(v.reading)) err(`lecture invalide pour #${id} : ${v.reading}`);
  }
  for (const id of Object.keys(t.grammar)) if (!usedG.has(id)) warn(`grammaire @${id} jamais utilisée`);
}
console.log(errors ? `\n${errors} erreur(s), ${warnings} avertissement(s)` : `\nOK — ${warnings} avertissement(s)`);
process.exit(errors ? 1 : 0);
