import { useEffect, useState } from 'preact/hooks';
import { useSettings, DEFAULT_SETTINGS, PALETTES, type FuriganaMode, type Theme } from '../lib/store';
import { useWanikani, syncWanikani, knownKanji, EMPTY_WK } from '../lib/wanikani';
import { speak, ttsAvailable } from '../lib/tts';
import { FONTS, fontDef, fontStack, loadPreview } from '../lib/fonts';

const SAMPLE = '日本語を読みましょう。';

export function Settings() {
  const [s, setS] = useSettings();
  const [wk, setWk] = useWanikani();
  const [token, setToken] = useState(wk.token);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const sync = async () => {
    setBusy(true); setStatus('Connexion…');
    try {
      const d = await syncWanikani(token.trim(), setStatus);
      setStatus(`✓ Niveau ${d.userLevel} · ${d.guru.length} kanji Guru+`);
    } catch (e) {
      setStatus('✗ ' + ((e as Error).message || 'Échec'));
    } finally { setBusy(false); }
  };
  const known = knownKanji(wk).size;
  const [offline, setOffline] = useState(false);
  useEffect(() => { navigator.serviceWorker?.ready.then(() => setOffline(true), () => {}); }, []);

  return (
    <div class="page">
      <header class="app-head"><h1>Réglages</h1></header>

      <section class="panel">
        <h2>Lecture</h2>
        <div class="field">
          <span>Thème</span>
          <div class="seg" role="radiogroup" aria-label="Thème">
            {([['auto', 'Auto'], ['light', '☀ Clair'], ['dark', '☾ Sombre']] as [Theme, string][]).map(([v, l]) => (
              <button key={v} role="radio" aria-checked={(s.theme ?? 'auto') === v} class={(s.theme ?? 'auto') === v ? 'on' : ''}
                onClick={() => setS({ ...s, theme: v })}>{l}</button>
            ))}
          </div>
        </div>
        <div class="field">
          <span>Couleurs</span>
          <div class="palettes" role="radiogroup" aria-label="Couleurs">
            {PALETTES.map(p => (
              <button key={p.id} role="radio" title={p.title} aria-checked={(s.palette ?? 'classic') === p.id}
                class={`palette-opt${(s.palette ?? 'classic') === p.id ? ' on' : ''}`} onClick={() => setS({ ...s, palette: p.id })}>
                <span class="swatch" aria-hidden="true">{p.colors.map(c => <i key={c} style={{ background: c }} />)}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span>Police japonaise</span>
          <div class="fonts" role="radiogroup" aria-label="Police japonaise">
            {FONTS.map(f => {
              loadPreview(f, SAMPLE + f.label);
              const on = fontDef(s.jaFont).id === f.id;
              return (
                <button key={f.id} role="radio" aria-checked={on} class={`font-opt ${on ? 'on' : ''}`}
                  onClick={() => setS({ ...s, jaFont: f.id })}>
                  <span lang="ja" class="font-sample" style={{ fontFamily: fontStack(f) }}>{SAMPLE}</span>
                  <span class="font-name"><b lang="ja" style={{ fontFamily: fontStack(f) }}>{f.label}</b> <span class="muted">· {f.desc}</span></span>
                </button>
              );
            })}
          </div>
        </div>
        <label class="field">
          <span>Furigana par défaut</span>
          <select value={s.furigana} onChange={e => setS({ ...s, furigana: (e.target as HTMLSelectElement).value as FuriganaMode })}>
            <option value="all">Tous les kanji</option>
            <option value="vocab">Seulement les mots de vocabulaire</option>
            <option value="unknown" disabled={!wk.syncedAt}>Kanji non appris (WaniKani)</option>
            <option value="hover">Au survol de la souris</option>
            <option value="vocab-hover">Vocabulaire + survol de la souris</option>
            <option value="none">Aucun</option>
          </select>
        </label>
        <label class="field">
          <span>Traductions</span>
          <select value={s.translations} onChange={e => setS({ ...s, translations: (e.target as HTMLSelectElement).value as 'hidden' | 'shown' })}>
            <option value="hidden">Cachées (toucher pour révéler)</option>
            <option value="shown">Toujours affichées</option>
          </select>
        </label>
        <label class="field">
          <span>Taille du texte japonais : {s.fontSize.toFixed(2)}rem</span>
          <input type="range" min="1" max="2" step="0.05" value={s.fontSize}
            onInput={e => setS({ ...s, fontSize: +(e.target as HTMLInputElement).value })} />
        </label>
        <p class="muted small">Astuce : quand les furigana sont masqués, touche un kanji pour voir sa lecture. En mode survol, passe la souris sur un mot.</p>
      </section>

      <section class="panel">
        <h2>Audio</h2>
        {ttsAvailable() ? (
          <>
            <label class="field">
              <span>Vitesse de lecture : ×{s.ttsRate.toFixed(2)}</span>
              <input type="range" min="0.5" max="1.3" step="0.05" value={s.ttsRate}
                onInput={e => setS({ ...s, ttsRate: +(e.target as HTMLInputElement).value })} />
            </label>
            <button class="btn" onClick={() => speak('こんにちは。今日もいっしょに日本語を読みましょう。', s.ttsRate)}>🔊 Tester</button>
            <p class="muted small">Utilise la voix japonaise de ton appareil. Sur iPhone : Réglages → Accessibilité → Contenu énoncé → Voix → Japonais pour en télécharger une meilleure.</p>
          </>
        ) : <p class="muted">La synthèse vocale n'est pas disponible dans ce navigateur.</p>}
      </section>

      <section class="panel">
        <h2>Hors ligne</h2>
        <p class="small">{offline
          ? '✓ Prêt : l\'app et les textes intégrés sont enregistrés sur cet appareil. Les textes importés et ta progression y sont aussi.'
          : 'Ouvre l\'app une fois avec une connexion pour qu\'elle s\'enregistre sur cet appareil.'}</p>
        <p class="muted small">Pour l'installer comme une app : sur iPhone, Partager → « Sur l'écran d'accueil » ; sur Android, menu ⋮ → « Installer l'application ». L'audio dépend de la voix japonaise de l'appareil et fonctionne en général sans réseau.</p>
      </section>


      <section class="panel">
        <h2>WaniKani <span class="muted small">(option)</span></h2>
        <p class="muted small">
          Masque les furigana des kanji que tu as déjà appris. Crée un token en lecture seule sur
          {' '}<a href="https://www.wanikani.com/settings/personal_access_tokens" target="_blank" rel="noopener">wanikani.com</a>.
          Il reste stocké uniquement dans ce navigateur.
        </p>
        <label class="field">
          <span>Token API</span>
          <input type="password" value={token} placeholder="xxxxxxxx-xxxx-…" autocomplete="off"
            onInput={e => setToken((e.target as HTMLInputElement).value)} />
        </label>
        <div class="actions">
          <button class="btn primary" disabled={busy || !token.trim()} onClick={sync}>{busy ? 'Synchronisation…' : 'Synchroniser'}</button>
          {wk.syncedAt > 0 && <button class="btn" onClick={() => { setWk(EMPTY_WK); setToken(''); setStatus('Déconnecté'); }}>Oublier</button>}
        </div>
        {status && <p class="small">{status}</p>}
        {wk.syncedAt > 0 && (
          <>
            <label class="field">
              <span>Kanji considérés comme connus</span>
              <select value={wk.mode} onChange={e => setWk({ ...wk, mode: (e.target as HTMLSelectElement).value as 'level' | 'guru' })}>
                <option value="guru">Ceux que j'ai passés en Guru (précis)</option>
                <option value="level">Tous ceux jusqu'au niveau choisi</option>
              </select>
            </label>
            {wk.mode === 'level' && (
              <label class="field">
                <span>Niveau : {wk.level || wk.userLevel}</span>
                <input type="range" min="1" max="60" value={wk.level || wk.userLevel}
                  onInput={e => setWk({ ...wk, level: +(e.target as HTMLInputElement).value })} />
              </label>
            )}
            <p class="muted small">
              {known} kanji connus · ton niveau : {wk.userLevel} · synchro le {new Date(wk.syncedAt).toLocaleDateString('fr-FR')}
            </p>
          </>
        )}
      </section>

      <button class="btn" onClick={() => setS(DEFAULT_SETTINGS)}>Réinitialiser les réglages</button>
    </div>
  );
}
