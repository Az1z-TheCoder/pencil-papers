/* Keeps the app itself on the device, so it opens without internet. Papers and writing are not in here. */
'use strict';
const V = 'app-1', FILES = ['./', 'index.html', 'app.css', 'app.js', 'ink.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'katex/katex.min.css', 'katex/katex.min.js', 'katex/auto-render.min.js',
  ...['AMS-Regular', 'Caligraphic-Bold', 'Caligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular', 'Main-Bold', 'Main-BoldItalic', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic', 'SansSerif-Bold', 'SansSerif-Italic', 'SansSerif-Regular', 'Script-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Typewriter-Regular'].map(f => `katex/fonts/KaTeX_${f}.woff2`)];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
