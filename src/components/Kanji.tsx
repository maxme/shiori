import { useEffect, useMemo, useState } from 'preact/hooks';
import { kanjiWords, type KanjiWords } from '../lib/kanji-words';
import { useImported } from '../lib/import';

/** Référence des kanji : tous les jōyō et ceux des textes intégrés (générée par scripts/build-kanji.py) */
interface KanjiInfo {
  s: number;                 // nombre de traits
  g: number | null;          // année scolaire (1-6 primaire, 7-8 collège, 9-10 prénoms) ; null = hors jōyō
  j: number | null;          // niveau JLPT (N5 = 5 … N1 = 1)
  on: string[];              // lectures on (katakana/hiragana tels que dans KANJIDIC)
  kun: string[];             // lectures kun ; (…) = okurigana
  fr: string;                // sens en français
  comp: string[];            // composants (premier niveau)
}
interface KanjiData {
  kanji: Record<string, KanjiInfo>;
  words: KanjiWords;         // mots des textes intégrés
}

const base = import.meta.env.BASE_URL;
let dataP: Promise<KanjiData> | null = null;
let strokesP: Promise<Record<string, string[]>> | null = null;

const getJson = <T,>(path: string): Promise<T> =>
  fetch(`${base}${path}`).then(r => { if (!r.ok) throw new Error(`Impossible de charger ${path}`); return r.json() as Promise<T>; });

/** Chargé une fois puis gardé en mémoire ; mis en cache hors ligne par le service worker */
export const loadKanjiData = (): Promise<KanjiData> => (dataP ??= Promise.all([
  getJson<Record<string, KanjiInfo>>('kanji/reference.json'), getJson<KanjiWords>('kanji/words.json'),
]).then(([kanji, words]) => ({ kanji, words })).catch(e => { dataP = null; throw e; }));
const loadStrokes = (): Promise<Record<string, string[]>> => (strokesP ??= getJson<Record<string, string[]>>('kanji/strokes.json').catch(e => { strokesP = null; throw e; }));

/** Hook : données kanji (null pendant le chargement) */
function useKanjiData() {
  const [data, setData] = useState<KanjiData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { loadKanjiData().then(setData, e => setError(String(e.message ?? e))); }, []);
  return { data, error };
}

const gradeLabel = (info: KanjiInfo) => {
  if (info.g == null || info.g > 8) return 'Hors jōyō';
  if (info.g <= 6) return `Primaire · ${info.g === 1 ? '1re' : info.g + 'e'} année`;
  return 'Collège';
};

/** Fiche d'un kanji : lectures, sens, composants, ordre des traits, mots des textes */
export function KanjiCard({ char, onOpen }: { char: string; onOpen: (c: string) => void }) {
  const { data, error } = useKanjiData();
  const [imported] = useImported();
  const own = useMemo(() => kanjiWords(imported), [imported]);
  if (error) return <div class="card kanji-card"><p class="error">{error}</p></div>;
  if (!data) return <div class="card kanji-card"><p class="muted">Chargement…</p></div>;
  const info = data.kanji[char];
  if (!info) {
    return (
      <div class="card kanji-card">
        <div class="kanji-glyph" lang="ja">{char}</div>
        <p class="muted">Pas de fiche détaillée pour ce kanji : il ne fait pas partie des jōyō.</p>
      </div>
    );
  }
  const words = [...(own[char]?.w ?? []), ...(data.words[char]?.w ?? [])];
  const inTexts = (own[char]?.in ?? 0) + (data.words[char]?.in ?? 0);
  const joyo = info.g != null && info.g <= 8;
  return (
    <div class="card kanji-card">
      <div class="card-top">
        <div class="kanji-glyph" lang="ja" aria-label={`Kanji ${char}`}>{char}</div>
        <div class="kanji-tags">
          {info.j && <span class="badge">N{info.j}</span>}
          <span class={`badge ${joyo ? '' : 'badge-off'}`}>{gradeLabel(info)}</span>
          <span class="muted small">{info.s} traits</span>
        </div>
      </div>
      <p class="meaning">{info.fr}</p>
      <dl class="kanji-readings">
        <div><dt>On</dt><dd lang="ja">{info.on.join('、') || '—'}</dd></div>
        <div><dt>Kun</dt><dd lang="ja">{info.kun.join('、') || '—'}</dd></div>
      </dl>
      {info.comp.length > 0 && (
        <div class="kanji-comp">
          <span class="muted small">Composants</span>
          {info.comp.map((c, i) => data.kanji[c]
            ? <button key={i} class="kj-chip" lang="ja" onClick={() => onOpen(c)} aria-label={`Fiche du kanji ${c}`}>{c}</button>
            : <span key={i} class="kj-chip static" lang="ja">{c}</span>)}
        </div>
      )}
      <StrokeOrder char={char} />
      <section class="kanji-words">
        <h3 class="kanji-sub">Dans tes textes</h3>
        {words.length === 0
          ? <p class="muted small">{inTexts
            ? `Aucun mot du lexique n'utilise ce kanji. Il apparaît dans ${inTexts} texte${inTexts > 1 ? 's' : ''}.`
            : "Ce kanji n'apparaît pas encore dans tes textes."}</p>
          : <ul class="kanji-word-list">
            {words.map((w, i) => (
              <li key={i}>
                <a href={`#t-${w.t}`}>
                  <span class="kw-ja" lang="ja">{w.w}</span>
                  <span class="kw-r" lang="ja">{w.r}</span>
                  <span class="kw-fr">{w.fr}</span>
                  <span class="kw-src small muted">{w.tt}</span>
                </a>
              </li>
            ))}
          </ul>}
      </section>
      <p class="muted small kanji-credit">Lectures et sens : KANJIDIC (EDRDG, CC BY-SA) · Traits et composants : KanjiVG (Ulrich Apel, CC BY-SA 3.0)</p>
    </div>
  );
}

/** Ordre des traits : chaque trait se dessine à la suite, « Rejouer » relance l'animation */
function StrokeOrder({ char }: { char: string }) {
  const [paths, setPaths] = useState<string[] | null>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    let alive = true;
    setPaths(null);
    loadStrokes().then(all => { if (alive) setPaths(all[char] ?? []); }, () => { if (alive) setPaths([]); });
    return () => { alive = false; };
  }, [char]);
  if (!paths || paths.length === 0) return null;
  return (
    <div class="kanji-stroke">
      <svg key={`${char}-${run}`} class="kanji-svg" viewBox="0 0 109 109" role="img" aria-label={`Ordre des traits de ${char}`}>
        <rect x="1" y="1" width="107" height="107" class="kg-frame" />
        <path d="M54.5 1V108M1 54.5H108" class="kg-guide" />
        {paths.map((d, i) => (
          <path key={i} d={d} pathLength={1} class="kg-stroke" style={{ animationDelay: `${i * 0.5}s` }} />
        ))}
      </svg>
      <button class="chip" onClick={() => setRun(r => r + 1)}>↻ Rejouer les traits</button>
    </div>
  );
}
