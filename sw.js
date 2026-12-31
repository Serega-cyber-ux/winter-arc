// Офлайн-режим: сначала сеть (чтобы обновления приходили сразу), при отсутствии сети — сохранённая копия.
// Сеть «есть, но не отвечает» (слабый LTE, Wi-Fi без интернета): ждём не дольше WAIT, затем отдаём сохранённую копию,
// а свежую докачиваем в фоне. После такой задержки минуту (SLOW) берём файлы сразу из копии — иначе каждый
// следующий файл приложения ждал бы свои секунды. См. tests/e2e/offline.cjs.
// Данные пользователя здесь не хранятся — только файлы приложения.
const C = 'wa-pro-v57';
const F = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icon-192.png', './icon-180.png', './icon-512.png',
  './js/app.js', './js/util.js', './js/store.js', './js/themes.js', './js/schedule.js', './js/parse.js', './js/ai.js', './js/icons.js', './js/ui.js', './js/views.js', './js/forms.js', './js/personalize.js', './js/settings.js', './js/remind.js', './js/alarm.js', './js/push.js', './js/calendar.js', './js/trip.js', './js/place.js', './js/placetalk.js', './js/discover.js', './js/tour.js', './js/notime.js', './js/badge.js', './js/habitweeks.js', './js/habitpause.js', './js/weekhint.js', './js/appearance.js', './js/notifysettings.js', './js/sections.js', './js/features.js', './js/featureui.js', './js/recur.js', './js/quick.js', './js/planning.js', './js/daycheck.js', './js/weekzoom.js','./js/tomorrow.js', './js/quicksave.js', './js/search.js', './js/friends.js', './js/update.js', './js/party.js', './js/praise.js', './js/dirs.js', './js/streakui.js', './js/actprep.js', './js/audit.js', './js/month.js', './js/totals.js', './js/year.js', './js/share.js', './js/motion.js', './js/asks.js', './js/finale.js', './js/comeback.js', './js/progress.js', './js/progressui.js', './js/start.js', './js/screeninfo.js', './js/sync.js', './js/syncmodel.js', './js/synccrypto.js', './js/syncapp.js',
  './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs'];
// cache: 'reload' — мимо кэша браузера: GitHub Pages разрешает ему 10 минут отдавать прежние файлы.
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
// Удаляем только свои старые копии: на этом же адресе github.io живут другие приложения, хранилище у них общее.
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k.startsWith('wa-pro-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.searchParams.has('check')) return;
  // Настоящий адрес файла без метки запуска (см. stamp).
  const scope = new URL('./', location.href).href, m = e.request.url.startsWith(scope) && /^run\/\d+\/(.*)$/.exec(e.request.url.slice(scope.length));
  if (m) e.respondWith(answer(new Request(scope + m[1])));
  else if (e.request.mode === 'navigate') e.respondWith(answer(e.request).then(stamp));
  else e.respondWith(answer(e.request));
});
// Safari держит модули в памяти и по прежнему адресу подставляет старые файлы, минуя этот код. Поэтому у каждого
// запуска свои адреса: run/<время>/js/app.js. Относительные ссылки внутри файлов ведут туда же.
async function stamp(r) {
  if (!r || !r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) return r;
  const html = (await r.text()).replace(/ (src|href)="(?:\.\/)?((?:js|css)\/)/g, ` $1="run/${Date.now()}/$2`);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
const WAIT = 3000, SLOW = 60e3;
let slowUntil = 0;
function answer(req) {
  const net = fetch(req, req.mode === 'navigate' ? undefined : { cache: 'no-cache' }).then(r => { if (r.ok) { slowUntil = 0; const cp = r.clone(); caches.open(C).then(c => c.put(req, cp)); } return r; });
  return caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)).then(cached => {
    if (!cached) return net; // копии нет (первый запуск) — только сеть
    if (Date.now() < slowUntil) { net.catch(() => {}); return cached; } // сеть недавно не отвечала — сразу копия, сеть обновит её в фоне
    return new Promise(done => {
      let over = false;
      const fin = r => { if (!over) { over = true; clearTimeout(t); done(r); } };
      const t = setTimeout(() => { slowUntil = Date.now() + SLOW; fin(cached); }, WAIT);
      net.then(r => fin(r.ok ? r : cached), () => { slowUntil = Date.now() + SLOW; fin(cached); });
    });
  });
}

// Что сделали в уведомлении, пока приложение закрыто, — приложение прочитает это при следующем открытии
// (alarm.js): handled — напоминание выключено (не звенеть второй раз), actions — «Выполнено», log — журнал.
const STORES = ['handled', 'actions', 'log'];
function idbPut(store, value, key) {
  return new Promise(res => {
    try {
      const rq = indexedDB.open('wa_sw', 2);
      rq.onupgradeneeded = () => STORES.forEach(n => { if (!rq.result.objectStoreNames.contains(n)) rq.result.createObjectStore(n); });
      rq.onerror = () => res();
      rq.onsuccess = () => { const db = rq.result; try { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(value, key); tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => { db.close(); res(); }; } catch (e) { db.close(); res(); } };
    } catch (e) { res(); }
  });
}
const markHandled = id => id ? idbPut('handled', Date.now(), id) : Promise.resolve();
const logEv = (id, title, ev) => id && !/^test:/.test(id) ? idbPut('log', { at: Date.now(), id, title, ev }, Date.now() + ':' + Math.random().toString(36).slice(2, 8)) : Promise.resolve();
// Сервер больше не повторяет это уведомление.
const stopRepeat = d => d.server && d.device ? fetch(d.server + '/done', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: d.device, id: d.id }) }).catch(() => {}) : Promise.resolve();
const canDone = id => /^(sched|event|task|habit|due):/.test(id || '');
const isSummary = id => /^(morning|evening|review)@/.test(id || '');
// Кнопки видны на Android и компьютере; на iPhone Apple кнопки в веб-уведомлениях не показывает.
const NOTE = (body, data) => ({ body, tag: data.id, data, requireInteraction: true, renotify: true, silent: false, vibrate: [400, 200, 400, 200, 800], icon: 'icon-192.png', badge: 'icon-192.png',
  actions: canDone(data.id) ? [{ action: 'done', title: '✓ Выполнено' }, { action: 'snooze', title: 'Отложить 10 мин' }] : [{ action: 'off', title: 'Понятно' }] });

// «Через 10 минут: Тренировка» — через сколько считается в момент показа (как reminderHead в remind.js):
// отложенное или повторённое уведомление не пишет «Через 10 минут», когда дело уже идёт. Время начала — в id.
const plural = (n, a, b, c) => { const m = n % 100, l = n % 10; return n + ' ' + (m > 10 && m < 20 ? c : l === 1 ? a : l >= 2 && l <= 4 ? b : c); };
const durTxt = m => m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '') : m + ' мин';
const durLong = m => m < 60 ? plural(m, 'минуту', 'минуты', 'минут') : m % 60 ? durTxt(m) : plural(m / 60, 'час', 'часа', 'часов');
function headNow(id, title) {
  const m = /^(sched|event|task):.+@(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})-\d+$/.exec(id || '');
  const p = /^(Через [^:]+|Сейчас|Завтра в \d{2}:\d{2}|Началось [^:]+ назад): /.exec(title || '');
  if (!m || !p) return title;
  const left = Math.round((new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6]).getTime() - Date.now()) / 60e3);
  const when = left >= 1440 ? 'Завтра в ' + m[5] + ':' + m[6] : left > 0 ? 'Через ' + durLong(left) : left === 0 ? 'Сейчас' : `Началось ${durTxt(-left)} назад`;
  return when + ': ' + title.slice(p[0].length);
}

// Новый вид (как pushTitle/pushText в remind.js): «⏰ Дело», первая строка текста — когда. Эмодзи и первая строка
// пересчитываются в момент показа: повтор или отложенное не пишет «Через 5 минут», когда дело уже идёт.
const EMO = left => left > 0 ? '⏰' : left === 0 ? '🔥' : '⚠️';
const WHEN = /^(Завтра в \d{2}:\d{2}|Через [^,\n]+, в \d{2}:\d{2}|Пора! Начинается сейчас|Идёт уже [^·\n]+?)( · до \d{2}:\d{2})?(?= · |\n|$)/;
function freshen(id, title, body) {
  const m = /^(sched|event|task):.+@(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})-\d+$/.exec(id || ''), t = /^(⏰|🔥|⚠️) /.exec(title || '');
  if (!m || !t) return { title: headNow(id, title), body };
  const start = m[5] + ':' + m[6], left = Math.round((new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6]).getTime() - Date.now()) / 60e3);
  const w = (body || '').match(WHEN), end = w && w[2] ? w[2].slice(5) : '';
  const line = (left >= 1440 ? 'Завтра в ' + start : left > 0 ? `Через ${durLong(left)}, в ${start}` : left === 0 ? 'Пора! Начинается сейчас' : `Идёт уже ${durTxt(-left)}`) + (left <= 0 && end ? ' · до ' + end : '');
  return { title: EMO(left) + ' ' + title.slice(t[0].length), body: w ? line + body.slice(w[0].length) : body };
}
// Прежние уведомления о том же деле (другое «за сколько минут», повтор) убрать: iPhone не заменяет их сам.
const itemOf = id => (id || '').replace(/(T\d{2}:\d{2})-\d+$/, '$1'); // «…T22:00-10» и «…T22:00-5» — одно дело
async function closeSame(id) {
  try { const own = itemOf(id); (await self.registration.getNotifications()).forEach(n => { const nid = (n.data && n.data.id) || n.tag; if (nid && itemOf(nid) === own) n.close(); }); } catch (x) {}
}

// Число на иконке, пока приложение закрыто. Счёт по дням оставляет js/badge.js; дня в нём нет — число убираем.
// did — напоминание, по которому нажали «Выполнено»: одно дело сегодня вычитается один раз.
async function badge(did) {
  try {
    const nav = self.navigator; if (!nav || !nav.setAppBadge) return;
    const box = await caches.open('wa-badge'), r = await box.match('./badge.json'); if (!r) return;
    const t = await r.json(), d = new Date(), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const m = /^(?:sched|event|task|habit):.+@(\d{4}-\d{2}-\d{2})T/.exec(did || ''), own = m && m[0] + m[1];
    if (m && t.n[m[1]] > 0 && !t.done.includes(own)) { t.n[m[1]]--; t.done.push(own); await box.put('./badge.json', new Response(JSON.stringify(t))); }
    await (t.n[k] > 0 ? nav.setAppBadge(t.n[k]) : nav.clearAppBadge());
  } catch (x) { /* нет разрешения или хранилища */ }
}

// Push с сервера напоминаний (server/): показать уведомление, даже если приложение закрыто.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Напоминание', body: e.data ? e.data.text() : '' }; }
  const f = freshen(d.id, d.title, d.body || '');
  const data = { id: d.id || 'push:' + Date.now(), server: d.server || '', device: d.device || '', title: f.title || 'Напоминание', body: f.body || '' };
  e.waitUntil(closeSame(data.id).then(() => Promise.all([self.registration.showNotification(data.title, NOTE(data.body, data)), logEv(data.id, data.title, 'push'), badge()])));
});

// Нажатие на уведомление или его кнопки: «Выполнено», «Отложить», «Понятно».
// Любая реакция останавливает повторы на сервере. Если приложение открыто — решение передаётся ему.
self.addEventListener('notificationclick', e => {
  const n = e.notification, action = e.action || 'open', d = n.data || {}, id = d.id;
  n.close();
  e.waitUntil((async () => {
    if (action !== 'snooze') await stopRepeat(d);
    const L = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), c = L[0];
    if (c) { c.postMessage({ type: 'alarm', action, id, title: d.title }); if (action === 'open' && c.focus) return c.focus(); return; }
    await logEv(id, d.title, action === 'open' ? 'open' : action);
    if (action === 'done') { await idbPut('actions', 'done', id); await markHandled(id); await badge(id); return; }
    if (action === 'off') return markHandled(id);
    if (action === 'snooze') {
      await markHandled(id);
      if (d.server && d.device) try { await fetch(d.server + '/snooze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: d.device, id, title: d.title, body: d.body, at: Date.now() + 10 * 60e3 }) }); } catch (x) {}
      return;
    }
    await markHandled(id);
    if (self.clients.openWindow) return self.clients.openWindow(isSummary(id) ? './?go=home' : './');
  })());
});
// Уведомление смахнули — считаем напоминание выключенным в приложении (повторы с сервера продолжатся).
self.addEventListener('notificationclose', e => { const d = e.notification.data || {}; e.waitUntil(markHandled(d.id)); });
