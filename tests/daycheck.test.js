// «Отметить день», «Сейчас / Далее», срочные задачи, быстрые кнопки трекеров, сравнение в статистике.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { dayLog, S } = await import('../js/store.js');
const { UI } = await import('../js/ui.js');
const D = await import('../js/daycheck.js');
const V = await import('../js/views.js');
const { trackerSteps } = await import('../js/progress.js');
const { setDayOff } = await import('../js/schedule.js');
const { setFeature } = await import('../js/features.js');

const T = dayKey(0), Y = dayKey(-1);
const at = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
const task = (id, extra = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, ...extra });
const habit = (id, x = {}) => ({ id, title: 'Привычка ' + id, cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', ...x });
const ids = r => r.items.map(x => x.id);

test('сейчас: дело без конца идёт полчаса, а не весь день; выполненное «сейчас» не показывается', () => {
  const c = fresh(); c.schedule.push(sched('Подъём', '07:30', ''), sched('Бег', '18:00', '19:00'), sched('Ужин', '20:00', ''));
  assert.equal(D.nowNext(at(7, 45)).cur.title, 'Подъём');
  assert.equal(D.nowNext(at(17, 20)).cur, null); assert.equal(D.nowNext(at(17, 20)).next.title, 'Бег');
  const r = D.nowNext(at(18, 20)); assert.equal(r.cur.title, 'Бег'); assert.equal(r.next.title, 'Ужин');
  dayLog(T, true).s['s_Бег'] = 1; assert.equal(D.nowNext(at(18, 20)).cur, null);
});

test('сейчас: дело через полночь продолжается и после полуночи', () => {
  const c = since(fresh(), -3); c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  assert.equal(D.nowNext(at(23, 30)).cur.title, 'Сон');
  assert.equal(D.nowNext(at(2)).cur.title, 'Сон'); assert.equal(D.nowNext(at(8)).cur, null);
});

test('отметить день: только закончившиеся и неотмеченные дела; занятость не спрашивается', () => {
  const c = fresh(); c.schedule.push(sched('А', '08:00', '09:00'), sched('Б', '10:00', '11:00'), sched('Школа', '12:00', '13:00', { type: 'busy' }), sched('В', '21:00', '22:00'));
  dayLog(T, true).s['s_Б'] = 2;
  assert.deepEqual(ids(D.toCheck(T, at(15))), ['s_А']);
  assert.deepEqual(ids(D.toCheck(T, at(8, 30))), [], 'дело ещё идёт');
});

test('отметить день: привычки и дела без времени — только вечером', () => {
  const c = fresh(); c.habits.push(habit('h1')); c.events.push({ id: 'e', title: 'Без времени', cat: 'other', type: 'activity', date: T, start: '', end: '', note: '', remind: null, important: false });
  assert.equal(D.toCheck(T, at(12)).items.length + D.toCheck(T, at(12)).habits.length, 0);
  const r = D.toCheck(T, at(22)); assert.deepEqual(ids(r), ['e']); assert.deepEqual(r.habits.map(h => h.id), ['h1']);
});

test('отметить день: вчера — до 14:00; день отдыха и дни до начала пользования не спрашиваются', () => {
  const c = since(fresh(), -3); c.schedule.push(sched('А', '08:00', '09:00'));
  assert.equal(D.checkDays(at(9, 30)).map(x => x.k).join(), [Y, T].join());
  assert.equal(D.checkDays(at(15)).map(x => x.k).join(), T);
  setDayOff(Y, 'rest'); assert.equal(D.checkDays(at(9, 30)).map(x => x.k).join(), T);
  setDayOff(Y, ''); c.hist.start = T; assert.equal(D.checkDays(at(9, 30)).map(x => x.k).join(), T);
});

test('отметить день: «Всё остальное сделано» ставит ✓ только неотмеченным, ✕ не трогает; функцию можно убрать', () => {
  const c = fresh(); c.schedule.push(sched('А', '00:00', '00:01'), sched('Б', '00:01', '00:02'));
  c.habits.push(habit('h1')); c.tasks.push(task('t', { plan: { date: T, start: '00:00' }, duration: 1 }));
  const r = D.toCheck(T, at(23, 30)); assert.equal(r.items.length + r.habits.length, 4);
  D.mark(T, 'sched', 's_А', 2); D.markRest(T, [...r.items.map(i => [i.kind, i.id]), ['habit', 'h1']]);
  assert.deepEqual(dayLog(T).s, { 's_А': 2, 's_Б': 1 }); assert.equal(dayLog(T).h.h1, 1); assert.equal(c.tasks[0].done, true);
  D.mark(T, 'sched', 's_А', 2); assert.equal(dayLog(T).s['s_А'], undefined, 'повторное нажатие снимает отметку');
  delete dayLog(T).s['s_Б']; assert.match(D.checkCard(at(23, 30)), /Отметить/); setFeature('h-check', false); assert.equal(D.checkCard(at(23, 30)), '');
});

test('задачи без плана: сначала срочные по сроку, потом по приоритету; срок — словами; «На сегодня»', async () => {
  const c = fresh(); c.tasks.push(task('p1', { priority: 1 }), task('old', { due: dayKey(-2), priority: 3 }), task('tm', { due: dayKey(1), priority: 3 }), task('far', { due: dayKey(20) }));
  const h = V.viewTasks(), pos = id => h.indexOf('Задача ' + id);
  assert.ok(pos('old') < pos('tm') && pos('tm') < pos('p1') && pos('p1') < pos('far'));
  assert.match(h, /просрочено 2 дня/); assert.match(h, /срок завтра/);
  const { ACTIONS } = await import('../js/ui.js'); await import('../js/forms.js');
  ACTIONS['plan-today']({ dataset: { v: 'old' } }); assert.deepEqual(c.tasks[1].plan, { date: T, start: '' });
});

test('трекеры: шаг кнопок — от цели; тело (вес, рост) и «меньше — лучше» без кнопок; сумма без хвостов', async () => {
  fresh(); const by = id => S.cfg.trackers.find(t => t.id === id);
  assert.deepEqual(trackerSteps(by('water')), [0.25, 0.5]); assert.deepEqual(trackerSteps(by('steps')), [1000, 2000]);
  assert.deepEqual(trackerSteps(by('pushups')), [10, 20]); assert.deepEqual(trackerSteps(by('weight')), []);
  assert.deepEqual(trackerSteps({ id: 'x', goal: 3, dir: 'down' }), []);
  const { ACTIONS } = await import('../js/ui.js'); await import('../js/progressui.js');
  dayLog(T, true).t = { water: 0.1 }; ACTIONS['t-add']({ dataset: { v: 'water', n: '0.2', d: T } });
  assert.equal(dayLog(T).t.water, 0.3);
});

test('статистика: видно, сколько было за прошлый такой же период; если данных мало — не показывается', () => {
  const c = since(fresh(), -14); c.schedule.push(sched('А', '08:00', '09:00'));
  for (let i = 0; i < 14; i++) if (i < 7 || i < 10) dayLog(dayKey(-i), true).s['s_А'] = 1;
  UI.statN = 7; assert.match(V.viewStats(), /было 43%/);
  c.hist.start = dayKey(-7); assert.doesNotMatch(V.viewStats(), /было \d/); UI.statN = 30;
});
