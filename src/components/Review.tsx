import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSettings } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { addMinutes, recordChecks, undoCheck } from '../lib/activity';
import { plain } from '../lib/text';
import { speak, stopSpeaking, ttsAvailable } from '../lib/tts';
import type { ReviewItem } from '../lib/review';
import { useDueReviews } from '../lib/use-review';
import type { Selection } from './JaText';
import { EntrySheet } from './EntrySheet';
import { Paragraph } from './Paragraph';

export const SESSION = 5;
const keyOf = (r: ReviewItem) => `${r.textId}/${r.p}`;

/** Quelques paragraphes déjà lus, à relire d'une traite */
export function Review() {
  const { texts, due } = useDueReviews();
  const [settings] = useSettings();
  const [wk] = useWanikani();
  const known = useMemo(() => knownKanji(wk), [wk]);
  // La série est figée : un paragraphe relu reste à l'écran, coché
  const [series, setSeries] = useState<ReviewItem[] | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<{ textId: string; sel: Selection } | null>(null);
  const [speaking, setSpeaking] = useState<string | null>(null);
  const last = useRef(Date.now()); // temps passé depuis le dernier paragraphe relu
  const close = useCallback(() => setSel(null), []);
  useEffect(() => { if (due && (!series || (!series.length && due.length))) setSeries(due.slice(0, SESSION)); }, [due, series]);
  useEffect(() => stopSpeaking, []);

  if (!texts || !due || !series) return <div class="page"><p class="muted">Chargement…</p></div>;
  const byId = new Map(texts.map(t => [t.id, t]));
  const mode = settings.furigana === 'unknown' && !wk.syncedAt ? 'all' : settings.furigana;

  const toggle = (r: ReviewItem) => {
    const k = keyOf(r);
    const next = new Set(done);
    if (next.delete(k)) undoCheck(r.textId, r.p);
    else {
      next.add(k);
      recordChecks(r.textId, [r.p]);
      const now = Date.now();
      addMinutes(r.textId, Math.min((now - last.current) / 60_000, 3)); // au-delà, c'était une pause
      last.current = now;
    }
    setDone(next);
  };
  const say = (k: string, s: string) => {
    if (speaking === k) { stopSpeaking(); setSpeaking(null); return; }
    setSpeaking(k);
    speak(s, settings.ttsRate, () => setSpeaking(x => (x === k ? null : x)));
  };
  const finished = series.length > 0 && series.every(r => done.has(keyOf(r)));

  return (
    <div class={`page reader review ${mode === 'hover' || mode === 'vocab-hover' ? 'fg-hover' : ''}`} style={{ '--ja-size': `${settings.fontSize}rem` }}>
      <header class="stats-head">
        <a class="back-link" href="#">← Bibliothèque</a>
        <h1>À relire</h1>
        <p class="muted small">Des paragraphes déjà lus, choisis pour leurs mots et leur grammaire que tu as peu vus. Coche ✓ après la relecture : le paragraphe reviendra plus tard.</p>
      </header>
      {series.length === 0 && (
        <p class="muted">Rien à relire pour l'instant. Valide des paragraphes (✓) pendant ta lecture : ils reviendront ici après quelques jours.</p>
      )}
      {series.map((r, i) => {
        const text = byId.get(r.textId);
        const p = text?.sections.flatMap(s => s.paragraphs)[r.p];
        if (!text || !p) return null;
        const k = keyOf(r);
        return (
          <section key={k}>
            <p class="review-from small muted">
              <a href={`#t-${r.textId}/p${r.p}`} lang="ja">{text.title.ja}</a>
              <span>peu vu : <span lang="ja">{r.rare.join('、')}</span></span>
            </p>
            <Paragraph index={i} p={p} mode={mode} known={known}
              sel={sel?.textId === r.textId ? sel.sel : null} onSelect={s => setSel({ textId: r.textId, sel: s })}
              forceReveal={settings.translations === 'shown'}
              speaking={speaking === k} onSpeak={ttsAvailable() ? () => say(k, plain(p.ja)) : undefined}
              done={done.has(k)} onDone={() => toggle(r)} doneLabels={['Marquer comme relu', 'Annuler la relecture']} />
          </section>
        );
      })}
      {finished && (
        <div class="review-end">
          <p><b>Relecture terminée.</b></p>
          {due.length > 0
            ? <button class="btn" onClick={() => { setSeries(due.slice(0, SESSION)); setDone(new Set()); window.scrollTo(0, 0); }}>Encore {Math.min(due.length, SESSION)}</button>
            : <a class="btn" href="#">Retour à la bibliothèque</a>}
        </div>
      )}
      <EntrySheet text={sel ? byId.get(sel.textId) ?? null : null} sel={sel?.sel ?? null} onClose={close} />
    </div>
  );
}
