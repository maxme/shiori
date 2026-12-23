/**
 * Journal d'activité : temps de lecture estimé, paragraphes cochés, historique des quiz,
 * instantanés WaniKani. Stocké dans la clé « activity » (synchronisée, fusion dédiée, voir sync.ts).
 * Les dictionnaires (kanji, mots, grammaire) ne sont pas stockés : ils sont calculés à partir
 * des paragraphes cochés « lu », donc ils restent cohérents si on décoche un paragraphe.
 */
import { get, set, useStored } from './store';
import { isLink, type Piece, type Text } from './types';

/**
 * paras : paragraphes cochés ou relus ce jour-là (« texte/index » → heure). Heure négative : coche annulée.
 * checks et gram : anciens compteurs, gardés pour les jours enregistrés avant `paras`.
 */
export interface Day {
  min: number; checks: number; texts: Record<string, number>; gram?: Record<string, number>; paras?: Record<string, number>;
}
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

/** Des paragraphes viennent d'être cochés « lu » ou relus. Un paragraphe compte une seule fois par jour. */
export function recordChecks(textId: string, paras: number[]): void {
  if (!paras.length) return;
  const a = getActivity();
  const d = today(a);
  d.paras = { ...d.paras };
  for (const p of paras) d.paras[`${textId}/${p}`] = Date.now();
  a.days[dayKey()] = d;
  set(KEY, a);
}

/** Coche annulée : le paragraphe ne compte plus pour aujourd'hui (les autres jours ne changent pas) */
export function undoCheck(textId: string, p: number): void {
  const a = getActivity();
  const d = a.days[dayKey()];
  const k = `${textId}/${p}`;
  if (!d?.paras?.[k]) return;
  d.paras = { ...d.paras, [k]: -Date.now() };
  set(KEY, a);
}

/** Nombre de paragraphes lus un jour donné */
export const dayChecks = (d: Day | undefined): number =>
  d ? d.checks + Object.values(d.paras ?? {}).filter(t => t > 0).length : 0;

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

/** Ordre fixe : deux appareils à jour ont exactement le même journal */
const sortKeys = <T,>(o: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));

/** Fusion de deux journaux : jours et textes gardent le plus grand total, historiques en union */
export function mergeActivity(a: Activity, b: Activity): Activity {
  const merged: Record<string, Day> = { ...a.days };
  for (const [k, d] of Object.entries(b.days)) {
    const o = merged[k];
    if (!o) { merged[k] = d; continue; }
    const texts: Record<string, number> = { ...o.texts };
    for (const [t, m] of Object.entries(d.texts)) texts[t] = Math.max(texts[t] ?? 0, m);
    const gram: Record<string, number> = { ...(o.gram ?? {}) };
    for (const [g, n] of Object.entries(d.gram ?? {})) gram[g] = Math.max(gram[g] ?? 0, n);
    // le dernier geste (coché ou annulé) gagne
    const paras: Record<string, number> = { ...(o.paras ?? {}) };
    for (const [p, t] of Object.entries(d.paras ?? {})) if (Math.abs(t) > Math.abs(paras[p] ?? 0)) paras[p] = t;
    merged[k] = {
      min: Object.values(sortKeys(texts)).reduce((s, m) => s + m, 0),
      checks: Math.max(o.checks, d.checks),
      texts: sortKeys(texts),
      ...(Object.keys(gram).length ? { gram: sortKeys(gram) } : {}),
      ...(Object.keys(paras).length ? { paras: sortKeys(paras) } : {}),
    };
  }
  const days = sortKeys(merged);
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

/** Fusion des valeurs JSON brutes, pour la synchro. Un journal illisible est ignoré. */
export function mergeActivityRaw(localRaw: string, remoteRaw: string): string {
  const parse = (raw: string): Partial<Activity> | null => { try { return JSON.parse(raw); } catch { return null; } };
  return JSON.stringify(mergeActivity(normalize(parse(localRaw)), normalize(parse(remoteRaw))));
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
