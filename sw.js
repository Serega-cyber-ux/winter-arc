// Офлайн-режим: сначала сеть (чтобы обновления приходили сразу), при отсутствии сети — сохранённая копия.
// Данные пользователя здесь не хранятся — только файлы приложения.
const C = 'wa-pro-v3';
const F = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icon-192.png', './icon-180.png', './icon-512.png',
  './js/app.js', './js/util.js', './js/store.js', './js/themes.js', './js/schedule.js', './js/parse.js', './js/ai.js', './js/icons.js', './js/ui.js', './js/views.js', './js/forms.js', './js/personalize.js', './js/settings.js', './js/remind.js', './js/alarm.js',
  './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});

// Кнопки системного уведомления-напоминания: «Выключить», «Отложить» или нажатие на само уведомление.
// Решение передаётся в открытое приложение (там звенит будильник); если окна нет — открываем приложение.
self.addEventListener('notificationclick', e => {
  const n = e.notification, action = e.action || 'open', id = n.data && n.data.id;
  n.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => {
    const c = L[0];
    if (c) { c.postMessage({ type: 'alarm', action, id }); return action === 'open' && c.focus ? c.focus() : undefined; }
    return self.clients.openWindow ? self.clients.openWindow('./') : undefined;
  }));
});
