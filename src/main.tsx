import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Library } from './components/Library';
import { Reader } from './components/Reader';
import { Account } from './components/Account';
import { Settings } from './components/Settings';
import { Import } from './components/Import';
import { Stats } from './components/Stats';
import { Review } from './components/Review';
import { useSettings } from './lib/store';
import { useSync, resetToken } from './lib/sync';
import { fontDef, fontStack, loadFont, loadUiFonts } from './lib/fonts';
loadUiFonts();
import { initSync } from './lib/sync';
import './style.css';

const useHash = () => {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const fn = () => { setH(location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, []);
  return h;
};

type Tab = 'lib' | 'stats' | 'settings';

/** Onglets : dans la barre du haut sur ordinateur, en bas sur mobile */
function Tabs({ tab, className }: { tab: Tab; className: string }) {
  return (
    <nav class={className} aria-label="Navigation">
      <a href="#" class={tab === 'lib' ? 'on' : ''}><span lang="ja" aria-hidden="true">本</span>Textes</a>
      <a href="#stats" class={tab === 'stats' ? 'on' : ''}><span lang="ja" aria-hidden="true">記</span>Stats</a>
      <a href="#reglages" class={tab === 'settings' ? 'on' : ''}><span lang="ja" aria-hidden="true">設</span>Réglages</a>
    </nav>
  );
}

function App() {
  const hash = useHash();
  const [settings] = useSettings();
  const sync = useSync();
  const [accountOpen, setAccountOpen] = useState(!!resetToken); // lien de réinitialisation reçu : on ouvre le compte
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') { if (root.dataset.themeSet) { delete root.dataset.theme; delete root.dataset.themeSet; } }
    else { root.dataset.theme = settings.theme; root.dataset.themeSet = '1'; }
    const pal = settings.palette ?? 'classic';
    if (pal === 'classic') delete root.dataset.palette; else root.dataset.palette = pal;
    // Couleur des barres système (mobile) : celle du fond effectif de l'app, pas celle du système
    const syncChrome = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
      const bg = getComputedStyle(root).getPropertyValue('--bg').trim() || (dark ? '#141517' : '#f7f3ea');
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
      // Firefox Android n'utilise que le manifeste pour l'app installée : on pointe vers la version sombre si besoin
      const link = document.getElementById('manifest-link');
      const want = dark ? './manifest-dark.webmanifest' : './manifest.webmanifest';
      if (link && link.getAttribute('href') !== want) link.setAttribute('href', want);
    };
    syncChrome();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    if (settings.theme !== 'auto') return;
    mq.addEventListener('change', syncChrome);
    return () => mq.removeEventListener('change', syncChrome);
  }, [settings.theme, settings.palette]);
  useEffect(() => {
    const f = fontDef(settings.jaFont);
    loadFont(f);
    document.documentElement.style.setProperty('--ja-font', fontStack(f));
  }, [settings.jaFont]);
  // #t-<id> ouvre un texte ; #t-<id>/p<n> l'ouvre au paragraphe n (index 0 pour le premier)
  const text = hash.match(/^#t-([\w-]+)(?:\/p(\d+))?$/);
  const page = text ? <Reader key={hash} id={text[1]} para={text[2] !== undefined ? Number(text[2]) : undefined} />
    : hash === '#reglages' ? <Settings />
    : hash === '#importer' ? <Import />
    : hash === '#relire' ? <Review />
    : hash === '#stats' ? <Stats />
    : hash === '#stats/mots' ? <Stats view="words" />
    : hash === '#stats/grammaire' ? <Stats view="grammar" />
    : <Library />;
  const tab: Tab = !text && hash === '#reglages' ? 'settings' : !text && hash.startsWith('#stats') ? 'stats' : 'lib';
  const who = sync.session ? sync.session.email.split('@')[0] : '';
  return (
    <div class={`app ${text ? 'in-reader' : ''}`}>
      <header class="topbar">
        <a href="#" class="brand"><span lang="ja">栞</span> Shiori</a>
        <Tabs tab={tab} className="tabs-top" />
        <button class={`acct-btn ${sync.session ? 'in' : ''}`} aria-expanded={accountOpen}
          onClick={() => setAccountOpen(o => !o)}>
          {sync.session?.expired ? '⚠ Se reconnecter' : sync.session ? `👤 ${who}` : 'Se connecter'}
        </button>
      </header>
      {accountOpen && (
        <div class="acct-pop" role="dialog" aria-label="Compte">
          <button class="icon-btn acct-close" aria-label="Fermer" onClick={() => setAccountOpen(false)}>✕</button>
          <Account />
        </div>
      )}
      <main>{page}</main>
      <Tabs tab={tab} className="tabbar" />
    </div>
  );
}

render(<App />, document.getElementById('app')!);
initSync();

// Hors ligne : le service worker garde l'app et les textes en cache (seulement en production)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
