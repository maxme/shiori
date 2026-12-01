import { useEffect, useState } from 'preact/hooks';
import type { LibraryEntry } from '../lib/types';
import { loadLibrary } from '../lib/text';
import { useReadTexts, useSettings, usePositions, useQuizResults } from '../lib/store';

export function Library() {
  const [list, setList] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [readTexts] = useReadTexts();
  const [positions] = usePositions();
  const [quiz] = useQuizResults();
  const [settings, setSettings] = useSettings();
  const isDark = settings.theme === 'dark' || (settings.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { loadLibrary().then(setList, e => setError(String(e.message ?? e))); }, []);

  return (
    <div class="page">
      <header class="app-head">
        <button class="icon-btn theme-btn" aria-label={isDark ? 'Thème clair' : 'Thème sombre'}
          onClick={() => setSettings({ ...settings, theme: isDark ? 'light' : 'dark' })}>{isDark ? '☀' : '☾'}</button>
        <h1><span lang="ja">読む</span> Lecteur japonais</h1>
        <p class="muted">Touche un mot souligné pour sa fiche, un passage surligné pour la grammaire.</p>
      </header>
      <a href="#importer" class="btn import-btn">＋ Importer un texte d'un LLM</a>
      {error && <p class="error">{error}</p>}
      {!list && !error && <p class="muted">Chargement…</p>}
      <ul class="library">
        {list?.map(t => {
          const read = readTexts.includes(t.id);
          const pos = !read && positions[t.id];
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
                {t.imported && <span> · importé</span>}
                {t.questionCount ? <span> · {q ? `quiz ${q.score}/${q.total}` : `${t.questionCount} questions`}</span> : null}
                {read && <span class="read-tag"> · ✓ lu</span>}
                {pos && <span class="status-tag"> · en cours, {pct}{"\u00a0"}%</span>}
              </div>
              {pos && <div class="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>}
            </a>
          </li>
          );
        })}
      </ul>
    </div>
  );
}
