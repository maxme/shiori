import { useEffect, useState } from 'preact/hooks';
import type { JaFont } from './fonts';
import { isItemKey, stampItems, type Entry, type ItemTimes } from './merge';

/** Petit store persistant (localStorage) partagé entre composants */
const listeners = new Map<string, Set<() => void>>();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('jpr:' + key);
    return raw ? { ...fallback, ...JSON.parse(raw) } as T : fallback;
  } catch { return fallback; }
}
function readArr<T>(key: string): T[] {
  try { return JSON.parse(localStorage.getItem('jpr:' + key) || '[]'); } catch { return []; }
}

export function get<T>(key: string, fallback: T): T {
  return Array.isArray(fallback) ? (readArr(key) as unknown as T) : read(key, fallback);
}

// Date de dernière modification de chaque clé : sert à la synchro (le plus récent gagne)
const TIMES_KEY = 'jpr:times';
function readTimes(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(TIMES_KEY) || '{}'); } catch { return {}; }
}
export function getTime(key: string): number { return readTimes()[key] ?? 0; }
function writeTime(key: string, t: number) {
  try { localStorage.setItem(TIMES_KEY, JSON.stringify({ ...readTimes(), [key]: t })); } catch { /* stockage plein */ }
}

// Date de modification de chaque élément (texte, paragraphe, réglage…) : voir merge.ts
const ITEMS_KEY = 'jpr:item-times';
function readItemTimes(): Record<string, ItemTimes> {
  try { return JSON.parse(localStorage.getItem(ITEMS_KEY) || '{}'); } catch { return {}; }
}
function writeItemTimes(key: string, times: ItemTimes | undefined) {
  const all = readItemTimes();
  if (times) all[key] = times; else delete all[key];
  try { localStorage.setItem(ITEMS_KEY, JSON.stringify(all)); } catch { /* stockage plein */ }
}

/** Valeur stockée avec ses dates, telle qu'échangée par la synchro et la sauvegarde ; null si la clé est vide */
export function getEntry(key: string): Entry | null {
  const v = getRaw(key);
  const i = readItemTimes()[key];
  return v === null ? null : { v, t: getTime(key), ...(i ? { i } : {}) };
}

type ChangeFn = (key: string) => void;
const changeHandlers = new Set<ChangeFn>();
/** Appelé à chaque modification locale (pas pour les valeurs reçues de la synchro) */
export function onLocalChange(fn: ChangeFn): () => void {
  changeHandlers.add(fn);
  return () => { changeHandlers.delete(fn); };
}

/** Lit la valeur brute stockée (JSON) pour une clé, ou null */
export function getRaw(key: string): string | null {
  try { return localStorage.getItem('jpr:' + key); } catch { return null; }
}

/** Enregistre et prévient les composants abonnés. Renvoie false si le stockage a échoué (plein, indisponible). */
export function set<T>(key: string, value: T): boolean {
  let ok = true;
  const t = Date.now();
  const before = getRaw(key);
  try { localStorage.setItem('jpr:' + key, JSON.stringify(value)); writeTime(key, t); } catch { ok = false; }
  if (ok && isItemKey(key)) {
    let old: unknown;
    try { old = JSON.parse(before ?? 'null'); } catch { old = null; }
    if (key === 'settings') old = { ...DEFAULT_SETTINGS, ...(old as object | null) };
    writeItemTimes(key, stampItems(key, old, value, readItemTimes()[key] ?? {}, t));
  }
  listeners.get(key)?.forEach(fn => fn());
  if (ok) changeHandlers.forEach(fn => fn(key));
  return ok;
}

/** Valeur issue de la synchro : écrite avec ses dates d'origine, sans déclencher un nouvel envoi */
export function setEntry(key: string, e: Entry): void {
  try { localStorage.setItem('jpr:' + key, e.v); writeTime(key, e.t); } catch { return; }
  if (e.i) writeItemTimes(key, e.i);
  listeners.get(key)?.forEach(fn => fn());
}

/** Efface une clé locale sans la renvoyer à la synchro (déconnexion : les données restent sur le compte) */
export function clearKey(key: string): void {
  try {
    localStorage.removeItem('jpr:' + key);
    const times = readTimes();
    delete times[key];
    localStorage.setItem(TIMES_KEY, JSON.stringify(times));
  } catch { /* stockage indisponible */ }
  writeItemTimes(key, undefined);
  listeners.get(key)?.forEach(fn => fn());
}

// Un autre onglet a modifié une clé : sans relecture, cet onglet réécrirait son ancienne valeur par-dessus
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key?.startsWith('jpr:')) listeners.get(e.key.slice(4))?.forEach(fn => fn());
});

export function useStored<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => get(key, fallback));
  useEffect(() => {
    const fn = () => setValue(get(key, fallback));
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(fn);
    return () => { listeners.get(key)!.delete(fn); };
  }, [key]);
  return [value, (v: T) => set(key, v)];
}

// ===== Réglages =====
export type FuriganaMode = 'all' | 'vocab' | 'unknown' | 'hover' | 'vocab-hover' | 'none';
export type Theme = 'auto' | 'light' | 'dark';
export type Palette = 'classic' | 'wada-309' | 'wada-306';
export const PALETTES: { id: Palette; label: string; title: string; colors: string[] }[] = [
  { id: 'classic', label: '朱 Vermillon', title: 'Papier crème, vermillon et indigo', colors: ['#b8432f', '#2f6f8f', '#3f8a5a'] },
  { id: 'wada-309', label: '藍 Indigo', title: 'Gris neutre, indigo et ocre (Sanzo Wada n° 309)', colors: ['#3E5A7A', '#8A5C34', '#4F7A8A'] },
  { id: 'wada-306', label: '松 Pin', title: 'Gris neutre, vert pin et sarcelle (Sanzo Wada n° 306)', colors: ['#4A6E50', '#4E6F78', '#8A7040'] },
];

export interface Settings {
  furigana: FuriganaMode;
  translations: 'hidden' | 'shown';
  ttsRate: number;
  fontSize: number;
  theme: Theme;
  palette: Palette;
  jaFont: JaFont;
}
export const DEFAULT_SETTINGS: Settings = { furigana: 'all', translations: 'hidden', ttsRate: 0.85, fontSize: 1.35, theme: 'auto', palette: 'classic', jaFont: 'mincho' };
export const useSettings = () => useStored<Settings>('settings', DEFAULT_SETTINGS);

// ===== Progression =====
export const useReadTexts = () => useStored<string[]>('read', []);

// ===== Position de lecture (paragraphe en haut de l'écran) =====
export interface Position { p: number; total: number; at: number }
export const usePositions = () => useStored<Record<string, Position>>('positions', {});

// ===== Questions de compréhension (dernier résultat par texte) =====
export interface QuizResult { score: number; total: number; at: number }
export const useQuizResults = () => useStored<Record<string, QuizResult>>('quiz', {});

// ===== Paragraphes validés (compris), par texte =====
export const useValidated = () => useStored<Record<string, number[]>>('validated', {});
