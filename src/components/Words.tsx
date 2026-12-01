import { useState } from 'preact/hooks';
import { useSavedWords } from '../lib/store';
import { ankiTsv, download } from '../lib/anki';
import { speak, ttsAvailable } from '../lib/tts';
import { useSettings } from '../lib/store';

export function Words() {
  const [words, setWords] = useSavedWords();
  const [settings] = useSettings();
  const sorted = [...words].sort((a, b) => b.addedAt - a.addedAt);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(ankiTsv(sorted)); setCopied('✓ Copié — colle-le dans un fichier .txt'); }
    catch { setCopied('Copie impossible dans ce navigateur'); }
  };

  return (
    <div class="page">
      <header class="app-head">
        <h1>Mes mots <span class="muted">({words.length})</span></h1>
        <p class="muted">Ajoute des mots depuis leurs fiches, puis exporte-les vers Anki.</p>
      </header>
      {words.length > 0 && (
        <div class="actions">
          <button class="btn primary" onClick={() => download(`jp-reader-anki-${new Date().toISOString().slice(0, 10)}.txt`, ankiTsv(sorted))}>
            ⬇ Exporter pour Anki
          </button>
          <button class="btn" onClick={copy}>Copier</button>
          {confirmClear
            ? <button class="btn danger" onClick={() => { setWords([]); setConfirmClear(false); }}>Confirmer ?</button>
            : <button class="btn" onClick={() => setConfirmClear(true)}>Vider</button>}
        </div>
      )}
      {copied && <p class="small">{copied}</p>}
      {words.length > 0 && (
        <p class="muted small">Dans Anki : Fichier → Importer, puis choisis le fichier. Colonnes : mot, lecture, français, phrase, source.</p>
      )}
      {words.length === 0 && <p class="empty">Aucun mot pour l'instant. Ouvre un texte, touche un mot souligné, puis « Ajouter à mes mots ».</p>}
      <ul class="word-list">
        {sorted.map(w => (
          <li key={w.key} class="word-row">
            <div class="word-main">
              <span lang="ja" class="wl-word">{w.word}</span>
              <span lang="ja" class="wl-reading">{w.reading}</span>
              <div class="wl-fr">{w.fr}</div>
              {w.sentence && <div lang="ja" class="wl-sentence">{w.sentence}</div>}
            </div>
            <div class="word-btns">
              {ttsAvailable() && <button class="icon-btn" aria-label="Écouter" onClick={() => speak(w.word, settings.ttsRate)}>🔊</button>}
              <button class="icon-btn" aria-label="Retirer" onClick={() => setWords(words.filter(x => x.key !== w.key))}>✕</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
