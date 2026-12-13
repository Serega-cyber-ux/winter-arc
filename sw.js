// Офлайн-режим: сначала сеть (чтобы обновления приходили сразу), при отсутствии сети — сохранённая копия.
// Данные пользователя здесь не хранятся — только файлы приложения.
const C = 'wa-pro-v8';
const F = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icon-192.png', './icon-180.png', './icon-512.png',
  './js/app.js', './js/util.js', './js/store.js', './js/themes.js', './js/schedule.js', './js/parse.js', './js/ai.js', './js/icons.js', './js/ui.js', './js/views.js', './js/forms.js', './js/personalize.js', './js/settings.js', './js/remind.js', './js/alarm.js', './js/push.js', './js/calendar.js', './js/appearance.js',
  './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});

// Отметка «напоминание уже обработано в уведомлении» — приложение прочитает её при следующем открытии
// и не будет звенеть второй раз.
function markHandled(id) {
  return new Promise(res => {
    if (!id) return res();
    try {
      const rq = indexedDB.open('wa_sw', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('handled');
      rq.onerror = () => res();
      rq.onsuccess = () => { const db = rq.result; try { const tx = db.transaction('handled', 'readwrite'); tx.objectStore('handled').put(Date.now(), id); tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => { db.close(); res(); }; } catch (e) { db.close(); res(); } };
    } catch (e) { res(); }
  });
}
const NOTE = (title, body, data) => ({ body, tag: data.id, data, requireInteraction: true, renotify: true, silent: false, vibrate: [400, 200, 400, 200, 800], icon: 'icon-192.png', badge: 'icon-192.png', actions: [{ action: 'snooze', title: 'Отложить 10 мин' }, { action: 'off', title: 'Выключить' }] });

// Push с сервера напоминаний (server/): показать уведомление, даже если приложение закрыто.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Напоминание', body: e.data ? e.data.text() : '' }; }
  const data = { id: d.id || 'push:' + Date.now(), server: d.server || '', device: d.device || '', title: d.title || 'Напоминание', body: d.body || '' };
  e.waitUntil(self.registration.showNotification(data.title, NOTE(data.title, data.body, data)));
});

// Кнопки уведомления: «Выключить», «Отложить» или нажатие на само уведомление.
// Если приложение открыто — решение передаётся ему (там звенит будильник).
// Если закрыто: «Отложить» — просим сервер прислать напоминание ещё раз через 10 минут.
self.addEventListener('notificationclick', e => {
  const n = e.notification, action = e.action || 'open', d = n.data || {}, id = d.id;
  n.close();
  e.waitUntil((async () => {
    if (action !== 'open') await markHandled(id);
    const L = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), c = L[0];
    if (c) { c.postMessage({ type: 'alarm', action, id }); if (action === 'open' && c.focus) return c.focus(); return; }
    if (action === 'snooze' && d.server && d.device) {
      try { await fetch(d.server + '/snooze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: d.device, id, title: d.title, body: d.body, at: Date.now() + 10 * 60e3 }) }); } catch (x) {}
      return;
    }
    if (action === 'open' && self.clients.openWindow) return self.clients.openWindow('./');
  })());
});
// Уведомление смахнули — считаем напоминание выключенным.
self.addEventListener('notificationclose', e => { const d = e.notification.data || {}; e.waitUntil(markHandled(d.id)); });
