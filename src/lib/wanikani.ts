/**
 * Option WaniKani : synchronise tes kanji via l'API v2 (token personnel, lecture seule).
 * Crée un token sur https://www.wanikani.com/settings/personal_access_tokens
 * Les données restent dans le navigateur (localStorage).
 */
import { get, set, useStored } from './store';
import { recordWk } from './activity';

export interface WkData {
  token: string;
  userLevel: number;
  kanjiLevels: Record<string, number>; // 字 → niveau WaniKani
  guru: string[];                       // kanji au stade Guru ou plus
  syncedAt: number;
  mode: 'level' | 'guru';               // critère « kanji connu »
  level: number;                        // niveau choisi (mode level)
}
export const EMPTY_WK: WkData = { token: '', userLevel: 0, kanjiLevels: {}, guru: [], syncedAt: 0, mode: 'guru', level: 0 };
export const useWanikani = () => useStored<WkData>('wanikani', EMPTY_WK);

const API = 'https://api.wanikani.com/v2';

async function getAll<T>(url: string, token: string, onPage?: (n: number) => void): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = url;
  while (next) {
    const r: Response = await fetch(next, { headers: { Authorization: `Bearer ${token}`, 'Wanikani-Revision': '20170710' } });
    if (r.status === 401) throw new Error('Token WaniKani refusé');
    if (!r.ok) throw new Error(`Erreur WaniKani (${r.status})`);
    const j = await r.json();
    if (Array.isArray(j.data)) out.push(...j.data); else out.push(j);
    next = j.pages?.next_url ?? null;
    onPage?.(out.length);
  }
  return out;
}

export async function syncWanikani(token: string, onProgress?: (msg: string) => void): Promise<WkData> {
  onProgress?.('Profil…');
  const [user] = await getAll<{ data: { level: number } }>(`${API}/user`, token);
  onProgress?.('Liste des kanji…');
  const subjects = await getAll<{ id: number; data: { characters: string; level: number } }>(
    `${API}/subjects?types=kanji`, token, n => onProgress?.(`Kanji : ${n}…`));
  const byId = new Map(subjects.map(s => [s.id, s.data.characters]));
  const kanjiLevels: Record<string, number> = {};
  for (const s of subjects) kanjiLevels[s.data.characters] = s.data.level;
  onProgress?.('Ta progression…');
  const assigns = await getAll<{ data: { subject_id: number } }>(
    `${API}/assignments?subject_types=kanji&srs_stages=5,6,7,8,9`, token, n => onProgress?.(`Progression : ${n}…`));
  const guru = assigns.map(a => byId.get(a.data.subject_id)).filter((c): c is string => !!c);
  const prev = get('wanikani', EMPTY_WK);
  const data: WkData = {
    ...prev, token, userLevel: user.data.level, kanjiLevels, guru, syncedAt: Date.now(),
    level: prev.level || user.data.level,
  };
  set('wanikani', data);
  recordWk(user.data.level, guru.length);
  return data;
}

/** Ensemble des kanji considérés comme connus (vide si pas synchronisé) */
export function knownKanji(wk: WkData): Set<string> {
  if (!wk.syncedAt) return new Set();
  if (wk.mode === 'guru') return new Set(wk.guru);
  const lvl = wk.level || wk.userLevel;
  return new Set(Object.entries(wk.kanjiLevels).filter(([, l]) => l <= lvl).map(([k]) => k));
}
