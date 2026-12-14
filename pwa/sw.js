/* Service worker de Shiori : l'app et les textes intégrés restent lisibles hors ligne.
 * Généré au build (vite.config.ts) : l'identifiant BUILD change à chaque déploiement, ce qui
 * réinstalle le worker et remet le cache à jour. */
const BUILD = '__BUILD__';
const CACHE = 'shiori-' + BUILD;
const FONTS = 'shiori-fonts';

const assetsIn = html => [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map(m => m[1]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('./', { cache: 'no-cache' });
    const html = await page.clone().text();
    await cache.put('./', page);
    const index = await fetch('texts/index.json', { cache: 'no-cache' });
    const list = await index.clone().json();
    await cache.put('texts/index.json', index);
    await cache.addAll([
      ...assetsIn(html),
      'manifest.webmanifest', 'manifest-dark.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
      ...list.map(t => `texts/${encodeURIComponent(t.id)}.json`),
      'kanji/data.json', 'kanji/strokes.json',
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys())
      if (key !== CACHE && key !== FONTS) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** Réponse en cache tout de suite, mise à jour en arrière-plan */
async function staleWhileRevalidate(cacheName, request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request).then(res => {
    if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
    return res;
  }).catch(() => cached || Response.error());
  return cached || network;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Polices Google : gardées pour la lecture hors ligne
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(FONTS, request));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Page : réseau d'abord (dernière version), cache si hors ligne
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(request);
        if (res.ok) (await caches.open(CACHE)).put('./', res.clone());
        return res;
      } catch {
        return (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith(staleWhileRevalidate(CACHE, request));
});
