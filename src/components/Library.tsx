import { useEffect, useState } from 'preact/hooks';
import type { LibraryEntry } from '../lib/types';
import { loadLibrary } from '../lib/text';
import { useReadTexts, useSettings, usePositions, useQuizResults } from '../lib/store';
import { useSync } from '../lib/sync';

export function Library() {
  const [list, setList] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [readTexts] = useReadTexts();
  const [positions] = usePositions();
  const [quiz] = useQuizResults();
  const [settings, setSettings] = useSettings();
  const sync = useSync();
  const isDark = settings.theme === 'dark' || (settings.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { loadLibrary().then(setList, e => setError(String(e.message ?? e))); }, []);

  // « Lu » = le texte a été marqué comme lu dans le lecteur (bouton « Marquer comme lu »)
  const isRead = (t: LibraryEntry) => readTexts.includes(t.id);
  const mine = list?.filter(t => t.imported && !isRead(t)) ?? [];
  const builtin = list?.filter(t => !t.imported && !isRead(t)) ?? [];
  const done = list?.filter(isRead) ?? [];

  const renderList = (items: LibraryEntry[]) => (
    <ul class="library">
      {items.map(t => {
        const pos = positions[t.id];
        const pct = pos ? Math.round(((pos.p + 1) / Math.max(pos.total, 1)) * 100) : 0;
        const q = quiz[t.id];
        return (
        <li key={t.id}>
          <a href={`#t-${t.id}`} class="lib-card">
            <div class="lib-top">
              <span lang="ja" class="lib-ja">{t.title.ja}</span>
              <span class="badge">{t.level}</span>
            </div>
            <div class="lib-fr">{t.title.fr}</div>
            {t.description && <div class="muted small">{t.description}</div>}
            <div class="muted small">
              {t.paragraphCount} paragraphes · {t.vocabCount} mots
              {t.questionCount ? <span> · {q ? `quiz ${q.score}/${q.total}` : `${t.questionCount} questions`}</span> : null}
              {pos && <span class="status-tag"> · en cours, {pct}{" "}%</span>}
            </div>
            {pos && <div class="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>}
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
      {error && <p class="error">{error}</p>}
      {!list && !error && <p class="muted">Chargement…</p>}
      {mine.length > 0 && (
        <section>
          <h2>Mes textes <span class="muted small">{sync.session ? 'liés à ton compte' : 'sur cet appareil'}</span></h2>
          {renderList(mine)}
        </section>
      )}
      {builtin.length > 0 && (
        <section>
          <h2>Bibliothèque <span class="muted small">textes intégrés</span></h2>
          {renderList(builtin)}
        </section>
      )}
      {done.length > 0 && (
        <section>
          <h2>Déjà lu <span class="muted small">{done.length} {done.length > 1 ? 'textes' : 'texte'}</span></h2>
          {renderDone(done)}
        </section>
      )}
    </div>
  );
}
