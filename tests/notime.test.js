// Задача без времени не пропадает: приложение спрашивает, а расписание её показывает.
import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S } = await import('../js/store.js'), { UI } = await import('../js/ui.js'), { viewSchedule } = await import('../js/views.js'), { weekStart, today } = await import('../js/util.js');
const { fresh, dayKey, sched } = await import('./helpers.js'), { setFeature } = await import('../js/features.js');
const task = (id, title, plan, o = {}) => ({ id, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan, done: false, doneAt: 0, remind: null, sub: [], spent: 0, next: '', ...o });
const box = () => { const h = viewSchedule(), i = h.indexOf('id="no-time"'); return i < 0 ? '' : h.slice(i, h.indexOf('id="no-time-end"', i)); };
UI.render = () => {};

test('расписание показывает дела без времени: задачи, разовые и регулярные', () => {
  const c = fresh(); UI.weekOf = weekStart(today()); assert.equal(box(), '', 'нечего показывать — нет блока');
  c.tasks = [task('a', 'Купить хлеб', { date: dayKey(0), start: '' }), task('b', 'Купить <b>лампу', null), task('c', 'Со временем', { date: dayKey(0), start: '10:00' }), task('d', 'Сделанная', null, { done: true, doneAt: 1 })];
  c.events = [{ id: 'e', title: 'День рождения', cat: 'other', type: 'activity', date: dayKey(0), start: '', end: '', note: '' }]; c.schedule = [sched('Витамины', '', '')];
  const h = box(); for (const t of ['Купить хлеб', 'Купить &lt;b&gt;лампу', 'День рождения', 'Витамины']) assert.equal(h.split(t).length > 1, true, t);
  assert.doesNotMatch(h, /Со временем|Сделанная/); assert.equal(h.split('data-v="s_Витамины"').length, 2, 'регулярное — одной строкой'); assert.match(h, /без дня/); assert.match(h, /сегодня/);
});
test('другая неделя: дела без дня видны, дела этой недели — нет; функция «Задачи» убрана — их нет', () => {
  const c = fresh(); c.tasks = [task('a', 'Купить хлеб', { date: dayKey(0), start: '' }), task('b', 'Купить лампу', null)]; UI.weekOf = weekStart(new Date(Date.now() + 14 * 864e5)); const h = box(); assert.match(h, /лампу/); assert.doesNotMatch(h, /хлеб/);
  setFeature('tasks', false); assert.equal(box(), ''); UI.weekOf = weekStart(today());
});
test('много дел — первые пять и кнопка «Ещё»', () => { const c = fresh(); c.tasks = Array.from({ length: 8 }, (_, i) => task('t' + i, 'Дело ' + i, null)); assert.equal(box().split('data-a="edit-item"').length - 1, 5); assert.match(box(), /Ещё 3/); UI.ntAll = true; assert.equal(box().split('data-a="edit-item"').length - 1, 8); UI.ntAll = false; });
