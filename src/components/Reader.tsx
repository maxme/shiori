import { useEffect, useMemo, useState, useCallback } from 'preact/hooks';
import type { Text, Paragraph as P } from '../lib/types';
import { loadText, plain } from '../lib/text';
import { useSettings, useSavedWords, useReadTexts, type FuriganaMode, type SavedWord } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { speak, stopSpeaking, ttsAvailable } from '../lib/tts';
import { JaText, type Selection } from './JaText';
import { Sheet } from './Sheet';

const MODES: { id: FuriganaMode; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'vocab', label: 'Vocab' },
  { id: 'unknown', label: 'WaniKani' },
  { id: 'hover', label: 'Survol' },
  { id: 'none', label: 'Aucun' },
];

export function Reader({ id }: { id: string }) {
  const [text, setText] = useState<Text | null>(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useSettings();
  const [wk] = useWanikani();
  const [words, setWords] = useSavedWords();
  const [readTexts, setReadTexts] = useReadTexts();
  const [sel, setSel] = useState<Selection | null>(null);
  const [revealAll, setRevealAll] = useState(settings.translations === 'shown');
  const [speaking, setSpeaking] = useState<string | null>(null);

  useEffect(() => { loadText(id).then(setText, e => setError(String(e.message ?? e))); return stopSpeaking; }, [id]);
  const known = useMemo(() => knownKanji(wk), [wk]);
  const close = useCallback(() => setSel(null), []);

  if (error) return <div class="page"><p class="error">{error}</p><a href="#">← Bibliothèque</a></div>;
  if (!text) return <div class="page"><p class="muted">Chargement…</p></div>;

  const mode = settings.furigana === 'unknown' && !wk.syncedAt ? 'all' : settings.furigana;
  const say = (key: string, s: string) => {
    if (speaking === key) { stopSpeaking(); setSpeaking(null); return; }
    setSpeaking(key);
    speak(s, settings.ttsRate, () => setSpeaking(k => (k === key ? null : k)));
  };
  const isRead = readTexts.includes(text.id);

  const vocab = sel?.kind === 'vocab' ? text.vocab[sel.id] : null;
  const grammar = sel?.kind === 'grammar' ? text.grammar[sel.id] : null;
  const wordKey = sel?.kind === 'vocab' ? `${text.id}:${sel.id}` : '';
  const saved = words.some(w => w.key === wordKey);
  const toggleSave = () => {
    if (!vocab || sel?.kind !== 'vocab') return;
    if (saved) setWords(words.filter(w => w.key !== wordKey));
    else setWords([...words, {
      key: wordKey, word: vocab.word, reading: vocab.reading, fr: vocab.fr,
      textId: text.id, textTitle: text.title.fr, sentence: sel.sentence, addedAt: Date.now(),
    } satisfies SavedWord]);
  };

  return (
    <div class={`page reader ${mode === 'hover' ? 'fg-hover' : ''}`} style={{ '--ja-size': `${settings.fontSize}rem` }}>
      <header class="reader-head">
        <a href="#" class="back" aria-label="Retour">←</a>
        <div>
          <h1 lang="ja">{text.title.ja}</h1>
          <p class="subtitle"><span class="badge">{text.level}</span>
            <Reveal fr={text.title.fr} force={revealAll} inline /></p>
        </div>
      </header>

      <div class="toolbar">
        <div class="chips" role="radiogroup" aria-label="Furigana">
          <span class="chips-label">ふりがな</span>
          {MODES.map(m => (
            <button
              key={m.id}
              class={`chip ${settings.furigana === m.id ? 'on' : ''}`}
              onClick={() => {
                if (m.id === 'unknown' && !wk.syncedAt) { location.hash = '#reglages'; return; }
                setSettings({ ...settings, furigana: m.id });
              }}
              title={m.id === 'unknown' && !wk.syncedAt ? 'Synchronise WaniKani dans les réglages' : undefined}
            >{m.label}</button>
          ))}
        </div>
        <button class="chip" onClick={() => setRevealAll(!revealAll)}>
          {revealAll ? 'Masquer les traductions' : 'Tout traduire'}
        </button>
      </div>
      {settings.furigana === 'unknown' && !wk.syncedAt && (
        <p class="hint">Mode WaniKani : synchronise ton compte dans <a href="#reglages">Réglages</a>.</p>
      )}

      {text.sections.map((sec, si) => (
        <section key={si}>
          <h2>
            <span lang="ja" class="ja"><JaText segs={sec.heading.ja} mode={mode} known={known} onSelect={setSel} active={sel} /></span>
            <Reveal key={`${id}-h${si}`} fr={sec.heading.fr} force={revealAll} />
          </h2>
          {sec.paragraphs.map((p, pi) => (
            <Paragraph
              key={`${id}-${si}-${pi}`}
              p={p} mode={mode} known={known} sel={sel} onSelect={setSel}
              forceReveal={revealAll}
              speaking={speaking === `${si}-${pi}`}
              onSpeak={ttsAvailable() ? () => say(`${si}-${pi}`, plain(p.ja)) : undefined}
            />
          ))}
        </section>
      ))}

      <footer class="reader-foot">
        <button class={`btn ${isRead ? '' : 'primary'}`} onClick={() =>
          setReadTexts(isRead ? readTexts.filter(r => r !== text.id) : [...readTexts, text.id])}>
          {isRead ? '✓ Lu' : 'Marquer comme lu'}
        </button>
        {text.source && <p class="muted small">Source : <a href={text.source.url} target="_blank" rel="noopener">{text.source.label}</a></p>}
      </footer>

      <Sheet open={!!sel} onClose={close}>
        {vocab && (
          <div class="card">
            <div class="card-top">
              <div>
                <div class="word" lang="ja">{vocab.word}</div>
                <div class="reading" lang="ja">{vocab.reading}</div>
              </div>
              <span class="badge">{vocab.jlpt ?? 'hors N5/N4'}</span>
            </div>
            <p class="meaning">{vocab.fr}</p>
            {vocab.note && <p class="muted">{vocab.note}</p>}
            <div class="actions">
              {ttsAvailable() && <button class="btn" onClick={() => speak(vocab.word, settings.ttsRate)}>🔊 Écouter</button>}
              <button class={`btn ${saved ? '' : 'primary'}`} onClick={toggleSave}>{saved ? '★ Dans mes mots' : '☆ Ajouter à mes mots'}</button>
            </div>
          </div>
        )}
        {grammar && (
          <div class="card">
            <div class="card-top">
              <div class="word" lang="ja">{grammar.pattern}</div>
              {grammar.level && <span class="badge grammar-badge">{grammar.level}</span>}
            </div>
            <p class="meaning">{grammar.fr}</p>
            {grammar.examples?.map((ex, i) => (
              <div class="example" key={i}>
                <p lang="ja" class="ja">{ex.ja}
                  {ttsAvailable() && <button class="icon-btn" aria-label="Écouter" onClick={() => speak(ex.ja, settings.ttsRate)}>🔊</button>}
                </p>
                <p class="muted">{ex.fr}</p>
              </div>
            ))}
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Paragraph({ p, mode, known, sel, onSelect, forceReveal, speaking, onSpeak }: {
  p: P; mode: FuriganaMode; known: Set<string>; sel: Selection | null; onSelect: (s: Selection) => void;
  forceReveal: boolean; speaking: boolean; onSpeak?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = open || forceReveal;
  const label = shown ? 'Masquer la traduction' : 'Afficher la traduction';
  return (
    <div class={`para ${speaking ? 'speaking' : ''}`}>
      <p lang="ja" class="ja">
        <JaText segs={p.ja} mode={mode} known={known} sentence={plain(p.ja)} onSelect={onSelect} active={sel} />
      </p>
      <div class="para-actions">
        {onSpeak && <button class="chip" onClick={onSpeak}>{speaking ? '■ Stop' : '🔊 Écouter'}</button>}
        {!forceReveal && (
          <button class={`tr-btn ${shown ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-label={label} aria-expanded={shown} title={label}>FR</button>
        )}
      </div>
      {shown && <p class="fr">{p.fr}</p>}
    </div>
  );
}

/** Traduction d'un titre : masquée, révélée par un petit bouton discret « FR » */
function Reveal({ fr, force, inline }: { fr: string; force: boolean; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const shown = open || force;
  const label = shown ? 'Masquer la traduction' : 'Afficher la traduction';
  return (
    <span class={`reveal ${inline ? 'inline' : ''}`}>
      {!force && (
        <button class={`tr-btn ${shown ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-label={label} aria-expanded={shown} title={label}>FR</button>
      )}
      {shown && <span class="h-fr">{fr}</span>}
    </span>
  );
}
