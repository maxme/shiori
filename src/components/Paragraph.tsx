import { useState } from 'preact/hooks';
import type { Paragraph as P } from '../lib/types';
import type { FuriganaMode } from '../lib/store';
import { JaText, type Selection } from './JaText';

/** Un paragraphe avec ses actions : écouter, traduire, valider */
export function Paragraph({ index, p, mode, known, sel, onSelect, forceReveal, speaking, onSpeak, done, onDone,
  doneLabels = ['Valider ce paragraphe', 'Annuler la validation'] }: {
  index: number; p: P; mode: FuriganaMode; known: Set<string>; sel: Selection | null; onSelect: (s: Selection) => void;
  forceReveal: boolean; speaking: boolean; onSpeak?: () => void; done: boolean; onDone: () => void;
  /** Libellés du bouton ✓ : [à faire, fait] */
  doneLabels?: [string, string];
}) {
  const [open, setOpen] = useState(false);
  const shown = open || forceReveal;
  const label = shown ? 'Masquer la traduction' : 'Afficher la traduction';
  return (
    <div class={`para ${speaking ? 'speaking' : ''} ${done ? 'done' : ''}`} data-p={index}>
      <p lang="ja" class="ja">
        <JaText segs={p.ja} mode={mode} known={known} onSelect={onSelect} active={sel} loc={`p${index}`} />
      </p>
      {p.images?.map((im, k) => (
        <figure class="illus" key={k}>
          <img src={im.src} alt={im.alt} loading="lazy" referrerPolicy="no-referrer"
            onError={e => { (e.currentTarget as HTMLElement).style.display = 'none'; }} />
          {im.fr && shown && <figcaption class="small muted">{im.fr}</figcaption>}
        </figure>
      ))}
      <div class="para-actions">
        {onSpeak && (
          <button class={`tr-btn ${speaking ? 'on' : ''}`} onClick={onSpeak}
            aria-label={speaking ? 'Arrêter la lecture' : 'Écouter le paragraphe'} title={speaking ? 'Arrêter' : 'Écouter'}>
            {speaking ? <StopIcon /> : <SpeakerIcon />}
          </button>
        )}
        {!forceReveal && (
          <button class={`tr-btn ${shown ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-label={label} aria-expanded={shown} title={label}>FR</button>
        )}
        <button class={`tr-btn ok-btn ${done ? 'on' : ''}`} onClick={onDone} aria-pressed={done}
          aria-label={doneLabels[done ? 1 : 0]} title={doneLabels[done ? 1 : 0]}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>
      </div>
      {shown && <p class="fr">{p.fr}</p>}
    </div>
  );
}

const SpeakerIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke-width="1.5" />
    <path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);
export const PlayIcon = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor" /></svg>
);
export const StopIcon = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>
);
