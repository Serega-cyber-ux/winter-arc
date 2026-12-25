// Уведомление о деле захватывает: в заголовке само дело с эмодзи (его не обрезает «Через 5 минут: …»),
// ниже — когда, что дальше (без двойного времени), серия и прогресс дня. Повторы и новые напоминания о том же деле
// заменяют прежнее уведомление, а не копятся пачкой.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
await import('./dom.js');
const { pushTitle, pushText } = await import('../js/remind.js');

const NOW = new Date(2027, 0, 13, 21, 55).getTime();
const r = (left, extra = {}) => ({ id: `sched:s1@2027-01-13T22:00-${left}`, kind: 'sched', k: '2027-01-13', title: 'Планирование дня', start: '22:00', end: '22:30', cat: 'Дисциплина', startTs: NOW + left * 60e3, at: NOW, remind: left, next: { title: 'Отбой в 22:30', start: '22:30' }, ...extra });

test('заголовок — само дело с эмодзи по времени: скоро ⏰, пора 🔥, уже идёт ⚠️', () => {
  assert.equal(pushTitle(r(5)), '⏰ Планирование дня');
  assert.equal(pushTitle(r(0)), '🔥 Планирование дня');
  assert.equal(pushTitle(r(-7)), '⚠️ Планирование дня');
  assert.equal(pushTitle({ kind: 'habit', title: 'Зарядка' }), '💪 Пора: Зарядка');
  assert.equal(pushTitle({ kind: 'due', title: 'Отчёт' }), '📌 Срок задачи: Отчёт');
  assert.equal(pushTitle({ kind: 'evening', title: 'Итог дня' }), 'Итог дня', 'сводки — как были');
});

test('текст: когда, что дальше без двойного времени, серия и прогресс дня', () => {
  const P = { streak: 9, done: 6, total: 9, k: '2027-01-13' };
  assert.equal(pushText(r(5), NOW, P), 'Через 5 минут, в 22:00 · Дисциплина\nДальше: Отбой в 22:30\n🔥 Серия 9 дней · сегодня 6 из 9');
  assert.equal(pushText(r(0), NOW, P), 'Пора! Начинается сейчас · до 22:30 · Дисциплина\nДальше: Отбой в 22:30\n🔥 Серия 9 дней · сегодня 6 из 9');
  assert.equal(pushText(r(-7, { end: '' }), NOW, P), 'Идёт уже 7 мин · Дисциплина\nДальше: Отбой в 22:30\n🔥 Серия 9 дней · сегодня 6 из 9');
  // у следующего дела время не в названии — дописывается один раз
  assert.match(pushText(r(5, { next: { title: 'Ужин', start: '22:30' } }), NOW, P), /\nДальше: Ужин в 22:30\n/);
  // серия меньше 2 дней не показывается; прогресс — только для сегодняшнего дня
  assert.equal(pushText(r(5, { next: null }), NOW, { streak: 1, done: 2, total: 5, k: '2027-01-13' }), 'Через 5 минут, в 22:00 · Дисциплина\nСегодня 2 из 5');
  assert.equal(pushText(r(5, { next: null, k: '2027-01-14' }), NOW, { streak: 0, done: 2, total: 5, k: '2027-01-13' }), 'Через 5 минут, в 22:00 · Дисциплина');
  assert.equal(pushText(r(1440, { next: null }), NOW, null), 'Завтра в 22:00 · Дисциплина');
});

test('push с сервера: прогресс дня и серия уже в тексте; старый заголовок не обрезает дело', async () => {
  const { fresh, sched } = await import('./helpers.js');
  const { pushPayload } = await import('../js/push.js');
  const c = fresh(); c.hist.start = '2027-01-01';
  c.schedule.push(sched('Планирование дня', '22:00', '22:30', { remind: [5] }), sched('Отбой в 22:30', '22:30', '', { remind: [] }));
  const e = pushPayload(new Date(2027, 0, 13, 12).getTime(), []).find(x => x.id.includes('2027-01-13T22:00'));
  assert.equal(e.title, '⏰ Планирование дня');
  assert.match(e.body, /^Через 5 минут, в 22:00 · .+\nДальше: Отбой в 22:30\nСегодня 0 из \d+$/);
});

function loadSW(now) {
  const H = {}, shown = [], open = [];
  const self = { addEventListener: (n, f) => { H[n] = f; }, clients: { matchAll: async () => [] }, location: { origin: 'x' },
    registration: { showNotification: (t, o) => { shown.push({ t, o }); open.push({ title: t, tag: o.tag, data: o.data, close() { open.splice(open.indexOf(this), 1); } }); return Promise.resolve(); },
      getNotifications: async () => open.slice() } };
  const ctx = { self, location: self.location, indexedDB: { open: () => { throw new Error('no idb'); } }, caches: {}, fetch: async () => ({}), URL, Promise, JSON, Math, String, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }, console };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), ctx);
  const push = async d => { let p; H.push({ data: { json: () => d }, waitUntil: x => { p = x; } }); await p; return shown.at(-1); };
  return { push, open };
}
const T = (hm, dm = 0) => { const [h, m] = hm.split(':').map(Number); return new Date(2027, 0, 13, h, m + dm).getTime(); };

test('SW: повтор или отложенное — эмодзи и первая строка пересчитываются на момент показа', async () => {
  const d = { id: 'sched:s1@2027-01-13T22:00-5', title: '⏰ Планирование дня', body: 'Через 5 минут, в 22:00 · Дисциплина\nДальше: Отбой в 22:30 · повтор 2' };
  const a = await loadSW(T('22:00')).push(d);
  assert.equal(a.t, '🔥 Планирование дня');
  assert.equal(a.o.body, 'Пора! Начинается сейчас · Дисциплина\nДальше: Отбой в 22:30 · повтор 2');
  const b = await loadSW(T('22:00', 4)).push(d);
  assert.equal(b.t, '⚠️ Планирование дня'); assert.match(b.o.body, /^Идёт уже 4 мин · Дисциплина\n/);
  const c = await loadSW(T('22:00', -3)).push(d);
  assert.equal(c.t, '⏰ Планирование дня'); assert.match(c.o.body, /^Через 3 минуты, в 22:00 · Дисциплина\n/);
});

test('SW: новое уведомление о том же деле убирает прежние (не копятся «повтор 1, 2, 3»); другие дела не трогает', async () => {
  const sw = loadSW(T('21:53'));
  await sw.push({ id: 'sched:s1@2027-01-13T22:00-7', title: '⏰ Планирование дня', body: 'x' });
  await sw.push({ id: 'evening@2027-01-13', title: 'Итог дня', body: 'y' });
  await sw.push({ id: 'sched:s1@2027-01-13T22:00-5', title: '⏰ Планирование дня', body: 'x' });
  await sw.push({ id: 'sched:s1@2027-01-13T22:00-5', title: '⏰ Планирование дня', body: 'x · повтор 1' });
  assert.deepEqual(sw.open.map(n => n.tag), ['evening@2027-01-13', 'sched:s1@2027-01-13T22:00-5']);
});
