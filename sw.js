// Offline-Nutzung. Bei jeder neuen Version die Nummer erhöhen. Gespeicherte Messungen bleiben davon unberührt.
const CACHE = 'blutdruck-v6';
const DATEIEN = ['./', 'index.html', 'style.css', 'app.js', 'werte.js', 'auswertung.js', 'export.js', 'diktat.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('blutdruck-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(t => t || fetch(e.request)));
});
