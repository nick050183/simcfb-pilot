// SimCFB's service worker (the build writes sw.js from this, with the version and the file list filled in). It keeps every file
// of the game on the device, so after the first visit the game starts and plays with no connection. A new build is a
// new version: its files are fetched in the background, it takes over when the player presses Reload, and the old
// ones are dropped then.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'simcfb-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // (a few at a time: a phone on a slow connection should not open a hundred requests at once)
    for (let i = 0; i < FILES.length; i += 8) {
      await Promise.all(FILES.slice(i, i + 8).map((f) => cache.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    }
    // (the first copy on a device takes over at once; a new release waits for the player's Reload - the page still open
    // is the old release, and its files have to stay where it finds them - see ui/Update.tsx)
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'skip-waiting') self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('simcfb-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// the game's own files from the device first; anything else (or a file this version does not have) from the network.
// (other addresses are never touched: they go straight to the network)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // (other .html pages are not the game: straight to the network, never the game's shell)
  const page = new URL(req.url).pathname;
  if (/\.html$/i.test(page) && !page.endsWith('/index.html')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // (ignoreVary: a module script asks with an Origin header the stored copy was not fetched with; index.html is './')
    const path = new URL(req.url).pathname;
    const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true })
      || (req.mode === 'navigate' || path.endsWith('/index.html') ? await cache.match('./', { ignoreVary: true }) : null);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (e) {
      return hit || Response.error();
    }
  })());
});
