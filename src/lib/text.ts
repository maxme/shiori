import type { Segment, Piece, LibraryEntry, Text } from './types';
import { getImported, importedEntries } from './import';

export const KANJI = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/;

const pieceText = (p: Piece) => typeof p === 'string' ? p : p.w;
const pieceKana = (p: Piece) => typeof p === 'string' ? p : p.r;

/** Texte sans furigana */
export const plain = (segs: Segment[]) =>
  segs.map(s => typeof s === 'object' && 'parts' in s ? s.parts.map(pieceText).join('') : pieceText(s)).join('');

/** « 雨[あめ]が » → « 雨が » : certains LLM balisent aussi les exemples de grammaire, écrits sans furigana */
export const stripReadings = (s: string) => s.replace(/\[[^\]]*\]/g, '');

/** Texte entièrement en kana — donne une prononciation fiable à la synthèse vocale */
export const kana = (segs: Segment[]) =>
  segs.map(s => typeof s === 'object' && 'parts' in s ? s.parts.map(pieceKana).join('') : pieceKana(s)).join('');

const base = import.meta.env.BASE_URL;
/** Textes intégrés au site (public/texts/index.json) */
export async function loadBuiltinLibrary(): Promise<LibraryEntry[]> {
  const r = await fetch(`${base}texts/index.json`);
  if (!r.ok) throw new Error('Impossible de charger la bibliothèque');
  return r.json();
}
/** Textes importés (les plus récents d'abord) puis textes intégrés */
export async function loadLibrary(): Promise<LibraryEntry[]> {
  return [...importedEntries(), ...await loadBuiltinLibrary()];
}
export async function loadText(id: string): Promise<Text> {
  const imported = getImported().find(t => t.id === id);
  if (imported) return imported;
  const r = await fetch(`${base}texts/${encodeURIComponent(id)}.json`);
  if (!r.ok) throw new Error(`Texte introuvable : ${id}`);
  return r.json();
}
