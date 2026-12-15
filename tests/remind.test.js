import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, sched } from './helpers.js';
import { S, normalize, emptyConfig, FORMAT } from '../js/store.js';
import { remindersBetween, dueReminders, normRemind, remindLabel, GRACE } from '../js/remind.js';
import { key } from '../js/util.js';

// Фиксированное «сейчас»: среда, 13 января 2027, 09:00 по местному времени.
const at = (h, m = 0, d = 13) => new Date(2027, 0, d, h, m).getTime();
const K = key(new Date(2027, 0, 13));
const empty = () => ({ fired: {}, snooze: [] });
const task = extra => ({ id: 't1', title: 'Отчёт', cat: 'work', priority: 2, duration: 30, due: '', goalId: '', plan: { date: K, start: '14:00' }, done: false, doneAt: 0, remind: 0, ...extra });

test('normRemind: допустимые значения и мусор', () => {
  assert.deepEqual(normRemind(0), [0]); assert.deepEqual(normRemind('10'), [10]); assert.deepEqual(normRemind(1440), [1440]);
  assert.equal(normRemind(''), null); assert.equal(normRemind(null), null); assert.equal(normRemind(-5), null);
  assert.equal(normRemind(2000), null); assert.equal(normRemind(7.5), null); assert.equal(normRemind(true), null); assert.equal(normRemind('abc'), null);
  // список: без повторов, от раннего к позднему, мусор отбрасывается, не больше 5
  assert.deepEqual(normRemind([0, 60, '10', 60, 'x', -1]), [60, 10, 0]);
  assert.deepEqual(normRemind([0, 5, 10, 15, 30, 60, 120]), [120, 60, 30, 15, 10]);
  assert.equal(normRemind([]), null); assert.equal(normRemind(['x']), null);
});

test('remindLabel', () => {
  assert.equal(remindLabel(0), 'в начале'); assert.equal(remindLabel(10), 'за 10 мин'); assert.equal(remindLabel(60), 'за 1 ч'); assert.equal(remindLabel(1440), 'за сутки');
  assert.equal(remindLabel([0, 60, 10]), 'за 1 ч, за 10 мин, в начале'); assert.equal(remindLabel(null), '');
});

test('напоминание «за 10 минут» звенит ровно в 09:00 для дела в 09:10, не раньше', () => {
  fresh().schedule.push(sched('Тренировка', '09:10', '10:00', { remind: 10 }));
  assert.equal(dueReminders(at(8, 59), empty()).length, 0);
  const d = dueReminders(at(9, 0), empty());
  assert.equal(d.length, 1);
  assert.equal(d[0].title, 'Тренировка'); assert.equal(d[0].at, at(9, 0)); assert.equal(d[0].startTs, at(9, 10));
});

test('без напоминания или без времени — не звенит', () => {
  const c = fresh();
  c.schedule.push(sched('Без напоминания', '09:00', '10:00', { remind: null }));
  c.schedule.push(sched('Весь день', '', '', { remind: 0 }));
  assert.equal(dueReminders(at(9, 0), empty()).length, 0);
});

test('выключенное напоминание больше не звенит', () => {
  fresh().schedule.push(sched('Встреча', '09:00', '', { remind: 0 }));
  const [r] = dueReminders(at(9, 0), empty());
  assert.equal(dueReminders(at(9, 1), { fired: { [r.id]: at(9, 1) }, snooze: [] }).length, 0);
});

test('отложенное напоминание молчит до нового времени и звенит после', () => {
  fresh().schedule.push(sched('Встреча', '09:00', '', { remind: 0 }));
  const [r] = dueReminders(at(9, 0), empty());
  const st = { fired: {}, snooze: [{ ...r, at: at(9, 10) }] };
  assert.equal(dueReminders(at(9, 5), st).length, 0);
  const d = dueReminders(at(9, 10), st);
  assert.equal(d.length, 1); assert.equal(d[0].id, r.id);
});

test('если приложение было закрыто, напоминание показывается ещё 2 часа, потом нет', () => {
  fresh().schedule.push(sched('Встреча', '09:00', '', { remind: 0 }));
  assert.equal(dueReminders(at(9, 0) + GRACE - 60e3, empty()).length, 1);
  assert.equal(dueReminders(at(9, 0) + GRACE + 60e3, empty()).length, 0);
});

test('выполненное или пропущенное дело и выполненная задача не напоминают', () => {
  const c = fresh();
  c.schedule.push(sched('Зарядка', '09:00', '', { remind: 0 }));
  c.log[K] = { s: { s_Зарядка: 1 }, h: {} };
  assert.equal(dueReminders(at(9, 0), empty()).length, 0);
  c.log[K].s.s_Зарядка = 2;
  assert.equal(dueReminders(at(9, 0), empty()).length, 0);
  c.tasks.push(task({ plan: { date: K, start: '09:00' }, done: true }));
  assert.equal(dueReminders(at(9, 0), empty()).length, 0);
});

test('задача с днём и временем напоминает, разовое дело — только в свой день', () => {
  const c = fresh();
  c.tasks.push(task({ remind: 15 }));
  c.events.push({ id: 'e1', title: 'Врач', cat: 'health', type: 'busy', start: '15:00', end: '16:00', note: '', date: K, remind: 30 });
  const L = remindersBetween(at(0), at(23, 59));
  assert.deepEqual(L.map(r => [r.kind, r.title, new Date(r.at).getHours(), new Date(r.at).getMinutes()]), [['task', 'Отчёт', 13, 45], ['event', 'Врач', 14, 30]]);
  assert.equal(remindersBetween(at(0, 0, 14), at(23, 59, 14)).length, 0);
});

test('напоминание для дела в 00:10 «за 30 минут» срабатывает накануне в 23:40', () => {
  fresh().schedule.push(sched('Ночной звонок', '00:10', '', { remind: 30 }));
  const d = dueReminders(at(23, 40), empty());
  assert.equal(d.length, 1);
  assert.equal(d[0].k, key(new Date(2027, 0, 14)));
});

test('если дело перенесли на другое время, напоминание сработает заново', () => {
  const c = fresh(); c.schedule.push(sched('Встреча', '09:00', '', { remind: 0 }));
  const [r] = dueReminders(at(9, 0), empty());
  c.schedule[0].start = '09:30';
  const d = dueReminders(at(9, 30), { fired: { [r.id]: at(9, 1) }, snooze: [] });
  assert.equal(d.length, 1); assert.notEqual(d[0].id, r.id);
});

test('normalize сохраняет напоминания и настройку звука, мусор отбрасывает', () => {
  const raw = { ...emptyConfig(), format: FORMAT, settings: { ...emptyConfig().settings, alarmSound: false },
    schedule: [sched('A', '09:00', '', { remind: 10 }), sched('B', '09:00', '', { remind: 'x' })],
    tasks: [task({ remind: 1440 })] };
  const c = normalize(raw);
  assert.deepEqual(c.schedule[0].remind, [10]); assert.equal(c.schedule[1].remind, null); assert.deepEqual(c.tasks[0].remind, [1440]);
  assert.equal(c.settings.alarmSound, false);
  assert.equal(normalize({ ...emptyConfig(), format: FORMAT }).settings.alarmSound, true);
  S.cfg = c;
});
