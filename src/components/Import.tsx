import { useEffect, useMemo, useState } from 'preact/hooks';
import { cleanHtml } from '../lib/clean-html';
import { analyze, buildPrompt, buildPromptExisting, buildPromptHtml, correctionPrompt, EXAMPLE_TEXT, LENGTHS, removeImported, restoreBackup, saveImported, backupJson, useImported, type Analysis } from '../lib/import';
import { loadBuiltinLibrary } from '../lib/text';
import { download } from '../lib/download';
import { useStored } from '../lib/store';
import { syncNow, useSync } from '../lib/sync';

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];

async function copy(s: string, done: (m: string) => void) {
  try { await navigator.clipboard.writeText(s); done('✓ Copié'); }
  catch { done('Copie impossible dans ce navigateur'); }
}

export function Import() {
  const [opts, setOpts] = useStored('import-prompt', { level: 'N4', subject: '', length: LENGTHS[1], words: '', grammar: '' });
  const [raw, setRaw] = useState('');
  const [result, setResult] = useState<Analysis | null>(null);
  const [builtinIds, setBuiltinIds] = useState<string[]>([]);
  const [imported] = useImported();
  const sync = useSync();
  const [msg, setMsg] = useState({ prompt: '', fix: '', save: '', backup: '', example: '' });
  const [confirmDel, setConfirmDel] = useState('');
  const [mode, setMode] = useState<'generate' | 'existing' | 'html'>('generate');
  const [existing, setExisting] = useState('');
  const [pageHtml, setPageHtml] = useState('');
  const flash = (k: keyof typeof msg) => (m: string) => setMsg(x => ({ ...x, [k]: m }));
  const needsInput = (mode === 'existing' && !existing.trim()) || (mode === 'html' && !pageHtml.trim());
  // nettoyage du HTML une seule fois par collage (le document peut être très long)
  const cleaned = useMemo(() => (mode === 'html' && pageHtml.trim() ? cleanHtml(pageHtml) : null), [mode, pageHtml]);
  const currentPrompt = mode === 'existing'
    ? buildPromptExisting({ text: existing, words: opts.words, grammar: opts.grammar })
    : mode === 'html'
      ? buildPromptHtml({ content: cleaned?.text ?? '', words: opts.words, grammar: opts.grammar })
      : buildPrompt(opts);

  useEffect(() => { loadBuiltinLibrary().then(l => setBuiltinIds(l.map(t => t.id)), () => {}); }, []);

  // Modes « texte collé » et « HTML » : le niveau est calculé à partir du texte, pas choisi
  const check = () => { setResult(analyze(raw, builtinIds, { autoLevel: mode !== 'generate' })); flash('save')(''); flash('fix')(''); };
  const text = result?.text;
  const ok = !!text && result.report.errors.length === 0;
  const replaces = ok && imported.some(t => t.id === text.id);
  const add = () => {
    if (!ok) return;
    if (!saveImported(text)) { flash('save')('✗ Stockage du navigateur plein : supprime un texte importé.'); return; }
    setRaw(''); setResult(null);
    location.hash = `#t-${text.id}`;
  };
  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const r = restoreBackup(await f.text(), builtinIds);
      flash('backup')(`✓ ${r.texts} texte(s) restauré(s)${r.progress ? ', progression et réglages fusionnés' : ''}`);
      void syncNow();
    }
    catch { flash('backup')('✗ Fichier de sauvegarde illisible'); }
  };

  return (
    <div class="page">
      <header class="reader-head">
        <a href="#" class="back" aria-label="Retour">←</a>
        <div>
          <h1>Importer un texte</h1>
          <p class="subtitle">Fais écrire un texte par n'importe quel LLM (Claude, ChatGPT, Gemini…), ou fais mettre en forme un texte japonais déjà écrit, puis colle sa réponse ici.</p>
        </div>
      </header>

      <details class="panel help-panel">
        <summary><b>Aide : écrire un texte au format JSON</b> <span class="muted small">pour un LLM ou à la main</span></summary>
        <p class="small">Un texte est un objet JSON : un titre, un niveau, des mots (<code>vocab</code>), des points de grammaire (<code>grammar</code>), des paragraphes (<code>sections</code>) et des questions. Le plus simple : garde la structure de cet exemple et remplace le contenu.</p>
        <ul class="small help-list">
          <li>Chaque kanji des paragraphes a sa lecture entre crochets : <code>食[た]べる</code>. Les kana n'ont pas de lecture.</li>
          <li><code>{"{…#id}"}</code> rend un mot cliquable (fiche dans <code>vocab</code>), <code>{"{…@id}"}</code> un point de grammaire (dans <code>grammar</code>).</li>
          <li>Chaque fiche est utilisée au moins une fois, et chaque id cité existe.</li>
          <li>JSON strict : guillemets doubles, pas de virgule finale, pas de commentaire.</li>
        </ul>
        <pre class="prompt-preview">{EXAMPLE_TEXT}</pre>
        <div class="actions">
          <button class="btn" onClick={() => copy(EXAMPLE_TEXT, flash('example'))}>Copier l'exemple</button>
          {msg.example && <span class="small status">{msg.example}</span>}
        </div>
        <p class="small muted">Colle ton JSON dans la section 2 : l'app indique les erreurs précises à corriger.</p>
      </details>

      <section class="panel">
        <h2>1. Préparer le prompt</h2>
        <div class="seg" role="radiogroup" aria-label="Type de texte">
          <button role="radio" aria-checked={mode === 'generate'} class={mode === 'generate' ? 'on' : ''} onClick={() => setMode('generate')}>Générer un texte</button>
          <button role="radio" aria-checked={mode === 'existing'} class={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}>Texte collé</button>
          <button role="radio" aria-checked={mode === 'html'} class={mode === 'html' ? 'on' : ''} onClick={() => setMode('html')}>Import depuis HTML</button>
        </div>
        {mode === 'generate' && <p class="small muted">Complète les trous, copie le prompt, puis colle-le dans ton LLM (Claude, ChatGPT, Gemini…).</p>}
        {mode === 'existing' && <p class="small muted">Colle un texte japonais déjà écrit (article, nouvelle…). Le LLM le découpe en sections et paragraphes, ajoute les titres, le vocabulaire difficile, la grammaire et les traductions, sans changer le texte.</p>}
        {mode === 'html' && <p class="small muted">Copie le code HTML d'une page japonaise (clic droit sur la page › Afficher le code source, puis tout copier, ou l'inspecteur sur l'article). Le LLM garde le texte et les illustrations, retire le superflu (menus, pubs, liens…) et découpe l'article comme ci-dessus.</p>}
        {mode === 'generate' && <div class="field">
          <span>Niveau</span>
          <div class="seg" role="radiogroup" aria-label="Niveau">
            {LEVELS.map(l => (
              <button key={l} role="radio" aria-checked={opts.level === l} class={opts.level === l ? 'on' : ''}
                onClick={() => setOpts({ ...opts, level: l })}>{l}</button>
            ))}
          </div>
        </div>}
        {mode !== 'generate' && <p class="small muted">Le niveau JLPT est calculé automatiquement à l'import, d'après le vocabulaire et la grammaire du texte.</p>}
        {mode === 'generate' && <label class="field">
          <span>Sujet</span>
          <input type="text" value={opts.subject} placeholder="ex. un week-end à Kyoto, la solution d'un jeu, une recette…"
            onInput={e => setOpts({ ...opts, subject: (e.target as HTMLInputElement).value })} />
        </label>}
        {mode === 'generate' && <label class="field">
          <span>Longueur</span>
          <select value={opts.length} onChange={e => setOpts({ ...opts, length: (e.target as HTMLSelectElement).value })}>
            {LENGTHS.map(l => <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>)}
          </select>
        </label>}
        {mode === 'existing' && (
          <label class="field">
            <span>Texte japonais à importer</span>
            <textarea class="paste" rows={8} value={existing} spellcheck={false} lang="ja"
              placeholder="Colle ici le texte japonais, tel quel (article, nouvelle, extrait…)."
              onInput={e => setExisting((e.target as HTMLTextAreaElement).value)} />
          </label>
        )}
        {mode === 'html' && (
          <label class="field">
            <span>Code HTML de la page</span>
            <textarea class="paste" rows={8} value={pageHtml} spellcheck={false}
              placeholder="Colle ici le HTML copié depuis la page (il peut être long)."
              onInput={e => setPageHtml((e.target as HTMLTextAreaElement).value)} />
          </label>
        )}
        {cleaned && (
          <p class="small muted">Nettoyé avant envoi : {cleaned.before.toLocaleString('fr-FR')} → {cleaned.after.toLocaleString('fr-FR')} caractères, {cleaned.images} image(s) gardée(s).</p>
        )}
        <label class="field">
          <span>Mots à inclure <span class="muted small">(optionnel)</span></span>
          <input type="text" value={opts.words} placeholder="ex. 散歩, 公園, 朝"
            onInput={e => setOpts({ ...opts, words: (e.target as HTMLInputElement).value })} />
        </label>
        <label class="field">
          <span>Points de grammaire <span class="muted small">(optionnel)</span></span>
          <input type="text" value={opts.grammar} placeholder="ex. 〜ている, 〜ても"
            onInput={e => setOpts({ ...opts, grammar: (e.target as HTMLInputElement).value })} />
        </label>
        <div class="actions">
          <button class="btn primary" disabled={needsInput} onClick={() => copy(currentPrompt, flash('prompt'))}>Copier le prompt</button>
          {msg.prompt && <span class="small status">{msg.prompt} — colle-le dans ton LLM</span>}
        </div>
        <details class="small">
          <summary>Voir le prompt</summary>
          <pre class="prompt-preview">{currentPrompt}</pre>
        </details>
      </section>

      <section class="panel">
        <h2>2. Coller la réponse</h2>
        <textarea class="paste" value={raw} rows={8} spellcheck={false}
          placeholder="Colle ici toute la réponse du LLM (le bloc ```json suffit, le texte autour est ignoré)."
          onInput={e => { setRaw((e.target as HTMLTextAreaElement).value); setResult(null); }} />
        <div class="actions">
          <button class="btn primary" disabled={!raw.trim()} onClick={check}>Vérifier</button>
          {raw && <button class="btn" onClick={() => { setRaw(''); setResult(null); }}>Effacer</button>}
        </div>

        {result && result.report.errors.length > 0 && (
          <div class="report">
            <p class="error"><b>✗ {result.report.errors.length} erreur(s)</b> : le texte ne peut pas être importé tel quel.</p>
            <ul class="issues">{result.report.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
            {result.report.errors.length > 30 && <p class="muted small">… et {result.report.errors.length - 30} autres.</p>}
            <div class="actions">
              <button class="btn primary" onClick={() => copy(correctionPrompt(result.report), flash('fix'))}>Copier une demande de correction</button>
              {msg.fix && <span class="small status">{msg.fix} — renvoie-la au LLM, puis colle sa nouvelle réponse</span>}
            </div>
          </div>
        )}

        {ok && (
          <div class="report">
            <p><b>✓ Prêt à importer</b></p>
            <div class="lib-card">
              <div class="lib-top">
                <span lang="ja" class="lib-ja">{text.title.ja}</span>
                <span class="badge">{text.level}</span>
              </div>
              <div class="lib-fr">{text.title.fr}</div>
              {text.description && <div class="muted small">{text.description}</div>}
              <div class="muted small">
                {text.sections.reduce((n, s) => n + s.paragraphs.length, 0)} paragraphes · {Object.keys(text.vocab).length} mots · {Object.keys(text.grammar).length} points de grammaire
              </div>
            </div>
            {result?.levelNote && <p class="muted small">{result.levelNote}</p>}
            <div class="actions">
              <button class="btn primary" onClick={add}>{replaces ? 'Remplacer le texte existant' : 'Ajouter à la bibliothèque'}</button>
            </div>
            {msg.save && <p class="error small">{msg.save}</p>}
          </div>
        )}

        {result && result.report.warnings.length > 0 && (
          <details class="small">
            <summary>⚠ {result.report.warnings.length} avertissement(s) (sans gravité)</summary>
            <ul class="issues">{result.report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        )}
      </section>

      <section class="panel">
        <h2>Mes textes importés <span class="muted small">({imported.length})</span></h2>
        <p class="muted small">{sync.session
          ? 'Ils sont liés à ton compte et synchronisés entre tes appareils.'
          : 'Ils sont enregistrés dans ce navigateur uniquement. Exporte une sauvegarde pour les retrouver sur un autre appareil.'} La sauvegarde contient aussi ta progression et tes réglages.</p>
        {imported.length > 0 && (
          <ul class="word-list">
            {[...imported].reverse().map(t => (
              <li key={t.id} class="word-row">
                <a href={`#t-${t.id}`} class="word-main imp-link">
                  <span lang="ja">{t.title.ja}</span> <span class="badge">{t.level}</span>
                  <div class="muted small">{t.title.fr}</div>
                </a>
                <div class="word-btns">
                  {confirmDel === t.id
                    ? <button class="btn danger" onClick={() => { removeImported(t.id); setConfirmDel(''); }}>Supprimer ?</button>
                    : <button class="icon-btn" aria-label="Supprimer" onClick={() => setConfirmDel(t.id)}>✕</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div class="actions">
          <button class="btn"
            onClick={() => download(`shiori-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, backupJson())}>⬇ Exporter la sauvegarde</button>
          <label class="btn">
            ⬆ Restaurer
            <input type="file" accept=".json,application/json" hidden onChange={e => restore((e.target as HTMLInputElement).files?.[0])} />
          </label>
        </div>
        {msg.backup && <p class="small">{msg.backup}</p>}
      </section>
    </div>
  );
}
