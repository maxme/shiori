/**
 * Format source (balisage) → format final, et vérifications.
 * Partagé entre les scripts de build (Node) et l'import dans l'app (navigateur).
 */
import { parseMarkup, KANJI } from './markup.ts';
import type { Text, Piece, Segment, LibraryEntry } from './types.ts';

/** Un texte tel qu'écrit dans content/*.json ou produit par un LLM */
export interface SourceText extends Omit<Text, 'sections'> {
  sections: { heading: { ja: string; fr: string }; paragraphs: { ja: string; fr: string }[] }[];
}

export interface Report { errors: string[]; warnings: string[] }

const KANA = /^[぀-ゟ゠-ヿー]+$/;
export const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

/** Compile le balisage. Les erreurs de balisage sont collectées au lieu d'arrêter tout. */
export function compileText(src: SourceText, report?: Report): Text {
  const parse = (s: string, where: string): Segment[] => {
    try { return parseMarkup(s); }
    catch (e) {
      if (!report) throw new Error(`${where} : ${(e as Error).message}`);
      report.errors.push(`${where} : ${(e as Error).message}`);
      return []; // paragraphe ignoré pour la suite des vérifications
    }
  };
  return {
    ...src,
    sections: src.sections.map((sec, i) => ({
      heading: { ja: parse(sec.heading.ja, `section ${i + 1} (titre)`), fr: sec.heading.fr },
      paragraphs: sec.paragraphs.map((p, j) => ({ ja: parse(p.ja, `section ${i + 1} §${j + 1}`), fr: p.fr })),
    })),
  };
}

/** Vérifie la structure du format source avant compilation (utile pour les textes de LLM). */
export function checkSourceShape(t: unknown): string[] {
  const errs: string[] = [];
  const o = t as Record<string, any>;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['la réponse doit être un objet JSON { … }'];
  if (typeof o.id !== 'string' || !o.id) errs.push('champ « id » manquant');
  else if (!ID_RE.test(o.id)) errs.push(`« id » invalide (${o.id}) : minuscules, chiffres et tirets seulement`);
  if (typeof o.title?.ja !== 'string' || typeof o.title?.fr !== 'string') errs.push('« title » doit être { "ja": "…", "fr": "…" }');
  if (typeof o.level !== 'string') errs.push('champ « level » manquant (ex. "N4")');
  if (!o.vocab || typeof o.vocab !== 'object' || Array.isArray(o.vocab)) errs.push('« vocab » doit être un objet { "id": { word, reading, fr } }');
  else for (const [id, v] of Object.entries<any>(o.vocab)) {
    if (typeof v?.word !== 'string' || typeof v?.reading !== 'string' || typeof v?.fr !== 'string')
      errs.push(`fiche vocab #${id} : il faut word, reading et fr`);
  }
  if (!o.grammar || typeof o.grammar !== 'object' || Array.isArray(o.grammar)) errs.push('« grammar » doit être un objet { "id": { pattern, fr, examples } }');
  else for (const [id, g] of Object.entries<any>(o.grammar)) {
    if (typeof g?.pattern !== 'string' || typeof g?.fr !== 'string') errs.push(`grammaire @${id} : il faut pattern et fr`);
  }
  if (!Array.isArray(o.sections) || !o.sections.length) errs.push('« sections » doit être une liste non vide');
  else o.sections.forEach((s: any, i: number) => {
    if (typeof s?.heading?.ja !== 'string' || typeof s?.heading?.fr !== 'string') errs.push(`section ${i + 1} : « heading » doit être { "ja": "…", "fr": "…" }`);
    if (!Array.isArray(s?.paragraphs) || !s.paragraphs.length) errs.push(`section ${i + 1} : « paragraphs » doit être une liste non vide`);
    else s.paragraphs.forEach((p: any, j: number) => {
      if (typeof p?.ja !== 'string' || typeof p?.fr !== 'string') errs.push(`section ${i + 1} §${j + 1} : il faut "ja" et "fr" (chaînes)`);
    });
  });
  return errs;
}

/** Vérifie un texte compilé : liens, furigana, lectures, traductions. */
export function validateText(t: Text, report: Report = { errors: [], warnings: [] }): Report {
  const err = (m: string) => report.errors.push(m);
  const warn = (m: string) => report.warnings.push(m);
  for (const k of ['id', 'title', 'level', 'vocab', 'grammar', 'sections'] as const)
    if (!(k in t)) err(`champ manquant : ${k}`);
  const usedV = new Set<string>(), usedG = new Set<string>();

  const checkPiece = (p: Piece, where: string) => {
    if (typeof p === 'string') {
      const k = [...p].filter(c => KANJI.test(c));
      if (k.length) err(`kanji sans lecture « ${k.join('')} » dans ${where}`);
    } else {
      if (![...p.w].every(c => KANJI.test(c))) err(`base de furigana non-kanji « ${p.w} » dans ${where}`);
      if (!KANA.test(p.r)) err(`lecture invalide « ${p.r} » pour ${p.w} dans ${where} (kana uniquement)`);
    }
  };
  const checkSegs = (segs: Segment[], where: string) => {
    for (const s of segs) {
      if (typeof s === 'object' && 'parts' in s) {
        if (s.v) { usedV.add(s.v); if (!t.vocab?.[s.v]) err(`fiche vocab inconnue #${s.v} dans ${where}`); }
        if (s.g) { usedG.add(s.g); if (!t.grammar?.[s.g]) err(`grammaire inconnue @${s.g} dans ${where}`); }
        s.parts.forEach(p => checkPiece(p, where));
      } else checkPiece(s, where);
    }
  };
  t.sections?.forEach((sec, i) => {
    checkSegs(sec.heading.ja, `section ${i + 1} (titre)`);
    sec.paragraphs.forEach((p, j) => {
      checkSegs(p.ja, `section ${i + 1} §${j + 1}`);
      if (!p.fr?.trim()) err(`traduction manquante section ${i + 1} §${j + 1}`);
    });
  });
  for (const [id, v] of Object.entries(t.vocab ?? {})) {
    if (!usedV.has(id)) warn(`fiche vocab #${id} jamais utilisée`);
    if (!KANA.test(v.reading)) err(`lecture invalide pour #${id} : « ${v.reading} » (kana uniquement)`);
  }
  for (const id of Object.keys(t.grammar ?? {})) if (!usedG.has(id)) warn(`grammaire @${id} jamais utilisée`);
  return report;
}

export function libraryEntry(text: Text): LibraryEntry {
  return {
    id: text.id, title: text.title, level: text.level, description: text.description,
    vocabCount: Object.keys(text.vocab).length,
    paragraphCount: text.sections.reduce((n, s) => n + s.paragraphs.length, 0),
  };
}
