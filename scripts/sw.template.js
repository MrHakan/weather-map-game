// Built by vite.config.ts. The game's own files are stored on the first visit and served from the
// cache; a new version is stored beside the old one and takes over on the next visit.
// Weather data is never cached here: the game keeps its own copy and shows how old it is.
const CACHE = 'weather-map-game-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('weather-map-game-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(page ? './' : e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
