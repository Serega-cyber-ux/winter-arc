// Дни до начала пользования не считаются проваленными: ни в процентах, ни в сериях, ни в сезоне, ни в обзоре.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, dayKey, sched, ALL } from './helpers.js';
import { S, normalize, dayLog } from '../js/store.js';
import { dayProgress, dayItems, dayHabits, habitDue, freezePast, streak, snapshotDay } from '../js/schedule.js';
import { season, reviewData } from '../js/progress.js';
import { key, addDays, today, parseKey } from '../js/util.js';

const ts = n => +addDays(today(), n) + 12 * 3600e3;
// Как в «Статистике»: сумма выполненного и запланированного за n дней по дням, где было что отмечать.
const period = (n, skipToday = false) => { let d = 0, t = 0; for (let i = n - 1; i >= (skipToday ? 1 : 0); i--) { const q = dayProgress(dayKey(-i)); if (q.total) { d += q.done; t += q.total; } } return t ? Math.round(d / t * 100) : 0; };
// Шесть занятий каждый день, сезон начался 30 дней назад, пользователь начал в день first и сделал 5 из 6.
function firstDayUser(first = 0) {
  const c = fresh();
  c.meta.created = ts(first); c.hist.start = dayKey(first);
  c.settings.season = { start: dayKey(-30), end: dayKey(60) };
  for (let i = 1; i <= 6; i++) c.schedule.push(sched('Дело' + i, `0${i}:00`, `0${i}:30`));
  const lg = dayLog(dayKey(first), true); for (let i = 1; i <= 5; i++) lg.s['s_Дело' + i] = 1;
  return c;
}

test('первый день 83% → за 30 дней тоже 83%, а не 4%', () => {
  firstDayUser(); freezePast();
  assert.equal(period(30), 83);
});
test('две новые привычки не меняют проценты прошлых дней', () => {
  const c = firstDayUser(-1); freezePast();
  c.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false }, { id: 'h2', title: 'Чтение', cat: 'other', days: ALL, remindAt: '', important: false });
  assert.equal(dayProgress(dayKey(-1)).total, 6);
  assert.equal(period(30, true), 83);
  assert.equal(dayProgress(dayKey(0)).total, 8, 'сегодня — по текущим привычкам');
});
test('день до начала: нет данных, нет регулярных дел и привычек', () => {
  const c = firstDayUser(); c.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false }); freezePast();
  const k = dayKey(-5), q = dayProgress(k);
  assert.equal(q.total, 0); assert.equal(q.nodata, true);
  assert.equal(dayItems(k).filter(it => it.kind === 'sched').length, 0, 'в прошлых неделях до начала регулярных дел нет');
  assert.equal(dayHabits(k).length, 0); assert.equal(habitDue(c.habits[0], k), false);
});
test('старые данные: дни между началом сезона и первой отметкой не проваленные (hist.from позже начала сезона)', () => {
  const c = fresh();
  c.meta.created = ts(-1); delete c.hist.start; // конфигурацию пересоздавали, а отметки старше; поля start в старых данных нет
  c.settings.season = { start: dayKey(-30), end: dayKey(60) };
  c.schedule.push(sched('Зарядка', '07:00', '07:30'));
  [-4, -3, -2].forEach(n => { dayLog(dayKey(n), true).s['s_Зарядка'] = 1; });
  c.hist = { from: dayKey(-4), to: dayKey(-1) }; // как у существующих пользователей: дни до from считались по текущему расписанию
  [-4, -3, -2, -1].forEach(n => { dayLog(dayKey(n), true).f = snapshotDay(dayKey(n)); });
  const n = normalize(JSON.parse(JSON.stringify(c))); S.cfg = n;
  assert.equal(n.hist.start, dayKey(-4), 'начало — первый день с реальными отметками');
  freezePast();
  assert.equal(dayProgress(dayKey(-10)).total, 0);
  assert.equal(dayProgress(dayKey(-4)).done, 1, 'реальные отметки сохраняются');
  assert.equal(period(30, true), 75); // прошлые дни: 3 из 4 (вчера не отмечено)
});
test('сезон начался раньше первого дня пользования — проваленных дней нет', () => {
  firstDayUser(); freezePast();
  const si = season();
  assert.equal(si.p, 83);
  assert.equal(si.stages[0].p, 83);
});
test('серия: день до начала не обрывает и не добавляет', () => {
  const c = firstDayUser(); freezePast();
  assert.equal(streak(), 1);
});
test('обзор недели: привычка с меньше чем 3 днями данных не «проседает»', () => {
  const c = fresh(); c.meta.created = ts(-1); c.hist.start = dayKey(-1);
  c.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false });
  freezePast();
  assert.equal(reviewData().habits.length, 0, 'вчера и сегодня — 2 дня данных, рано делать выводы');
  const c2 = fresh(); c2.meta.created = ts(-10); c2.hist.start = dayKey(-10);
  c2.habits.push({ id: 'h1', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false });
  freezePast();
  assert.equal(reviewData().habits.length, 1, 'неделя без отметок — проседает');
});
test('новая конфигурация: начало — сегодня; старая резервная копия без hist.start получает его при открытии', () => {
  const c = fresh(); assert.equal(c.hist.start, key(today()));
  const old = JSON.parse(JSON.stringify(c)); delete old.hist; old.meta.created = ts(-20); old.log = { [dayKey(-30)]: { s: { a: 1 }, h: {} } };
  assert.equal(normalize(old).hist.start, dayKey(-30));
});
