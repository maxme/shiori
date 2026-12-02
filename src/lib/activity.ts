/**
 * Journal d'activité : temps de lecture estimé, paragraphes cochés, historique des quiz,
 * instantanés WaniKani. Stocké dans la clé « activity » (synchronisée, fusion dédiée, voir sync.ts).
 * Les dictionnaires (kanji, mots, grammaire) ne sont pas stockés : ils sont calculés à partir
 * des paragraphes cochés « lu », donc ils restent cohérents si on décoche un paragraphe.
 */
import { get, set, getRaw, useStored } from './store';
import { isLink, type Piece, type Text } from './types';

/** gram : pour chaque point de grammaire, nombre de paragraphes cochés ce jour-là qui le contiennent */
export interface Day { min: number; checks: number; texts: Record<string, number>; gram?: Record<string, number> }
export interface QuizAttempt { textId: string; at: number; score: number; total: number; answers: boolean[] }
export interface WkSnap { at: number; level: number; guru: number }
export interface Activity { days: Record<string, Day>; quiz: QuizAttempt[]; wk: WkSnap[] }

export const EMPTY_ACTIVITY: Activity = { days: {}, quiz: [], wk: [] };
const KEY = 'activity';
const QUIZ_MAX = 500;
const WK_MAX = 200;
const KANJI_RE = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/;

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function normalize(a: Partial<Activity> | null | undefined): Activity {
  return { days: a?.days ?? {}, quiz: a?.quiz ?? [], wk: a?.wk ?? [] };
}
export const useActivity = () => useStored<Activity>(KEY, EMPTY_ACTIVITY);
export function getActivity(): Activity {
  return normalize(get<Activity>(KEY, EMPTY_ACTIVITY));
}

const today = (a: Activity): Day => a.days[dayKey()] ?? { min: 0, checks: 0, texts: {} };

/** Ajoute du temps de lecture (en minutes) pour un texte, aujourd'hui */
export function addMinutes(textId: string, min: number): void {
  if (min <= 0) return;
  const a = getActivity();
  const d = today(a);
  d.min += min;
  d.texts[textId] = (d.texts[textId] ?? 0) + min;
  a.days[dayKey()] = d;
  set(KEY, a);
}

/** Un paragraphe vient d'être coché « lu » ; grammar = points de grammaire présents dans ce paragraphe */
export function recordCheck(grammar: string[] = []): void {
  const a = getActivity();
  const d = today(a);
  d.checks += 1;
  if (grammar.length) {
    d.gram = { ...(d.gram ?? {}) };
    for (const g of new Set(grammar)) d.gram[g] = (d.gram[g] ?? 0) + 1;
  }
  a.days[dayKey()] = d;
  set(KEY, a);
}

export function recordQuiz(att: QuizAttempt): void {
  const a = getActivity();
  a.quiz = [...a.quiz, att].slice(-QUIZ_MAX);
  set(KEY, a);
}

/** Un instantané par jour : remplace celui du jour s'il existe */
export function recordWk(level: number, guru: number): void {
  const a = getActivity();
  const k = dayKey();
  const snap: WkSnap = { at: Date.now(), level, guru };
  a.wk = [...a.wk.filter(s => dayKey(new Date(s.at)) !== k), snap].slice(-WK_MAX);
  set(KEY, a);
}

/** Fusion de deux journaux : jours et textes gardent le plus grand total, historiques en union */
export function mergeActivity(a: Activity, b: Activity): Activity {
  const days: Record<string, Day> = { ...a.days };
  for (const [k, d] of Object.entries(b.days)) {
    const o = days[k];
    if (!o) { days[k] = d; continue; }
    const texts: Record<string, number> = { ...o.texts };
    for (const [t, m] of Object.entries(d.texts)) texts[t] = Math.max(texts[t] ?? 0, m);
    const gram: Record<string, number> = { ...(o.gram ?? {}) };
    for (const [g, n] of Object.entries(d.gram ?? {})) gram[g] = Math.max(gram[g] ?? 0, n);
    days[k] = {
      min: Object.values(texts).reduce((s, m) => s + m, 0),
      checks: Math.max(o.checks, d.checks),
      texts,
      gram,
    };
  }
  const quizMap = new Map<string, QuizAttempt>();
  for (const q of [...a.quiz, ...b.quiz]) quizMap.set(`${q.textId}@${q.at}`, q);
  const wkMap = new Map<number, WkSnap>();
  for (const s of [...a.wk, ...b.wk]) wkMap.set(s.at, s);
  return {
    days,
    quiz: [...quizMap.values()].sort((x, y) => x.at - y.at).slice(-QUIZ_MAX),
    wk: [...wkMap.values()].sort((x, y) => x.at - y.at).slice(-WK_MAX),
  };
}

/** Appelé par la synchro : fusionne la valeur distante avec la locale, sans effacer l'une ou l'autre */
export function mergeRemoteActivity(remoteRaw: string): void {
  const localRaw = getRaw(KEY);
  let remote: Partial<Activity>;
  try { remote = JSON.parse(remoteRaw); } catch { return; }
  let local: Partial<Activity> = {};
  try { local = localRaw ? JSON.parse(localRaw) : {}; } catch { /* locale illisible : on prend la distante */ }
  const merged = mergeActivity(normalize(local), normalize(remote));
  const json = JSON.stringify(merged);
  if (json !== localRaw) set(KEY, merged);
}

// ===== Dictionnaires (calculés à partir des paragraphes cochés) =====

/** Un endroit où l'entrée apparaît : texte et index global du paragraphe */
export interface Spot { textId: string; p: number }
export interface DictEntry { key: string; label: string; sub: string; count: number; texts: number; spots: Spot[] }

/** Compte les kanji, mots et points de grammaire rencontrés dans les paragraphes cochés « lu » */
export function computeDictionaries(texts: Text[], validated: Record<string, number[]>) {
  type Maps = Map<string, DictEntry>;
  const kanji: Maps = new Map();
  const vocab: Maps = new Map();
  const grammar: Maps = new Map();
  const seen = new Set<string>(); // évite de compter deux fois le même paragraphe pour une entrée

  const hit = (m: Maps, tag: string, key: string, label: string, sub: string, textId: string, p: number) => {
    let e = m.get(key);
    if (!e) { e = { key, label, sub, count: 0, texts: 0, spots: [] }; m.set(key, e); }
    e.count += 1;
    const once = `${tag}|${key}|${textId}|${p}`;
    if (!seen.has(once)) {
      seen.add(once);
      e.spots.push({ textId, p });
    }
    const perText = `${tag}|${key}|${textId}`;
    if (!seen.has(perText)) { seen.add(perText); e.texts += 1; }
  };
  const addKanji = (w: string, textId: string, p: number) => {
    for (const c of w) if (KANJI_RE.test(c)) hit(kanji, 'k', c, c, '', textId, p);
  };
  const addPiece = (piece: Piece, textId: string, p: number) => {
    if (typeof piece !== 'string') addKanji(piece.w, textId, p);
  };

  for (const text of texts) {
    const paras = text.sections.flatMap(s => s.paragraphs);
    for (const p of validated[text.id] ?? []) {
      const para = paras[p];
      if (!para) continue;
      for (const seg of para.ja) {
        if (isLink(seg)) {
          for (const part of seg.parts) addPiece(part, text.id, p);
          if (seg.v) {
            const entry = text.vocab[seg.v];
            const key = entry?.word ?? seg.v;
            const sub = entry ? `${entry.reading} · ${entry.fr}${entry.jlpt ? ` · ${entry.jlpt}` : ''}` : '';
            hit(vocab, 'v', key, key, sub, text.id, p);
          }
          if (seg.g) {
            const entry = text.grammar[seg.g];
            const key = entry?.pattern ?? seg.g;
            const sub = entry ? `${entry.fr}${entry.level ? ` · ${entry.level}` : ''}` : '';
            hit(grammar, 'g', key, key, sub, text.id, p);
          }
        } else {
          addPiece(seg, text.id, p);
        }
      }
    }
  }
  const sort = (m: Maps) => [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ja'));
  return { kanji: sort(kanji), vocab: sort(vocab), grammar: sort(grammar) };
}
