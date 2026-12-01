import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LibraryEntry, Text } from '../lib/types';
import { loadLibrary, loadText } from '../lib/text';
import { useReadTexts, usePositions, useValidated, useQuizResults } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { getImported } from '../lib/import';
import { useActivity, computeDictionaries, dayKey, type DictEntry } from '../lib/activity';

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
const DICT_LIMIT = 300;

const fmtMin = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r} min`;
  return `${Math.floor(r / 60)} h ${String(r % 60).padStart(2, '0')}`;
};
const dayLabel = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
const monthLabel = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const shiftDay = (k: string, n: number) => {
  const d = new Date(`${k}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

export function Stats() {
  const [lib, setLib] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [texts, setTexts] = useState<Text[]>([]);
  const [activity] = useActivity();
  const [validated] = useValidated();
  const [readTexts] = useReadTexts();
  const [positions] = usePositions();
  const [quiz] = useQuizResults();
  const [wk] = useWanikani();
  const [dictTab, setDictTab] = useState<'kanji' | 'vocab' | 'grammar'>('vocab');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => { loadLibrary().then(setLib, e => setError(String(e.message ?? e))); }, []);

  // Textes ayant au moins un paragraphe coché : seuls ceux-là servent aux dictionnaires
  const validatedIds = useMemo(
    () => Object.keys(validated).filter(id => (validated[id]?.length ?? 0) > 0).sort(),
    [validated],
  );
  const validatedKey = validatedIds.join('|');
  useEffect(() => {
    let alive = true;
    Promise.all(validatedIds.map(id => loadText(id).catch(() => null))).then(list => {
      if (alive) setTexts(list.filter((t): t is Text => !!t));
    });
    return () => { alive = false; };
  }, [validatedKey]);

  const titles = useMemo(() => {
    const m = new Map<string, string>();
    lib?.forEach(t => m.set(t.id, t.title.ja));
    return m;
  }, [lib]);

  const dicts = useMemo(() => computeDictionaries(texts, validated), [texts, validated]);

  // ----- Temps et régularité -----
  const days = activity.days;
  const todayKey = dayKey();
  const minOf = (k: string) => days[k]?.min ?? 0;
  const lastDays = Array.from({ length: 14 }, (_, i) => shiftDay(todayKey, i - 13));
  const week = lastDays.slice(-7);
  const weekMin = week.reduce((s, k) => s + minOf(k), 0);
  const weekChecks = week.reduce((s, k) => s + (days[k]?.checks ?? 0), 0);
  let streak = 0;
  {
    let k = minOf(todayKey) > 0 ? todayKey : shiftDay(todayKey, -1);
    while (minOf(k) > 0) { streak++; k = shiftDay(k, -1); }
  }
  const maxDay = Math.max(30, ...lastDays.map(minOf));

  const timeByText = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of Object.values(days)) for (const [id, v] of Object.entries(d.texts)) m.set(id, (m.get(id) ?? 0) + v);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [days]);

  // ----- Avancement par niveau -----
  const levels = useMemo(() => {
    const present = new Set(lib?.map(t => t.level) ?? []);
    return LEVELS.filter(l => present.has(l)).concat([...present].filter(l => !LEVELS.includes(l)));
  }, [lib]);
  const perLevel = levels.map(level => {
    const items = (lib ?? []).filter(t => t.level === level);
    let read = 0, inProgress = 0, paras = 0, parasTotal = 0;
    for (const t of items) {
      if (readTexts.includes(t.id)) read++;
      else if (positions[t.id]) inProgress++;
      parasTotal += t.paragraphCount;
      paras += Math.min(validated[t.id]?.length ?? 0, t.paragraphCount);
    }
    return { level, total: items.length, read, inProgress, notStarted: items.length - read - inProgress, paras, parasTotal };
  });

  const importedByMonth = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of getImported()) {
      const k = dayKey(new Date(t.importedAt ?? 0)).slice(0, 7);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [activity, lib]);

  // ----- Quiz -----
  const quizList = [...activity.quiz].reverse();
  const quizLast = Object.values(quiz);
  const quizPct = quizLast.length
    ? Math.round((quizLast.reduce((s, q) => s + q.score / Math.max(q.total, 1), 0) / quizLast.length) * 100)
    : null;

  // ----- WaniKani -----
  const known = useMemo(() => knownKanji(wk), [wk]);
  const kanjiKnownPct = dicts.kanji.length
    ? Math.round((dicts.kanji.filter(k => known.has(k.label)).length / dicts.kanji.length) * 100)
    : null;
  const wkSnaps = [...activity.wk].reverse().slice(0, 12);

  if (error) return <div class="page"><p class="error">{error}</p></div>;
  if (!lib) return <div class="page"><p class="muted">Chargement…</p></div>;

  const dictList: DictEntry[] = dicts[dictTab];
  const shown = showAll ? dictList : dictList.slice(0, DICT_LIMIT);

  return (
    <div class="page stats">
      <header class="app-head">
        <h1>Statistiques</h1>
        <p class="muted small">Calculées à partir de tes paragraphes cochés « lu » et de ton temps de lecture estimé.</p>
      </header>

      <div class="stat-cards">
        <div class="stat-card"><b>{fmtMin(minOf(todayKey))}</b><span>aujourd'hui</span></div>
        <div class="stat-card"><b>{fmtMin(weekMin)}</b><span>7 derniers jours</span></div>
        <div class="stat-card"><b>{streak}</b><span>jour{streak > 1 ? 's' : ''} de suite</span></div>
        <div class="stat-card"><b>{weekChecks}</b><span>paragraphes lus (7 j)</span></div>
      </div>

      <section>
        <h2>Temps de lecture <span class="muted small">14 derniers jours, en minutes estimées</span></h2>
        <div class="bars" role="img" aria-label="Minutes par jour">
          {lastDays.map(k => (
            <div class="bar-col" key={k} title={`${dayLabel(k)} : ${fmtMin(minOf(k))}`}>
              <div class="bar-fill" style={{ height: `${Math.round((minOf(k) / maxDay) * 100)}%` }} />
              <span class="bar-x">{new Date(`${k}T12:00:00`).getDate()}</span>
            </div>
          ))}
        </div>
        {timeByText.length > 0 && (
          <ul class="stat-list">
            {timeByText.slice(0, 10).map(([id, m]) => (
              <li key={id}><a href={`#t-${id}`} lang="ja">{titles.get(id) ?? id}</a><span>{fmtMin(m)}</span></li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Avancement par niveau</h2>
        <table class="stat-table">
          <thead><tr><th>Niveau</th><th>Lus</th><th>En cours</th><th>Pas commencés</th><th>Paragraphes</th></tr></thead>
          <tbody>
            {perLevel.map(r => (
              <tr key={r.level}>
                <td>{r.level}</td>
                <td>{r.read}/{r.total}</td>
                <td>{r.inProgress}</td>
                <td>{r.notStarted}</td>
                <td>{r.paras}/{r.parasTotal}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {importedByMonth.length > 0 && (
          <p class="muted small">Textes importés : {importedByMonth.map(([k, n]) => `${monthLabel(`${k}-01`)} ${n}`).join(' · ')}</p>
        )}
      </section>

      <section>
        <h2>Dictionnaires <span class="muted small">nombre de fois lu, dans les paragraphes cochés</span></h2>
        <div class="seg" role="tablist">
          {([['vocab', 'Mots'], ['grammar', 'Grammaire'], ['kanji', 'Kanji']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={dictTab === id} class={dictTab === id ? 'on' : ''}
              onClick={() => { setDictTab(id); setShowAll(false); }}>
              {label} <span class="muted small">{dicts[id].length}</span>
            </button>
          ))}
        </div>
        {dictList.length === 0 ? (
          <p class="muted">Rien encore : coche un paragraphe « lu » dans un texte.</p>
        ) : (
          <ul class="stat-list dict">
            {shown.map(e => (
              <li key={e.key}>
                <span class="dict-main">
                  <b lang="ja">{e.label}</b>
                  {e.sub && <span class="muted small"> {e.sub}</span>}
                </span>
                <span class="dict-count" title={`${e.texts} texte(s)`}>× {e.count}</span>
              </li>
            ))}
          </ul>
        )}
        {dictList.length > DICT_LIMIT && !showAll && (
          <button class="link-btn" onClick={() => setShowAll(true)}>Afficher tout ({dictList.length})</button>
        )}
        {dictTab === 'kanji' && kanjiKnownPct !== null && (
          <p class="muted small">{kanjiKnownPct} % des kanji rencontrés sont connus selon WaniKani.</p>
        )}
      </section>

      <section>
        <h2>Quiz</h2>
        {quizPct !== null && <p class="muted small">Moyenne des derniers scores par texte : {quizPct} %</p>}
        {quizList.length === 0 ? (
          <p class="muted">Aucune tentative pour l'instant.</p>
        ) : (
          <ul class="stat-list">
            {quizList.slice(0, 15).map(q => (
              <li key={`${q.textId}-${q.at}`}>
                <a href={`#t-${q.textId}`} lang="ja">{titles.get(q.textId) ?? q.textId}</a>
                <span>{q.score}/{q.total} · {new Date(q.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>WaniKani <span class="muted small">instantané à chaque synchro</span></h2>
        {wkSnaps.length === 0 ? (
          <p class="muted">Synchronise WaniKani dans les réglages pour suivre ta progression.</p>
        ) : (
          <table class="stat-table">
            <thead><tr><th>Date</th><th>Niveau</th><th>Kanji Guru +</th></tr></thead>
            <tbody>
              {wkSnaps.map(s => (
                <tr key={s.at}>
                  <td>{new Date(s.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</td>
                  <td>{s.level}</td>
                  <td>{s.guru}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
