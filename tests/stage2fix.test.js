// Этап 2: «Далее», общая серия, задачи без даты, «Не сделано» без будущих дел, «осталось дней».
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, dayKey, since } = await import('./helpers.js');
const { dayLog } = await import('../js/store.js');
const S_ = await import('../js/schedule.js');
const P = await import('../js/progress.js');
const { carryItems } = await import('../js/planning.js');
const { today } = await import('../js/util.js');

const T = dayKey(0);
const ev = (id, start, extra = {}) => ({ id, title: 'Дело ' + id, cat: 'other', type: 'activity', date: T, start, end: '', note: '', remind: null, important: false, ...extra });
const task = (id, extra = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, ...extra });

test('4. «Далее» пропускает выполненные и пропущенные дела', () => {
  const c = fresh(); c.events.push(ev('a', '15:00'), ev('b', '16:00'), ev('c', '17:00'));
  const now = 14 * 60;
  assert.equal(S_.nextItem(T, now).id, 'a');
  dayLog(T, true).s.a = 1; dayLog(T, true).s.b = 2;
  assert.equal(S_.nextItem(T, now).id, 'c');
});
test('5. серия на главной и в «Сезоне» — один расчёт: день, где выполнены только задачи, — это 1', () => {
  const c = fresh(); c.settings.season = { start: T, end: dayKey(89) };
  c.tasks.push(task('t', { plan: { date: T, start: '09:00' }, done: true, doneAt: Date.now() }));
  assert.equal(S_.streak(), 1);
  assert.equal(P.season().best, 1);
});
test('6. задача без даты, выполненная сегодня, — в прогрессе дня один раз; невыполненные без даты не снижают', () => {
  const c = fresh(); c.events.push(ev('a', '09:00')); dayLog(T, true).s.a = 1;
  c.tasks.push(task('u1'), task('u2'));
  assert.deepEqual([S_.dayProgress(T).done, S_.dayProgress(T).total], [1, 1]);
  c.tasks[0].done = true; c.tasks[0].doneAt = Date.now();
  assert.deepEqual([S_.dayProgress(T).done, S_.dayProgress(T).total], [2, 2]);
  assert.deepEqual([S_.dayProgress(dayKey(-1)).total], [0], 'в другие дни её нет');
});
test('7. «Не сделано» не показывает дела, время которых ещё не наступило', () => {
  const c = fresh(); c.settings.notify.evening = '19:00';
  c.events.push(ev('early', '10:00'), ev('late', '21:30'), ev('allday', ''));
  const now = new Date(today()); now.setHours(19, 30);
  const ids = carryItems(now).events.map(e => e.id);
  assert.deepEqual(ids.sort(), ['allday', 'early']);
});
test('8. «Осталось дней» на главной и в «Сезоне» совпадает', () => {
  const c = fresh(); c.settings.season = { start: dayKey(-1), end: dayKey(88) };
  assert.equal(S_.seasonInfo().left, P.season().left);
  assert.equal(S_.seasonInfo().pass, P.season().passed + 1);
});
