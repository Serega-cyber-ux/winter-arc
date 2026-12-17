// Перенос не поднимает процент дня: перенесённые с сегодняшнего (и прошлого) дня дела остаются в его итоге
// как невыполненные. Отмена переноса возвращает всё назад. Перенос между будущими днями на проценты не влияет.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
// Часы — на 22:00 сегодняшнего дня: дела сегодня (до 15:30) уже прошли, как вечером. Иначе ночью тест падал:
// дела, время которых не наступило, по правилу не переносятся.
{ const d = new Date(); d.setHours(22, 0, 0, 0); mock.timers.enable({ apis: ['Date'], now: d }); }
await import('./dom.js');
const { fresh, dayKey } = await import('./helpers.js');
const { S, save, dayLog } = await import('../js/store.js');
const { dayProgress, streak } = await import('../js/schedule.js');
const { UI, ACTIONS } = await import('../js/ui.js');
await import('../js/forms.js'); await import('../js/planning.js');
UI.render = () => {};

const T = dayKey(0), TM = dayKey(1), TM2 = dayKey(2);
const ev = (i, date) => ({ id: 'e' + i, title: 'Дело ' + i, cat: 'other', type: 'activity', date, start: `1${i}:00`, end: `1${i}:30`, note: '', remind: null, important: false });
const task = (i, date) => ({ id: 't' + i, title: 'Задача ' + i, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: date ? { date, start: `0${i}:00` } : null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0 });
const pq = k => { const q = dayProgress(k); return [q.done, q.total]; };
// 10 дел сегодня: 5 разовых (выполнены) и 5 задач (не выполнены).
function day10() {
  const c = fresh(); c.settings.notify.evening = '00:00'; // вечер уже наступил — карточка «Не сделано» доступна
  for (let i = 1; i <= 5; i++) { c.events.push(ev(i, T)); dayLog(T, true).s['e' + i] = 1; c.tasks.push(task(i, T)); }
  save();
  return c;
}

test('«Всё на завтра»: было 5 из 10 — и осталось 5 из 10, серия не появляется', () => {
  day10();
  assert.deepEqual(pq(T), [5, 10]);
  ACTIONS.carry({ dataset: { v: 'tomorrow' } });
  assert.equal(S.cfg.tasks.filter(t => t.plan.date === TM).length, 5, 'задачи перенесены');
  assert.deepEqual(pq(T), [5, 10], 'перенесённые остаются в итоге сегодняшнего дня невыполненными');
  assert.equal(streak(), 0);
  assert.deepEqual(pq(TM), [0, 5], 'в новом дне каждая задача — один раз');
});
test('отмена переноса возвращает всё назад', () => {
  day10();
  ACTIONS.carry({ dataset: { v: 'tomorrow' } });
  ACTIONS['carry-undo']();
  assert.deepEqual(pq(T), [5, 10]);
  assert.deepEqual(pq(TM), [0, 0]);
  assert.deepEqual(Object.keys(dayLog(T).mv || {}), []);
});
test('«Снять с плана» и ручная смена даты в форме тоже не поднимают процент', () => {
  const c = day10();
  c.tasks[0].plan = null; save();                                  // снять с плана
  c.tasks[1].plan = { date: TM, start: '09:00' }; save();          // сменить дату вручную
  assert.deepEqual(pq(T), [5, 10]);
  c.tasks[1].plan = { date: T, start: '09:00' }; save();           // вернули на сегодня — считается один раз
  assert.deepEqual(pq(T), [5, 10]);
  assert.equal(dayItems_count(T, 't2'), 1);
});
test('перенос между будущими днями на проценты не влияет', () => {
  const c = fresh(); c.tasks.push(task(1, TM)); save();
  c.tasks[0].plan = { date: TM2, start: '09:00' }; save();
  assert.deepEqual(pq(TM), [0, 0]);
  assert.deepEqual(pq(TM2), [0, 1]);
});
test('«В свободные окна» — то же правило', () => {
  day10();
  ACTIONS.carry({ dataset: { v: 'slots' } });
  assert.deepEqual(pq(T), [5, 10]);
});
const { dayItems } = await import('../js/schedule.js');
function dayItems_count(k, id) { return dayItems(k).filter(it => it.id === id).length; }
