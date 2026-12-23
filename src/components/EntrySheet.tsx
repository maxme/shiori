import { useEffect, useState } from 'preact/hooks';
import type { Piece, Text } from '../lib/types';
import { useSettings } from '../lib/store';
import { speak, ttsAvailable } from '../lib/tts';
import { stripReadings } from '../lib/text';
import { JaText, type Selection } from './JaText';
import { Sheet } from './Sheet';

const hasRuby = (parts: Piece[]) => parts.some(p => typeof p !== 'string');

/** Fiche du passage touché : le mot, le point de grammaire, ou les deux à la suite */
export function EntrySheet({ text, sel, onClose }: { text: Text | null; sel: Selection | null; onClose: () => void }) {
  const [settings] = useSettings();
  // garde le contenu pendant l'animation de fermeture
  const [shown, setShown] = useState<{ text: Text; sel: Selection } | null>(null);
  useEffect(() => { if (text && sel) setShown({ text, sel }); }, [text, sel]);
  const cur = text && sel ? { text, sel } : shown;
  const vocab = cur?.sel.v ? cur.text.vocab[cur.sel.v] : null;
  const grammar = cur?.sel.g ? cur.text.grammar[cur.sel.g] : null;
  const say = (s: string) => speak(s, settings.ttsRate);
  return (
    <Sheet open={!!sel} onClose={onClose}>
      {vocab && (
        <div class="card">
          <div class="card-top">
            <div>
              <div class="word" lang="ja">{vocab.word}</div>
              <div class="reading" lang="ja">{vocab.reading}</div>
            </div>
            <span class="badge">{vocab.jlpt ?? 'hors JLPT'}</span>
          </div>
          <p class="meaning">{vocab.fr}</p>
          {vocab.note && <p class="muted">{vocab.note}</p>}
          <div class="actions">
            {ttsAvailable() && <button class="btn" onClick={() => say(vocab.word)}>🔊 Écouter</button>}
          </div>
        </div>
      )}
      {grammar && cur && (
        <div class={`card ${vocab ? 'card-next' : ''}`}>
          <div class="card-top">
            <div class="word" lang="ja">{grammar.pattern}</div>
            {grammar.level && <span class="badge grammar-badge">{grammar.level}</span>}
          </div>
          {hasRuby(cur.sel.parts) && (
            <p class="passage"><span class="muted small">Dans le texte</span>
              <span lang="ja" class="ja"><JaText segs={cur.sel.parts} mode="all" known={new Set()} /></span></p>
          )}
          <p class="meaning">{grammar.fr}</p>
          {grammar.examples?.map((ex, i) => {
            const ja = stripReadings(ex.ja);
            return (
              <div class="example" key={i}>
                <p lang="ja" class="ja">{ja}
                  {ttsAvailable() && <button class="icon-btn" aria-label="Écouter" onClick={() => say(ja)}>🔊</button>}
                </p>
                <p class="muted">{ex.fr}</p>
              </div>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
