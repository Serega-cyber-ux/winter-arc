import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import './dom.js';
const { S, normalize } = await import('../js/store.js');
const B = await import('../js/badge.js'), SC = await import('../js/schedule.js'), { setTrip } = await import('../js/trip.js');
const { fresh, dayKey, ALL, sched, since } = await import('./helpers.js');
const T = dayKey(0), task = (id, k, x = {}) => ({ id, title: id, priority: 2, duration: 30, due: '', done: false, plan: k ? { date: k, start: '' } : null, cat: 'other', goalId: '', ...x });
const setup = () => { const c = since(fresh(), 0); c.schedule = [sched('Работа', '09:00', '10:00'), sched('Сон', '11:00', '12:00', { type: 'rest' })]; c.habits = [{ id: 'h', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false }]; c.tasks = [task('a', T), task('b', T, { done: true, doneAt: Date.now() }), task('c', null)]; return c; };

test('осталось сегодня: дела, задачи и привычки без сделанных, пропущенных и отдыха', () => {
  const c = setup(); assert.equal(B.leftOn(T), 3); SC.setDayOff(T, 'rest'); assert.equal(B.leftOn(T), 0); SC.setDayOff(T, '');
  const id = c.schedule[0].id; c.log[T] = { s: { [id]: 2 }, h: { h: 1 } }; assert.equal(B.leftOn(T), 1, 'пропущенное и сделанное не считаются'); c.tasks[0].done = true; c.tasks[0].doneAt = Date.now(); assert.equal(B.leftOn(T), 0);
});
test('перенесённая задача не остаётся в числе; отпуск — ноль', () => { const c = setup(); c.tasks[0].plan.date = dayKey(1); assert.equal(B.leftOn(T), 2); assert.equal(B.leftOn(dayKey(1)), 3); setTrip(null, dayKey(1), dayKey(3)); assert.equal(B.leftOn(dayKey(1)), 0); });
test('счёт для service worker: 14 дней, только числа; выключено — пусто', () => {
  const c = setup(), t = B.badgeTable(); assert.equal(Object.keys(t.n).length, 14); assert.ok(Object.values(t.n).every(Number.isInteger)); assert.doesNotMatch(JSON.stringify(t), /Работа|Вода/);
  c.settings.notify.badge = false; assert.deepEqual(B.badgeTable().n, {}); assert.equal(normalize(JSON.parse(JSON.stringify(c))).settings.notify.badge, false); delete c.settings.notify.badge; assert.equal(normalize(c).settings.notify.badge, true);
});

function sw(table) {
  const H = {}, set = [], box = { v: table && JSON.stringify(table) };
  const self = { navigator: { setAppBadge: async n => { set.push(n); }, clearAppBadge: async () => { set.push(0); } }, addEventListener: (n, f) => { H[n] = f; }, registration: { showNotification: async () => {}, getNotifications: async () => [] }, clients: { matchAll: async () => [] }, location: { href: 'https://a.b/', origin: 'https://a.b' } };
  const ctx = { self, location: self.location, indexedDB: { open: () => { throw new Error('no'); } }, caches: { open: async () => ({ match: async () => box.v && { json: async () => JSON.parse(box.v) }, put: async (u, r) => { box.v = r.s; } }) }, Response: class { constructor(s) { this.s = s; } }, fetch: async () => ({}), URL, Promise, JSON, Math, String, Date, setTimeout, clearTimeout };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), ctx);
  const run = async (n, e) => { let p; H[n]({ ...e, waitUntil: x => { p = x; } }); await p; return set.at(-1); };
  return { set, push: () => run('push', { data: { json: () => ({ id: 'x', title: 'x' }) } }), done: id => run('notificationclick', { action: 'done', notification: { close() {}, data: { id } } }) };
}
test('приложение закрыто: число ставится по сегодняшнему дню, когда приходит push', async () => {
  assert.equal(await sw({ n: { [dayKey(-1)]: 9, [T]: 4 }, done: [] }).push(), 4); assert.equal(await sw({ n: { [T]: 0 }, done: [] }).push(), 0); assert.equal(await sw({ n: { [dayKey(-1)]: 9 }, done: [] }).push(), 0, 'счёта на сегодня нет — старое число убираем'); assert.equal(await sw(null).push(), undefined);
});
test('«Выполнено» в уведомлении уменьшает число один раз', async () => { const w = sw({ n: { [T]: 4 }, done: [] }); assert.equal(await w.done(`task:a@${T}T10:00-10`), 3); assert.equal(await w.done(`task:a@${T}T10:00-5`), 3); assert.equal(await w.done(`due:a@${T}-0`), 3); assert.equal(await w.done(`habit:h@${T}T20:00`), 2); });
