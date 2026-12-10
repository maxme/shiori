import { useEffect, useMemo, useState, useCallback, useRef } from 'preact/hooks';
import type { Text, Paragraph as P } from '../lib/types';
import { loadText, plain } from '../lib/text';
import { useSettings, useReadTexts, usePositions, useValidated, get, set, type FuriganaMode, type Position } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { speak, stopSpeaking, ttsAvailable } from '../lib/tts';
import { JaText, type Selection } from './JaText';
import { Sheet } from './Sheet';
import { Quiz } from './Quiz';
import { KanjiCard } from './Kanji';
import { addMinutes, recordCheck } from '../lib/activity';

const MODES: { id: FuriganaMode; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'vocab', label: 'Vocab' },
  { id: 'unknown', label: 'WaniKani' },
  { id: 'hover', label: 'Survol' },
  { id: 'vocab-hover', label: 'Vocab + survol' },
  { id: 'none', label: 'Aucun' },
];

export function Reader({ id, para }: { id: string; para?: number }) {
  const [text, setText] = useState<Text | null>(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useSettings();
  const [wk] = useWanikani();
  const [readTexts, setReadTexts] = useReadTexts();
  const [sel, setSel] = useState<Selection | null>(null);
  const [revealAll, setRevealAll] = useState(settings.translations === 'shown');
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [positions, setPositions] = usePositions();
  const [validated, setValidated] = useValidated();
  const [resumed, setResumed] = useState<number | null>(null);
  const tracking = useRef(false);
  const bar = useScrollBar();

  useEffect(() => { loadText(id).then(setText, e => setError(String(e.message ?? e))); return stopSpeaking; }, [id]);

  // Reprise : revient au dernier paragraphe lu, puis mémorise la position pendant la lecture
  useEffect(() => {
    if (!text) return;
    tracking.current = false;
    setResumed(null);
    const total = text.sections.reduce((n, s) => n + s.paragraphs.length, 0);
    const saved = get<Record<string, Position>>('positions', {})[text.id];
    let hideTimer = 0;
    let frame = requestAnimationFrame(() => {
      if (para !== undefined && para >= 0 && para < total) {
        // Lien depuis les statistiques : on va au paragraphe demandé et on le met en évidence
        scrollToPara(para, 'instant');
        const el = document.querySelector<HTMLElement>(`.para[data-p="${para}"]`);
        el?.classList.add('flash');
        window.setTimeout(() => el?.classList.remove('flash'), 2600);
      } else if (saved && saved.p > 0 && saved.p < total) {
        scrollToPara(saved.p, 'instant');
        setResumed(saved.p);
        hideTimer = window.setTimeout(() => setResumed(null), 8000);
      }
      frame = requestAnimationFrame(() => { tracking.current = true; });
    });
    let timer = 0;
    const onScroll = () => {
      if (!tracking.current) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const p = currentPara();
        const all = get<Record<string, Position>>('positions', {});
        if (all[text.id]?.p === p) return;
        if (p <= 0) { const { [text.id]: _, ...rest } = all; set('positions', rest); }
        else set('positions', { ...all, [text.id]: { p, total, at: Date.now() } });
      }, 300);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(hideTimer); window.removeEventListener('scroll', onScroll); };
  }, [text]);
  // Temps de lecture estimé : on compte les minutes où l'onglet est visible et où l'on a bougé récemment
  useEffect(() => {
    if (!text) return;
    const ACTIVE_MS = 2 * 60_000;
    const TICK_MS = 15_000;
    let lastActivity = Date.now();
    let last = Date.now();
    let pending = 0; // ms non encore enregistrés
    const bump = () => { lastActivity = Date.now(); };
    const events = ['scroll', 'touchstart', 'pointerdown', 'keydown'] as const;
    events.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const flush = () => { if (pending > 0) { addMinutes(text.id, pending / 60_000); pending = 0; } };
    const tick = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(now - last, TICK_MS * 2); // ignore les longues pauses (veille)
      last = now;
      if (document.visibilityState === 'visible' && now - lastActivity < ACTIVE_MS) pending += dt;
      if (pending >= 60_000) flush();
    }, TICK_MS);
    const onVis = () => { if (document.visibilityState !== 'visible') flush(); else { last = Date.now(); bump(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(tick);
      flush();
      events.forEach(e => window.removeEventListener(e, bump));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [text]);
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
  const offsets: number[] = [];
  const paraCount = text.sections.reduce((n, sec) => { offsets.push(n); return n + sec.paragraphs.length; }, 0);

  const done = validated[text.id] ?? [];
  const doneSet = new Set(done);
  const toggleDone = (i: number) => {
    const adding = !doneSet.has(i);
    const next = adding ? [...done, i].sort((a, b) => a - b) : done.filter(x => x !== i);
    setValidated({ ...validated, [text.id]: next });
    if (adding) {
      // Points de grammaire présents dans ce paragraphe (pour les stats par jour)
      const grammar = (text.sections.flatMap(s => s.paragraphs)[i]?.ja ?? [])
        .flatMap(seg => (typeof seg === 'object' && 'g' in seg && seg.g) ? [text.grammar[seg.g]?.pattern ?? seg.g] : []);
      recordCheck(grammar);
    }
  };

  const vocab = sel?.kind === 'vocab' ? text.vocab[sel.id] : null;
  const grammar = sel?.kind === 'grammar' ? text.grammar[sel.id] : null;
  const kanji = sel?.kind === 'kanji' ? sel.id : null;
  return (
    <div class={`page reader ${mode === 'hover' || mode === 'vocab-hover' ? 'fg-hover' : ''}`} style={{ '--ja-size': `${settings.fontSize}rem` }}>
      <div class={`reader-bar ${bar.hidden ? 'hide' : ''} ${bar.titled ? 'titled' : ''}`}>
        <a href="#" class="back" aria-label="Retour à la bibliothèque" title="Bibliothèque">←</a>
        <span class="bar-title" lang="ja">{text.title.ja}</span>
        <label class="bar-select" title="Furigana">
          <span lang="ja">ふりがな</span>
          <select value={settings.furigana} aria-label="Furigana" onChange={e => {
            const v = (e.target as HTMLSelectElement).value as FuriganaMode;
            if (v === 'unknown' && !wk.syncedAt) { location.hash = '#reglages'; return; }
            setSettings({ ...settings, furigana: v });
          }}>
            {MODES.map(m => <option key={m.id} value={m.id}>{m.label}{m.id === 'unknown' && !wk.syncedAt ? ' (à configurer)' : ''}</option>)}
          </select>
        </label>
        <button class={`bar-btn ${revealAll ? 'on' : ''}`} aria-pressed={revealAll} onClick={() => setRevealAll(!revealAll)}
          title={revealAll ? 'Masquer les traductions' : 'Afficher toutes les traductions'}>FR</button>
        <span class="bar-group" role="group" aria-label="Taille du texte">
          <button class="bar-btn" aria-label="Texte plus petit" title="Texte plus petit" disabled={settings.fontSize <= 1}
            onClick={() => setSettings({ ...settings, fontSize: Math.max(1, +(settings.fontSize - 0.1).toFixed(2)) })}>A−</button>
          <button class="bar-btn" aria-label="Texte plus grand" title="Texte plus grand" disabled={settings.fontSize >= 2}
            onClick={() => setSettings({ ...settings, fontSize: Math.min(2, +(settings.fontSize + 0.1).toFixed(2)) })}>A+</button>
        </span>
      </div>

      <header class="reader-head">
        <h1 lang="ja">{text.title.ja}</h1>
        <p class="subtitle"><span class="badge">{text.level}</span>
          <Reveal fr={text.title.fr} force={revealAll} inline /></p>
      </header>

      {settings.furigana === 'unknown' && !wk.syncedAt && (
        <p class="hint">Mode WaniKani : synchronise ton compte dans <a href="#reglages">Réglages</a>.</p>
      )}

      {resumed !== null && (
        <p class="resume-note" role="status">
          <span>Repris au paragraphe {resumed + 1}/{paraCount}</span>
          <button class="chip" onClick={() => { window.scrollTo({ top: 0 }); setResumed(null); }}>Revenir au début</button>
          <button class="icon-btn" aria-label="Fermer" onClick={() => setResumed(null)}>✕</button>
        </p>
      )}

      {text.sections.map((sec, si) => (
        <section key={si}>
          <h2>
            <span lang="ja" class="ja"><JaText segs={sec.heading.ja} mode={mode} known={known} onSelect={setSel} active={sel} loc={`h${si}`} /></span>
            <Reveal key={`${id}-h${si}`} fr={sec.heading.fr} force={revealAll} />
          </h2>
          {sec.paragraphs.map((p, pi) => (
            <Paragraph
              key={`${id}-${si}-${pi}`}
              index={offsets[si] + pi}
              p={p} mode={mode} known={known} sel={sel} onSelect={setSel}
              forceReveal={revealAll}
              speaking={speaking === `${si}-${pi}`}
              done={doneSet.has(offsets[si] + pi)}
              onDone={() => toggleDone(offsets[si] + pi)}
              onSpeak={ttsAvailable() ? () => say(`${si}-${pi}`, plain(p.ja)) : undefined}
            />
          ))}
        </section>
      ))}

      {text.questions?.length ? <Quiz textId={text.id} questions={text.questions} mode={mode} known={known} /> : null}

      <footer class="reader-foot">
        <p class="muted small">✓ {done.length}/{paraCount} paragraphes validés</p>
        <button class={`btn ${isRead ? '' : 'primary'}`} onClick={() => {
          if (isRead) { setReadTexts(readTexts.filter(r => r !== text.id)); return; }
          setReadTexts([...readTexts, text.id]);
          // texte lu : tous les paragraphes sont aussi validés (ceux pas encore validés sont comptés dans les stats)
          const allParas = text.sections.flatMap(s => s.paragraphs);
          const missing = allParas.map((_, i) => i).filter(i => !doneSet.has(i));
          if (missing.length) {
            setValidated({ ...validated, [text.id]: allParas.map((_, i) => i) });
            missing.forEach(i => recordCheck((allParas[i]?.ja ?? []).flatMap(seg =>
              (typeof seg === 'object' && 'g' in seg && seg.g) ? [text.grammar[seg.g]?.pattern ?? seg.g] : [])));
          }
          // texte terminé : la prochaine ouverture repart du début
          const { [text.id]: _, ...rest } = positions;
          setPositions(rest);
        }}>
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
              <span class="badge">{vocab.jlpt ?? 'hors JLPT'}</span>
            </div>
            <p class="meaning">{vocab.fr}</p>
            {vocab.note && <p class="muted">{vocab.note}</p>}
            <div class="actions">
              {ttsAvailable() && <button class="btn" onClick={() => speak(vocab.word, settings.ttsRate)}>🔊 Écouter</button>}
            </div>
          </div>
        )}
        {kanji && <KanjiCard char={kanji} onOpen={c => setSel(s => s ? { ...s, id: c } : s)} />}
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

/** Hauteur cachée en haut de l'écran par la barre d'outils collante */
const topOffset = () => Math.max(0, document.querySelector('.reader-bar')?.getBoundingClientRect().bottom ?? 0) + 8;

function scrollToPara(p: number, behavior: ScrollBehavior = 'smooth') {
  const el = document.querySelector<HTMLElement>(`.para[data-p="${p}"]`);
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - topOffset(), behavior });
}

/** Premier paragraphe visible sous la barre d'outils (0 tant qu'on est en haut du texte) */
function currentPara(): number {
  if (window.scrollY < 40) return 0;
  const top = topOffset();
  let last = 0;
  for (const el of document.querySelectorAll<HTMLElement>('.para[data-p]')) {
    last = Number(el.dataset.p);
    if (el.getBoundingClientRect().bottom > top + 24) return last;
  }
  return last;
}

function Paragraph({ index, p, mode, known, sel, onSelect, forceReveal, speaking, onSpeak, done, onDone }: {
  index: number; p: P; mode: FuriganaMode; known: Set<string>; sel: Selection | null; onSelect: (s: Selection) => void;
  forceReveal: boolean; speaking: boolean; onSpeak?: () => void; done: boolean; onDone: () => void;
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
          aria-label={done ? 'Annuler la validation' : 'Valider ce paragraphe'} title={done ? 'Validé (toucher pour annuler)' : 'Valider ce paragraphe'}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>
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

/** Barre qui se cache quand on descend (lecture) et revient dès qu'on remonte */
function useScrollBar() {
  const [hidden, setHidden] = useState(false);
  const [titled, setTitled] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (y < 60 || nearBottom || y < last - 6) setHidden(false);
      else if (y > last + 6) setHidden(true);
      setTitled(y > 90);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return { hidden, titled };
}

const SpeakerIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke-width="1.5" />
    <path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);
const StopIcon = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>
);
