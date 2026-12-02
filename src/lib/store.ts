import { useEffect, useState } from 'preact/hooks';
import type { JaFont } from './fonts';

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
  try { localStorage.setItem('jpr:' + key, JSON.stringify(value)); writeTime(key, t); } catch { ok = false; }
  listeners.get(key)?.forEach(fn => fn());
  if (ok) changeHandlers.forEach(fn => fn(key));
  return ok;
}

/** Valeur reçue de la synchro : on l'écrit avec sa date d'origine, sans la renvoyer au serveur */
export function setFromRemote(key: string, raw: string, t: number): void {
  try { localStorage.setItem('jpr:' + key, raw); writeTime(key, t); } catch { return; }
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
  listeners.get(key)?.forEach(fn => fn());
}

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
export type Palette = 'classic' | 'wada-313' | 'wada-309' | 'wada-306' | 'wada-316';
export const PALETTES: { id: Palette; label: string; title: string; colors: string[] }[] = [
  { id: 'classic', label: 'Classique', title: 'Couleurs d\'origine', colors: ['#b8432f', '#2f6f8f', '#3f8a5a', '#7a3e9d'] },
  { id: 'wada-313', label: 'Rouge', title: 'Sanzo Wada n° 313', colors: ['#CD002D', '#FFF100', '#00873A', '#191110'] },
  { id: 'wada-309', label: 'Bleu', title: 'Sanzo Wada n° 309', colors: ['#F2A84B', '#F18F44', '#373F68', '#00486C'] },
  { id: 'wada-306', label: 'Vert', title: 'Sanzo Wada n° 306', colors: ['#F9EE28', '#009087', '#008E5C', '#C8E7E9'] },
  { id: 'wada-316', label: 'Violet', title: 'Sanzo Wada n° 316', colors: ['#8C1D19', '#008E5C', '#443580', '#551C68'] },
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
