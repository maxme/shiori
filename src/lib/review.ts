/**
 * « À relire » : paragraphes déjà lus, choisis parce qu'ils contiennent des mots ou des points de grammaire
 * peu vus. Un paragraphe relu revient de plus en plus tard. Rien n'est stocké : tout se calcule à partir des
 * paragraphes cochés et du journal d'activité.
 */
import type { Activity } from './activity';
import { isLink, type Text } from './types';

/** Jours d'attente après la 1re, 2e, 3e… lecture */
const WAIT_DAYS = [2, 7, 21, 60];
const DAY_MS = 86_400_000;

export interface ReviewItem { textId: string; p: number; /** mots et grammaire peu vus de ce paragraphe */ rare: string[] }

/** « 2026-12-23 » → numéro de jour, sans effet de l'heure d'été */
const dayNumber = (k: string) => Math.round(Date.parse(`${k}T00:00:00Z`) / DAY_MS);

/** Mots et points de grammaire d'un paragraphe : clé → libellé */
function entriesOf(text: Text, p: number): Map<string, string> {
  const out = new Map<string, string>();
  for (const seg of text.sections.flatMap(s => s.paragraphs)[p]?.ja ?? []) {
    if (!isLink(seg)) continue;
    const word = seg.v && text.vocab[seg.v]?.word, pattern = seg.g && text.grammar[seg.g]?.pattern;
    if (word) out.set(`v:${word}`, word);
    if (pattern) out.set(`g:${pattern}`, pattern);
  }
  return out;
}

/** Paragraphes à relire aujourd'hui, les plus utiles d'abord */
export function dueReviews(texts: Text[], validated: Record<string, number[]>, activity: Activity, today: string): ReviewItem[] {
  // Jours où chaque paragraphe a été lu
  const readDays = new Map<string, string[]>();
  for (const [day, d] of Object.entries(activity.days))
    for (const [k, t] of Object.entries(d.paras ?? {})) if (t > 0) readDays.set(k, [...(readDays.get(k) ?? []), day]);

  const paras = texts.flatMap(text => (validated[text.id] ?? []).map(p => {
    const days = (readDays.get(`${text.id}/${p}`) ?? []).sort();
    return { textId: text.id, p, days, entries: entriesOf(text, p) };
  }));

  // Nombre de fois où chaque entrée a été vue, relectures comprises
  const seen = new Map<string, number>();
  for (const { days, entries } of paras)
    for (const k of entries.keys()) seen.set(k, (seen.get(k) ?? 0) + Math.max(1, days.length));

  return paras
    .filter(({ days, entries }) => {
      if (!entries.size) return false;
      if (!days.length) return true; // lu avant que l'app note les dates
      const wait = WAIT_DAYS[Math.min(days.length, WAIT_DAYS.length) - 1];
      return dayNumber(today) - dayNumber(days[days.length - 1]) >= wait;
    })
    .map(({ textId, p, entries }) => {
      const byRarity = [...entries].sort(([a], [b]) => seen.get(a)! - seen.get(b)!);
      return {
        textId, p,
        rare: byRarity.slice(0, 3).map(([, label]) => label),
        score: byRarity.reduce((s, [k]) => s + 1 / seen.get(k)!, 0),
      };
    })
    .sort((a, b) => b.score - a.score || a.textId.localeCompare(b.textId) || a.p - b.p)
    .map(({ score: _, ...item }) => item);
}
