import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Library } from './components/Library';
import { Reader } from './components/Reader';
import { Words } from './components/Words';
import { Settings } from './components/Settings';
import { Import } from './components/Import';
import { useSavedWords, useSettings } from './lib/store';
import { fontDef, fontStack, loadFont } from './lib/fonts';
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

function App() {
  const hash = useHash();
  const [words] = useSavedWords();
  const [settings] = useSettings();
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') { if (root.dataset.themeSet) { delete root.dataset.theme; delete root.dataset.themeSet; } }
    else { root.dataset.theme = settings.theme; root.dataset.themeSet = '1'; }
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name=theme-color]:not([media])')?.setAttribute('content', dark ? '#141517' : '#f7f3ea');
  }, [settings.theme]);
  useEffect(() => {
    const f = fontDef(settings.jaFont);
    loadFont(f);
    document.documentElement.style.setProperty('--ja-font', fontStack(f));
  }, [settings.jaFont]);
  const text = hash.match(/^#t-([\w-]+)/);
  const page = text ? <Reader id={text[1]} />
    : hash === '#mots' ? <Words />
    : hash === '#reglages' ? <Settings />
    : hash === '#importer' ? <Import />
    : <Library />;
  const tab = text || !['#mots', '#reglages'].includes(hash) ? 'lib' : hash === '#mots' ? 'words' : 'settings';
  return (
    <div class={`app ${text ? 'in-reader' : ''}`}>
      <main>{page}</main>
      <nav class="tabbar">
        <a href="#" class="brand"><span lang="ja">読む</span> Shiori</a>
        <a href="#" class={tab === 'lib' ? 'on' : ''}><span>📚</span>Textes</a>
        <a href="#mots" class={tab === 'words' ? 'on' : ''}><span>★</span>Mes mots{words.length > 0 && <b class="count">{words.length}</b>}</a>
        <a href="#reglages" class={tab === 'settings' ? 'on' : ''}><span>⚙</span>Réglages</a>
      </nav>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
initSync();

// Hors ligne : le service worker garde l'app et les textes en cache (seulement en production)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
