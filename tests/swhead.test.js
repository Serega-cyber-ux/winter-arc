// Push показывает service worker (sw.js): «через сколько» в заголовке считается в момент показа —
// отложенное или повторённое уведомление не пишет «Через 10 минут», когда дело уже идёт.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function loadSW(now) {
  const H = {}, shown = [];
  const self = { addEventListener: (n, f) => { H[n] = f; }, registration: { showNotification: (t, o) => { shown.push({ t, o }); return Promise.resolve(); } }, clients: { matchAll: async () => [] }, location: { origin: 'x' } };
  const ctx = { self, location: self.location, indexedDB: { open: () => { throw new Error('no idb'); } }, caches: {}, fetch: async () => ({}), URL, Promise, JSON, Math, String, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }, console };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), ctx);
  const push = async d => { let p; H.push({ data: { json: () => d }, waitUntil: x => { p = x; } }); await p; return shown.at(-1).t; };
  return push;
}
const at = (k, hm, dm = 0) => { const [h, m] = hm.split(':').map(Number); const d = new Date(k + 'T00:00:00'); d.setHours(h, m + dm, 0, 0); return d.getTime(); };
const K = '2026-12-17';

test('push вовремя: заголовок как пришёл с сервера', async () => {
  const push = loadSW(at(K, '19:00', -10));
  assert.equal(await push({ id: `sched:s1@${K}T19:00-10`, title: 'Через 10 минут: Тренировка', body: '19:00' }), 'Через 10 минут: Тренировка');
});
test('отложенный или повторённый push: «через сколько» пересчитывается на момент показа', async () => {
  assert.equal(await loadSW(at(K, '19:00'))({ id: `sched:s1@${K}T19:00-10`, title: 'Через 10 минут: Тренировка' }), 'Сейчас: Тренировка');
  assert.equal(await loadSW(at(K, '19:00', 7))({ id: `task:t1@${K}T19:00-10`, title: 'Через 10 минут: Отчёт' }), 'Началось 7 мин назад: Отчёт');
  assert.equal(await loadSW(at(K, '19:00', -3))({ id: `event:e1@${K}T19:00-30`, title: 'Через 30 минут: Врач' }), 'Через 3 минуты: Врач');
  assert.equal(await loadSW(at(K, '19:00', -90))({ id: `event:e1@${K}T19:00-120`, title: 'Через 2 часа: Врач' }), 'Через 1 ч 30 мин: Врач');
});
test('привычки, сводки, проверка — без изменений', async () => {
  const push = loadSW(at(K, '08:00'));
  assert.equal(await push({ id: `habit:h1@${K}T07:00`, title: 'Пора: Зарядка' }), 'Пора: Зарядка');
  assert.equal(await push({ id: `morning@${K}`, title: 'План на сегодня' }), 'План на сегодня');
  assert.equal(await push({ id: 'test:push', title: 'Проверка push WINTER ARC' }), 'Проверка push WINTER ARC');
});
