// Minimal service worker: nätet först, cache som reserv. Filmer cachas aldrig.
const CACHE = 'cap-shell-v3';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/version.js',
  'data/content.json', 'assets/cap-logo.png', 'assets/cap-ball-270.png', 'manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/media/')) return;
  e.respondWith(
    fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; })
      .catch(() => caches.match(e.request))
  );
});

// Webbnotiser från Haris (Android i Chrome, 2026-11-30). cap-push skickar {title, body, hash}. Är appen öppen och
// synlig får sidan notisen (den visar en rad överst och hämtar nytt), annars visar telefonen den. Ett tryck öppnar
// appen på sidan notisen pekar på, t.ex. #/boka/2026-W49 eller #/notiser.
const HASH_OK = /^\/[\w/-]{1,60}$/;
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'CAP', body = d.body || '', hash = HASH_OK.test(d.hash || '') ? d.hash : '';
  // siffran på appikonen = familjens olästa notiser (Carl 2026-12-07), där webbläsaren kan visa den
  if (Number.isInteger(d.badge) && self.navigator.setAppBadge) (d.badge ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {});
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    const synlig = lista.find(c => c.visibilityState === 'visible');
    if (synlig) { synlig.postMessage({ typ: 'push', title, body, hash }); return; }
    return self.registration.showNotification(title, { body, icon: 'assets/cap-ball-270.png', badge: 'assets/cap-ball-270.png', data: { hash } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = e.notification.data?.hash || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    const c = lista[0];
    if (c) { if (hash) c.postMessage({ typ: 'oppna', hash }); return c.focus(); }
    // ?notis=1: appen vet att den öppnades från en notis och markerar notiserna som lästa
    return self.clients.openWindow(new URL(hash ? `./?notis=1#${hash}` : './?notis=1', self.registration.scope).href);
  }));
});
