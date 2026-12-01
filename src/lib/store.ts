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

/** Enregistre et prévient les composants abonnés. Renvoie false si le stockage a échoué (plein, indisponible). */
export function set<T>(key: string, value: T): boolean {
  let ok = true;
  try { localStorage.setItem('jpr:' + key, JSON.stringify(value)); } catch { ok = false; }
  listeners.get(key)?.forEach(fn => fn());
  return ok;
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

export interface Settings {
  furigana: FuriganaMode;
  translations: 'hidden' | 'shown';
  ttsRate: number;
  fontSize: number;
  theme: Theme;
  jaFont: JaFont;
}
export const DEFAULT_SETTINGS: Settings = { furigana: 'all', translations: 'hidden', ttsRate: 0.85, fontSize: 1.35, theme: 'auto', jaFont: 'mincho' };
export const useSettings = () => useStored<Settings>('settings', DEFAULT_SETTINGS);

// ===== Mes mots =====
export interface SavedWord {
  key: string;        // textId:vocabId
  word: string;
  reading: string;
  fr: string;
  textId: string;
  textTitle: string;
  sentence?: string;  // phrase d'origine (contexte)
  addedAt: number;
}
export const useSavedWords = () => useStored<SavedWord[]>('words', []);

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
