import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, sched } from './helpers.js';
import { S, normalize, emptyConfig, FORMAT, dayLog } from '../js/store.js';
import { remindersBetween, dueReminders, inQuiet, reminderTitle, reminderBody, parseRid, plural, daySummary, pastReminders } from '../js/remind.js';
import { applyDone } from '../js/alarm.js';
import { alarmLines } from '../js/notifysettings.js';
import { key } from '../js/util.js';

// «Сейчас»: среда, 13 января 2027 по местному времени.
const at = (h, m = 0, d = 13) => new Date(2027, 0, d, h, m).getTime();
const K = key(new Date(2027, 0, 13)), K14 = key(new Date(2027, 0, 14));
const empty = () => ({ fired: {}, snooze: [] });
const day = (d = 13) => remindersBetween(at(0, 0, d), at(23, 59, d));

test('несколько напоминаний у одного дела срабатывают каждое в своё время', () => {
  fresh().schedule.push(sched('Тренировка', '19:00', '20:00', { remind: [60, 10, 0] }));
  const L = day();
  assert.deepEqual(L.map(r => r.at), [at(18), at(18, 50), at(19)]);
  assert.equal(new Set(L.map(r => r.id)).size, 3);
  // выключили «за час» — остальные всё равно сработают
  assert.equal(dueReminders(at(18, 50), { fired: { [L[0].id]: at(18) }, snooze: [] }).length, 1);
});

test('привычка напоминает в своё время в свои дни и молчит, если уже отмечена', () => {
  const c = fresh();
  c.habits.push({ id: 'h1', title: 'Зарядка', cat: 'other', days: [3], remindAt: '07:00' }); // среда
  c.habits.push({ id: 'h2', title: 'Йога', cat: 'other', days: [4], remindAt: '07:00' });     // четверг
  c.habits.push({ id: 'h3', title: 'Без времени', cat: 'other', days: [3], remindAt: '' });
  const L = day();
  assert.equal(L.length, 1); assert.equal(L[0].kind, 'habit'); assert.equal(L[0].at, at(7));
  assert.equal(reminderTitle(L[0]), 'Пора: Зарядка');
  dayLog(K, true).h.h1 = 1;
  assert.equal(day().length, 0);
});

test('сроки задач: накануне и в день срока, даже без времени выполнения; выполненные молчат', () => {
  const c = fresh(); c.settings.notify.dueTime = '09:00';
  c.tasks.push({ id: 't1', title: 'Отчёт', cat: 'work', priority: 2, duration: 30, due: K14, goalId: '', plan: null, done: false, doneAt: 0, remind: null });
  let L = day(13);
  assert.equal(L.length, 1); assert.equal(L[0].id, `due:t1@${K14}-1`); assert.equal(L[0].at, at(9));
  assert.match(reminderBody(L[0]), /^Срок завтра/);
  L = day(14);
  assert.equal(L.length, 1); assert.match(reminderBody(L[0]), /^Срок сегодня/);
  c.settings.notify.dueBefore = false; assert.equal(day(13).length, 0);
  c.tasks[0].done = true; assert.equal(day(14).length, 0);
  c.settings.notify.dueTime = ''; c.tasks[0].done = false; assert.equal(day(14).length, 0);
});

test('утренняя сводка и вечерний итог', () => {
  const c = fresh(); Object.assign(c.settings.notify, { morning: '08:00', evening: '21:30' });
  c.schedule.push(sched('Тренировка', '09:00', '10:00')); c.schedule.push(sched('Чтение', '20:00', '21:00'));
  c.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' });
  // Уведомление приложения одно в день: выбираем по очереди.
  c.settings.notify.daily = 'morning'; const m = day().find(r => r.kind === 'morning'); assert.equal(day().some(r => r.kind === 'evening'), false);
  c.settings.notify.daily = 'evening'; const e = day().find(r => r.kind === 'evening');
  assert.equal(m.at, at(8)); assert.equal(e.at, at(21, 30));
  assert.equal(reminderBody(m), 'Сегодня 2 дела, первое в 09:00 — Тренировка · привычек: 1');
  dayLog(K, true).s[c.schedule[0].id] = 1;
  assert.equal(reminderBody(day().find(r => r.kind === 'evening')), 'Сделано 1 из 2 · привычки 0 из 1. Отметьте, что успели.');
  assert.deepEqual(daySummary(K).first, { title: 'Тренировка', start: '09:00' });
});

test('тихие часы: глушат обычные напоминания, важные и сводки проходят; окно через полночь', () => {
  const c = fresh(); Object.assign(c.settings.notify, { quietFrom: '22:00', quietTo: '07:00', morning: '06:30' });
  c.schedule.push(sched('Поздно', '23:00', '', { remind: 0 }));
  c.schedule.push(sched('Рано', '06:00', '', { remind: 0 }));
  c.schedule.push(sched('Лекарство', '23:30', '', { remind: 0, important: true }));
  c.schedule.push(sched('Днём', '12:00', '', { remind: 0 }));
  const titles = day().map(r => r.title);
  assert.deepEqual(titles, ['План на сегодня', 'Днём', 'Лекарство']);
  assert.equal(inQuiet(at(23), '22:00', '07:00'), true); assert.equal(inQuiet(at(7), '22:00', '07:00'), false);
  assert.equal(inQuiet(at(13), '12:00', '14:00'), true); assert.equal(inQuiet(at(13), '', ''), false);
});

test('«Выполнено» из уведомления отмечает дело, задачу и привычку', () => {
  const c = fresh();
  c.schedule.push(sched('Тренировка', '19:00', '', { remind: 0 }));
  c.tasks.push({ id: 't1', title: 'Отчёт', cat: 'work', priority: 2, duration: 30, due: '', goalId: '', plan: { date: K, start: '14:00' }, done: false, doneAt: 0, remind: [0] });
  c.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: [3], remindAt: '10:00' });
  const L = day();
  L.forEach(r => assert.equal(applyDone(r.id), true, r.id));
  assert.equal(dayLog(K).s[c.schedule[0].id], 1); assert.equal(c.tasks[0].done, true); assert.equal(dayLog(K).h.h1, 1);
  assert.equal(day().length, 0); // выполненное больше не напоминает
  assert.equal(applyDone('morning@' + K), false); assert.equal(applyDone('task:нет@' + K + 'T09:00-0'), false);
  assert.deepEqual(parseRid(`due:t1@${K}-1`), { kind: 'due', itemId: 't1', k: K });
});

test('настройки уведомлений: значения по умолчанию и проверка мусора', () => {
  const d = normalize({ ...emptyConfig(), format: FORMAT }).settings.notify;
  assert.deepEqual(d, { defaultRemind: [], morning: '', evening: '', rescue: '', dueTime: '', dueBefore: true, quietFrom: '', quietTo: '', alarmSum: true, badge: true, repeatTimes: 0, repeatEvery: 5, tone: 'classic', volume: .8 });
  const n = normalize({ ...emptyConfig(), format: FORMAT, settings: { ...emptyConfig().settings, notify: { defaultRemind: [15, 'x', 0], morning: '7:00', evening: '21:30', repeatTimes: 99, repeatEvery: 7, tone: 'evil', volume: 5 } } }).settings.notify;
  assert.deepEqual(n.defaultRemind, [15, 0]); assert.equal(n.morning, '07:00'); assert.equal(n.evening, '21:30');
  assert.equal(n.repeatTimes, 5); assert.equal(n.repeatEvery, 5); assert.equal(n.tone, 'classic'); assert.equal(n.volume, 1);
  const h = normalize({ ...emptyConfig(), format: FORMAT, habits: [{ title: 'A', remindAt: '07:00', important: 1 }, { title: 'B', remindAt: 'утром' }] }).habits;
  assert.equal(h[0].remindAt, '07:00'); assert.equal(h[0].important, true); assert.equal(h[1].remindAt, '');
  S.cfg = emptyConfig();
});

test('будильники для iPhone: строки «ЧЧ:ММ|Название» только будущих напоминаний дня', () => {
  const c = fresh();
  c.schedule.push(sched('Тренировка', '19:00', '', { remind: [10, 0] }));
  c.schedule.push(sched('Встреча | важная', '08:00', '', { remind: 0 }));
  c.habits.push({ id: 'h1', title: 'Зарядка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '07:00' });
  c.review = null; // «Обзор недели» — в свой день недели; без этого по субботам тест падал (завтра — воскресенье)
  const now = new Date(); now.setHours(12, 0, 0, 0);
  assert.deepEqual(alarmLines(0, now.getTime()), ['18:50|Через 10 минут: Тренировка', '19:00|Сейчас: Тренировка']);
  assert.deepEqual(alarmLines(1, now.getTime()), ['07:00|Пора: Зарядка', '08:00|Сейчас: Встреча важная', '18:50|Через 10 минут: Тренировка', '19:00|Сейчас: Тренировка']);
});

test('склонение', () => {
  assert.equal(plural(1, 'дело', 'дела', 'дел'), '1 дело'); assert.equal(plural(3, 'дело', 'дела', 'дел'), '3 дела');
  assert.equal(plural(5, 'дело', 'дела', 'дел'), '5 дел'); assert.equal(plural(12, 'дело', 'дела', 'дел'), '12 дел'); assert.equal(plural(21, 'дело', 'дела', 'дел'), '21 дело');
});

test('pastReminders: до начала 10 минут — «за 15/30 минут» и раньше уже недоступны', () => {
  const r = pastReminders(K, '18:30', at(18, 20));
  assert.equal(r.left, 10); assert.equal(r.over, false);
  assert.deepEqual(r.past, [15, 30, 60, 120, 1440]); // «за 10 минут» срабатывает ровно сейчас — ещё можно
  const later = pastReminders(K14, '09:00', at(18, 20));
  assert.deepEqual(later.past, [1440]); // завтра в 9:00: «за сутки» уже прошло, остальное можно
  const gone = pastReminders(K, '18:00', at(18, 20));
  assert.equal(gone.over, true);
});
