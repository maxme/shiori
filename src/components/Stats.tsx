import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LibraryEntry, Text } from '../lib/types';
import { loadLibrary, loadText } from '../lib/text';
import { useReadTexts, usePositions, useValidated, useQuizResults } from '../lib/store';
import { useWanikani, knownKanji } from '../lib/wanikani';
import { getImported } from '../lib/import';
import { JOYO_KANJI, JOYO_KANJI_TOTAL } from '../lib/joyo';
import { useActivity, computeDictionaries, dayChecks, dayKey, type DictEntry, type Spot } from '../lib/activity';
import { KanjiCard } from './Kanji';

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
const HOME_TOP = 10;
/** Kakehashi (dictionnaire) : recherche d'un kanji par son paramètre ?k= */
const kakehashiUrl = (kanji: string) => `https://menhiru.com/japanese/kakehashi/search?k=${encodeURIComponent(kanji)}`;

const fmtMin = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r} min`;
  return `${Math.floor(r / 60)} h ${String(r % 60).padStart(2, '0')}`;
};
const dayShort = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'narrow' });
const dayNum = (k: string) => new Date(`${k}T12:00:00`).getDate();
const monthLabel = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const shortDate = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const shiftDay = (k: string, n: number) => {
  const d = new Date(`${k}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

/** Barres par jour. `value` renvoie la valeur d'un jour, `fmt` son libellé */
function DayBars({ days, value, fmt, unit, avgFmt }: {
  days: string[]; value: (k: string) => number; fmt: (v: number) => string; unit: string; avgFmt: (v: number) => string;
}) {
  const max = Math.max(1, ...days.map(value));
  const total = days.reduce((s, k) => s + value(k), 0);
  const avg = days.length ? total / days.length : 0;
  return (
    <div class="chart">
      <div class="chart-head">
        <b>{fmt(total)}</b><span class="muted small">{unit}</span>
        <span class="muted small chart-avg">moyenne <b>{avgFmt(avg)}</b> / jour</span>
      </div>
      <div class="bars" role="img" aria-label={`${unit} par jour`}>
        {days.map(k => {
          const v = value(k);
          return (
            <div class={`bar-col ${k === dayKey() ? 'today' : ''}`} key={k} title={`${dayNum(k)} : ${fmt(v)}`}>
              <div class="bar-track">
                <div class={`bar-fill ${v ? '' : 'zero'}`} style={{ height: `${(v / max) * 100}%` }} />
              </div>
              <span class="bar-x">{dayShort(k)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Liste repliable : chaque ligne déplie les paragraphes où l'entrée apparaît */
function DictList({ entries, total, openKey, setOpenKey, tag, titles }: {
  entries: DictEntry[]; total: number; openKey: string | null;
  setOpenKey: (k: string | null) => void; tag: string; titles: Map<string, string>;
}) {
  if (total === 0) return <p class="muted">Rien encore : coche un paragraphe « lu » dans un texte.</p>;
  return (
    <ul class="rows dict">
      {entries.map(e => {
        const key = `${tag}:${e.key}`;
        const open = openKey === key;
        return (
          <li key={key} class={open ? 'open' : ''}>
            <button type="button" class="row-btn" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
              <span class="grow">
                <b lang="ja">{e.label}</b>
                {e.sub && <span class="muted small sub"> {e.sub}</span>}
              </span>
              <span class="pill strong" title={`${e.texts} texte(s)`}>×{e.count}</span>
            </button>
            {open && <Spots spots={e.spots} titles={titles} />}
          </li>
        );
      })}
    </ul>
  );
}

/** Où l'entrée apparaît : un lien par texte, qui ouvre le lecteur au paragraphe */
function Spots({ spots, titles }: { spots: Spot[]; titles: Map<string, string> }) {
  if (!spots.length) return null;
  // Les 5 dernières apparitions (dans l'ordre de lecture des textes, la plus récente en premier)
  const recent = spots.slice(-5).reverse();
  return (
    <ul class="spots">
      {recent.map(sp => (
        <li key={`${sp.textId}-${sp.p}`}>
          <a href={`#t-${sp.textId}/p${sp.p}`} lang="ja">{titles.get(sp.textId) ?? sp.textId}</a>
          <span class="muted small"> ¶{sp.p + 1}</span>
        </li>
      ))}
      {spots.length > 5 && <li class="muted small">+ {spots.length - 5} autre(s)</li>}
    </ul>
  );
}

/** Une case par kanji, teinte selon le nombre de lectures ; toucher une case affiche le détail */
function KanjiHeatmap({ entries, known, titles }: { entries: DictEntry[]; known: Set<string>; titles: Map<string, string> }) {
  // Caractère ouvert : la fiche peut aussi s'ouvrir sur un composant, même hors de la grille
  const [sel, setSel] = useState<string | null>(null);
  const max = Math.max(1, ...entries.map(e => e.count));
  const picked = entries.find(e => e.label === sel) ?? null;
  return (
    <div class="kanji-heat">
      <div class="heat-grid">
        {entries.map(e => {
          const level = Math.max(1, Math.ceil((e.count / max) * 5)); // 1 à 5
          return (
            <button key={e.key} type="button" lang="ja"
              class={`heat-cell l${level} ${known.has(e.label) ? 'known' : ''} ${sel === e.label ? 'sel' : ''}`}
              aria-label={`${e.label}, lu ${e.count} fois dans ${e.texts} texte(s)`}
              title={`${e.label} · ×${e.count} · ${e.texts} texte(s)`}
              onClick={() => setSel(sel === e.label ? null : e.label)}>
              {e.label}
            </button>
          );
        })}
      </div>
      <div class="heat-legend muted small">
        <span>moins</span>
        {[1, 2, 3, 4, 5].map(l => <i key={l} class={`heat-cell l${l} mini`} />)}
        <span>plus · ◆ connu WaniKani</span>
      </div>
      {picked ? (
        <p class="heat-detail" lang="ja">
          <b>{picked.label}</b> lu <b>×{picked.count}</b> dans {picked.texts} texte(s)
          {known.has(picked.label) ? ' · connu (WaniKani)' : ''}
          <a class="kakehashi-link" href={kakehashiUrl(picked.label)} target="_blank" rel="noopener">Ouvrir avec Kakehashi ↗</a>
        </p>
      ) : null}
      {sel ? <KanjiCard char={sel} onOpen={setSel} /> : null}
      {picked ? (
        <Spots spots={picked.spots} titles={titles} />
      ) : (
        <p class="muted small">Touche une case pour le détail.</p>
      )}
    </div>
  );
}

export type StatsView = 'home' | 'words' | 'grammar';

export function Stats({ view = 'home' }: { view?: StatsView }) {
  const [lib, setLib] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [texts, setTexts] = useState<Text[]>([]);
  const [activity] = useActivity();
  const [validated] = useValidated();
  const [readTexts] = useReadTexts();
  const [positions] = usePositions();
  const [quiz] = useQuizResults();
  const [wk] = useWanikani();
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => { loadLibrary().then(setLib, e => setError(String(e.message ?? e))); }, []);

  // Seuls les textes avec un paragraphe coché servent aux dictionnaires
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
  const checksOf = (k: string) => dayChecks(days[k]);
  const last14 = Array.from({ length: 14 }, (_, i) => shiftDay(todayKey, i - 13));
  const last7 = last14.slice(-7);
  const weekMin = last7.reduce((s, k) => s + minOf(k), 0);
  const weekChecks = last7.reduce((s, k) => s + checksOf(k), 0);
  let streak = 0;
  {
    let k = minOf(todayKey) > 0 ? todayKey : shiftDay(todayKey, -1);
    while (minOf(k) > 0) { streak++; k = shiftDay(k, -1); }
  }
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
    return { level, total: items.length, read, inProgress, paras, parasTotal };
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

  // ----- Kanji jōyō : « rencontré » = présent dans un paragraphe coché « lu » (même base que la grille) -----
  const isHan = (c: string) => /^[㐀-䶿一-鿿豈-﫿]$/.test(c);
  const joyoSeen = dicts.kanji.filter(k => JOYO_KANJI.has(k.label)).length;
  const horsJoyoSeen = dicts.kanji.filter(k => isHan(k.label) && !JOYO_KANJI.has(k.label)).length;

  if (error) return <div class="page"><p class="error">{error}</p></div>;
  if (!lib) return <div class="page"><p class="muted">Chargement…</p></div>;


  return (
    <div class="page stats">
      <header class="stats-head">
        {view !== 'home' && <a class="back-link" href="#stats">← Statistiques</a>}
        <h1>{view === 'home' ? 'Statistiques' : view === 'words' ? 'Tous les mots' : 'Toute la grammaire'}</h1>
        <p class="muted small">D'après tes paragraphes cochés « lu » et ton temps de lecture estimé.</p>
      </header>

      <div class="stat-cards">
        <div class="stat-card"><span class="stat-label">Aujourd'hui</span><b>{fmtMin(minOf(todayKey))}</b></div>
        <div class="stat-card"><span class="stat-label">7 derniers jours</span><b>{fmtMin(weekMin)}</b></div>
        <div class="stat-card"><span class="stat-label">Série</span><b>{streak} <small>j</small></b></div>
        <div class="stat-card"><span class="stat-label">Paragraphes (7&nbsp;j)</span><b>{weekChecks}</b></div>
      </div>

      <section class="panel">
        <h2>Temps de lecture</h2>
        <DayBars days={last14} value={minOf} fmt={fmtMin} avgFmt={fmtMin} unit="sur 14 jours" />
        {timeByText.length > 0 && (
          <ul class="rows">
            {timeByText.slice(0, 8).map(([id, m]) => (
              <li key={id}>
                <a href={`#t-${id}`} lang="ja" class="grow">{titles.get(id) ?? id}</a>
                <span class="pill">{fmtMin(m)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel">
        <h2>Paragraphes lus par jour</h2>
        <DayBars days={last14} value={checksOf} fmt={v => `${v}`} avgFmt={v => `${Math.round(v * 10) / 10}`} unit="paragraphes sur 14 jours" />
      </section>

      <section class="panel">
        <h2>Avancement par niveau</h2>
        <div class="levels">
          {perLevel.map(r => {
            const pct = r.total ? Math.round((r.read / r.total) * 100) : 0;
            return (
              <div class="level-card" key={r.level}>
                <div class="level-top"><span class="badge">{r.level}</span><b>{r.read}/{r.total} lus</b></div>
                <div class="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
                <div class="muted small">{r.inProgress} en cours · {r.paras}/{r.parasTotal} paragraphes</div>
              </div>
            );
          })}
        </div>
        {importedByMonth.length > 0 && (
          <p class="muted small">Textes importés : {importedByMonth.map(([k, n]) => `${monthLabel(`${k}-01`)} (${n})`).join(', ')}</p>
        )}
      </section>

      {view === 'home' && (
        <section class="panel">
          <h2>Kanji</h2>
          <p class="muted small">Une case par kanji, plus elle est foncée, plus tu l'as lu. Touche une case pour le détail.</p>
          <div class="stat-cards two">
            <div class="stat-card"><span class="stat-label">Jōyō rencontrés</span><b>{joyoSeen} <small>/ {JOYO_KANJI_TOTAL}</small></b></div>
            <div class="stat-card"><span class="stat-label">Hors jōyō</span><b>{horsJoyoSeen}</b></div>
          </div>
          <p class="muted small">« Rencontré » = le kanji figure dans un paragraphe coché « lu ».</p>
          {dicts.kanji.length === 0 ? (
            <p class="muted">Rien encore : coche un paragraphe « lu » dans un texte.</p>
          ) : (
            <KanjiHeatmap entries={dicts.kanji} known={known} titles={titles} />
          )}
          {kanjiKnownPct !== null && (
            <p class="muted small">{kanjiKnownPct} % de ces kanji sont connus selon WaniKani.</p>
          )}
        </section>
      )}

      {(view === 'home' || view === 'words') && (
        <section class="panel">
          <h2>{view === 'words' ? 'Tous les mots' : 'Mots'}</h2>
          <p class="muted small">Nombre de fois lu, dans les paragraphes cochés. Touche une ligne pour voir où il apparaît.</p>
          <DictList
            entries={view === 'words' ? dicts.vocab : dicts.vocab.slice(0, HOME_TOP)}
            total={dicts.vocab.length}
            openKey={openKey} setOpenKey={setOpenKey} tag="v" titles={titles}
          />
          {view === 'home' && dicts.vocab.length > HOME_TOP && (
            <a class="more" href="#stats/mots">Tous les mots ({dicts.vocab.length}) →</a>
          )}
        </section>
      )}

      {(view === 'home' || view === 'grammar') && (
        <section class="panel">
          <h2>{view === 'grammar' ? 'Toute la grammaire' : 'Grammaire'}</h2>
          <p class="muted small">Nombre de fois lu, dans les paragraphes cochés. Touche une ligne pour voir où elle apparaît.</p>
          <DictList
            entries={view === 'grammar' ? dicts.grammar : dicts.grammar.slice(0, HOME_TOP)}
            total={dicts.grammar.length}
            openKey={openKey} setOpenKey={setOpenKey} tag="g" titles={titles}
          />
          {view === 'home' && dicts.grammar.length > HOME_TOP && (
            <a class="more" href="#stats/grammaire">Toute la grammaire ({dicts.grammar.length}) →</a>
          )}
        </section>
      )}

      <section class="panel">
        <h2>Quiz</h2>
        {quizPct !== null && <p class="muted small">Moyenne des derniers scores par texte : {quizPct} %</p>}
        {quizList.length === 0 ? (
          <p class="muted">Aucune tentative pour l'instant.</p>
        ) : (
          <ul class="rows">
            {quizList.slice(0, 15).map(q => (
              <li key={`${q.textId}-${q.at}`}>
                <a href={`#t-${q.textId}`} lang="ja" class="grow">{titles.get(q.textId) ?? q.textId}</a>
                <span class="pill">{q.score}/{q.total}</span>
                <span class="muted small date">{shortDate(q.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel">
        <h2>WaniKani</h2>
        {wkSnaps.length === 0 ? (
          <p class="muted">Synchronise WaniKani dans les réglages pour suivre ta progression.</p>
        ) : (
          <ul class="rows">
            {wkSnaps.map(s => (
              <li key={s.at}>
                <span class="grow">Niveau {s.level}</span>
                <span class="pill">{s.guru} kanji Guru+</span>
                <span class="muted small date">{shortDate(s.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
