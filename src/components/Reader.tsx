import { useEffect, useMemo, useState, useCallback, useRef } from 'preact/hooks';
import type { Text } from '../lib/types';
import { loadText, plain } from '../lib/text';
import { useSettings, useReadTexts, usePositions, useValidated, get, set, type FuriganaMode, type Position } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { speak, stopSpeaking, ttsAvailable } from '../lib/tts';
import { JaText, type Selection } from './JaText';
import { EntrySheet } from './EntrySheet';
import { Paragraph, PlayIcon, StopIcon } from './Paragraph';
import { Quiz } from './Quiz';
import { addMinutes, recordChecks, undoCheck } from '../lib/activity';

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
  const [speaking, setSpeaking] = useState<number | null>(null); // paragraphe lu à voix haute
  const [auto, setAuto] = useState(false); // lecture en continu
  const autoRef = useRef(false);
  const rate = useRef(settings.ttsRate);
  rate.current = settings.ttsRate; // la vitesse peut changer pendant la lecture en continu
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
  // Lecture en continu : l'écran reste allumé, sinon le téléphone se met en veille et coupe la voix
  useEffect(() => {
    if (!auto || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    navigator.wakeLock.request('screen').then(l => { if (ended) void l.release(); else lock = l; }, () => {});
    return () => { ended = true; void lock?.release(); };
  }, [auto]);
  const known = useMemo(() => knownKanji(wk), [wk]);
  const close = useCallback(() => setSel(null), []);

  if (error) return <div class="page"><p class="error">{error}</p><a href="#">← Bibliothèque</a></div>;
  if (!text) return <div class="page"><p class="muted">Chargement…</p></div>;

  const mode = settings.furigana === 'unknown' && !wk.syncedAt ? 'all' : settings.furigana;
  const isRead = readTexts.includes(text.id);
  const offsets: number[] = [];
  const paraCount = text.sections.reduce((n, sec) => { offsets.push(n); return n + sec.paragraphs.length; }, 0);

  const allParas = text.sections.flatMap(sec => sec.paragraphs);
  const stop = () => { autoRef.current = false; setAuto(false); setSpeaking(null); stopSpeaking(); };
  /** Lit le paragraphe i ; en lecture continue, défile jusqu'à lui puis enchaîne sur le suivant */
  const play = (i: number) => {
    if (i >= allParas.length) { stop(); return; }
    stopSpeaking();
    setSpeaking(i);
    if (autoRef.current) scrollToPara(i);
    speak(plain(allParas[i].ja), rate.current, ok => {
      if (ok && autoRef.current) play(i + 1); else stop();
    });
  };
  const toggleAuto = () => {
    if (auto) { stop(); return; }
    autoRef.current = true;
    setAuto(true);
    play(currentPara());
  };

  const done = validated[text.id] ?? [];
  const doneSet = new Set(done);
  const toggleDone = (i: number) => {
    const adding = !doneSet.has(i);
    const next = adding ? [...done, i].sort((a, b) => a - b) : done.filter(x => x !== i);
    setValidated({ ...validated, [text.id]: next });
    if (adding) recordChecks(text.id, [i]); else undoCheck(text.id, i);
  };

  return (
    <div class={`page reader ${mode === 'hover' || mode === 'vocab-hover' ? 'fg-hover' : ''}`} style={{ '--ja-size': `${settings.fontSize}rem` }}>
      <div class={`reader-bar ${bar.hidden && !auto ? 'hide' : ''} ${bar.titled ? 'titled' : ''}`}>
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
        {ttsAvailable() && (
          <button class={`bar-btn bar-play ${auto ? 'on' : ''}`} aria-pressed={auto} onClick={toggleAuto}
            aria-label={auto ? 'Arrêter la lecture' : 'Écouter la suite du texte'} title={auto ? 'Arrêter la lecture' : 'Écouter à partir d\'ici, en continu'}>
            {auto ? <StopIcon /> : <PlayIcon />}
          </button>
        )}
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
              speaking={speaking === offsets[si] + pi}
              done={doneSet.has(offsets[si] + pi)}
              onDone={() => toggleDone(offsets[si] + pi)}
              onSpeak={ttsAvailable() ? () => (speaking === offsets[si] + pi ? stop() : play(offsets[si] + pi)) : undefined}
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
          const missing = allParas.map((_, i) => i).filter(i => !doneSet.has(i));
          if (missing.length) {
            setValidated({ ...validated, [text.id]: allParas.map((_, i) => i) });
            recordChecks(text.id, missing);
          }
          // texte terminé : la prochaine ouverture repart du début
          const { [text.id]: _, ...rest } = positions;
          setPositions(rest);
        }}>
          {isRead ? '✓ Lu' : 'Marquer comme lu'}
        </button>
        {text.source && <p class="muted small">Source : <a href={text.source.url} target="_blank" rel="noopener">{text.source.label}</a></p>}
      </footer>

      <EntrySheet text={text} sel={sel} onClose={close} />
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
