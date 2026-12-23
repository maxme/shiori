import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LibraryEntry } from '../lib/types';
import { loadLibrary } from '../lib/text';
import { useReadTexts, useSettings, usePositions, useQuizResults, useStored, useValidated } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { useDueReviews } from '../lib/use-review';
import { SESSION } from './Review';
import { useSync } from '../lib/sync';

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];

export function Library() {
  const [list, setList] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [readTexts] = useReadTexts();
  const [positions] = usePositions();
  const [quiz] = useQuizResults();
  const [validated] = useValidated();
  const [settings, setSettings] = useSettings();
  const sync = useSync();
  const [wk] = useWanikani();
  const known = useMemo(() => knownKanji(wk), [wk]);
  const { due } = useDueReviews();
  const [filter, setFilter] = useStored('library-filter', { level: '' });
  const isDark = settings.theme === 'dark' || (settings.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { loadLibrary().then(setList, e => setError(String(e.message ?? e))); }, []);

  // « Lu » = le texte a été marqué comme lu dans le lecteur (bouton « Marquer comme lu »)
  const isRead = (t: LibraryEntry) => readTexts.includes(t.id);
  const levels = LEVELS.filter(l => list?.some(t => t.level === l));
  const level = levels.includes(filter.level) ? filter.level : ''; // le dernier texte de ce niveau a pu être supprimé
  const visible = list?.filter(t => !level || t.level === level) ?? [];
  const mine = visible.filter(t => t.imported && !isRead(t));
  const builtin = visible.filter(t => !t.imported && !isRead(t));
  const done = visible.filter(isRead);
  /** Part des kanji du texte déjà appris sur WaniKani ; null sans synchro WaniKani */
  const knownPct = (t: LibraryEntry) => known.size && t.kanji
    ? Math.round(([...t.kanji].filter(c => known.has(c)).length / [...t.kanji].length) * 100) : null;

  const renderList = (items: LibraryEntry[]) => (
    <ul class="library">
      {items.map(t => {
        const pos = positions[t.id];
        // Progression : la plus avancée entre la position de lecture et les paragraphes validés (✓),
        // pour qu'elle ne disparaisse pas quand on remonte en haut du texte
        const posPct = pos ? Math.round(((pos.p + 1) / Math.max(pos.total, 1)) * 100) : 0;
        const nVal = validated[t.id]?.length ?? 0;
        const valPct = nVal ? Math.round((nVal / Math.max(t.paragraphCount, 1)) * 100) : 0;
        const pct = Math.min(100, Math.max(posPct, valPct));
        const q = quiz[t.id];
        const kp = knownPct(t);
        return (
        <li key={t.id}>
          <a href={`#t-${t.id}`} class="lib-card">
            <div class="lib-head">
              <div class="lib-titles">
                <span lang="ja" class="lib-ja">{t.title.ja}</span>
                <span class="lib-fr">{t.title.fr}</span>
              </div>
              <span class={`lvl lvl-${t.level.toLowerCase()}`} title={`Niveau JLPT ${t.level}`}>{t.level}</span>
            </div>
            {t.description && <p class="lib-desc">{t.description}</p>}
            <ul class="lib-meta">
              <li>{t.paragraphCount} paragraphes</li>
              <li>{t.vocabCount} mots</li>
              {kp !== null && <li>{kp} % kanji connus</li>}
              {t.questionCount ? <li>{q ? `quiz ${q.score}/${q.total}` : `${t.questionCount} questions`}</li> : null}
            </ul>
            {pct > 0 && (
              <div class="lib-progress">
                <div class="lib-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
                <span class="lib-pct">en cours · {pct} %</span>
              </div>
            )}
          </a>
        </li>
        );
      })}
    </ul>
  );

  // Textes déjà lus : grisés, titre seul
  const renderDone = (items: LibraryEntry[]) => (
    <ul class="library library-done">
      {items.map(t => (
        <li key={t.id}>
          <a href={`#t-${t.id}`} class="lib-card lib-card-done">
            <span lang="ja" class="lib-ja">{t.title.ja}</span>
            <span class="lib-fr">{t.title.fr}</span>
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <div class="page">
      <header class="app-head">
        <button class="icon-btn theme-btn" aria-label={isDark ? 'Thème clair' : 'Thème sombre'}
          onClick={() => setSettings({ ...settings, theme: isDark ? 'light' : 'dark' })}>{isDark ? '☀' : '☾'}</button>
        <h1><span lang="ja">栞</span> Lecteur japonais</h1>
        <p class="muted">Touche un mot souligné pour sa fiche, un passage surligné pour la grammaire.</p>
      </header>
      <a href="#importer" class="btn import-btn">＋ Importer un texte d'un LLM</a>
      {!!due?.length && (
        <a href="#relire" class="review-card">
          <span class="review-mark" lang="ja" aria-hidden="true">復</span>
          <span><b>À relire</b><span class="muted small">{due.length > SESSION ? `${SESSION} paragraphes sur ${due.length}` : `${due.length} paragraphe${due.length > 1 ? 's' : ''}`}, pour revoir des mots peu vus</span></span>
          <span aria-hidden="true">→</span>
        </a>
      )}
      {levels.length > 1 && (
        <div class="seg level-filter" role="radiogroup" aria-label="Filtrer par niveau">
          {['', ...levels].map(l => (
            <button key={l} role="radio" aria-checked={level === l} class={level === l ? 'on' : ''}
              onClick={() => setFilter({ level: l })}>{l || 'Tous'}</button>
          ))}
        </div>
      )}
      {error && <p class="error">{error}</p>}
      {!list && !error && <p class="muted">Chargement…</p>}
      {mine.length > 0 && (
        <section class="lib-section">
          <h2>Mes textes <span class="lib-count">{mine.length}</span> <span class="lib-hint">{sync.session ? 'liés à ton compte' : 'sur cet appareil'}</span></h2>
          {renderList(mine)}
        </section>
      )}
      {builtin.length > 0 && (
        <section class="lib-section">
          <h2>Bibliothèque <span class="lib-count">{builtin.length}</span> <span class="lib-hint">textes intégrés</span></h2>
          {renderList(builtin)}
        </section>
      )}
      {done.length > 0 && (
        <section class="lib-section">
          <h2>Déjà lu <span class="lib-count">{done.length}</span> <span class="lib-hint">{done.length > 1 ? 'textes' : 'texte'}</span></h2>
          {renderDone(done)}
        </section>
      )}
    </div>
  );
}
