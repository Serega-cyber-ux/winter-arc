// «Статистика»: дни до начала пользования — «нет данных», а не 0%; в категориях их нет.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, dayKey, sched } = await import('./helpers.js');
const { dayLog } = await import('../js/store.js');
const { freezePast } = await import('../js/schedule.js');
const V = await import('../js/views.js');
const { addDays, today } = await import('../js/util.js');

test('график «По дням»: до начала — «нет данных»; выполнение за период — 83%', () => {
  const c = fresh(); c.meta.created = +addDays(today(), 0); c.settings.season = { start: dayKey(-30), end: dayKey(60) };
  for (let i = 1; i <= 6; i++) c.schedule.push(sched('Дело' + i, `0${i}:00`, `0${i}:30`, { cat: 'sport' }));
  const lg = dayLog(dayKey(0), true); for (let i = 1; i <= 5; i++) lg.s['s_Дело' + i] = 1;
  freezePast();
  const html = V.viewStats();
  assert.match(html, /<b>83%<\/b><span>Выполнение за период/);
  assert.equal((html.match(/нет данных/g) || []).length >= 29, true, '29 дней до начала подписаны «нет данных»');
  assert.match(html, /<b>83%<\/b><\/div>/, 'категория «Спорт» — 83%, а не меньше из-за дней до начала');
});
