import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, dayKey, sched } from './helpers.js';
import { dayItems, freeSlots, busyRanges, dayLoad, conflict, autoPlan, itemRange, timedSpans } from '../js/schedule.js';
import { mins } from '../js/util.js';

test('itemRange: дело через полночь заканчивается на следующих сутках', () => {
  assert.deepEqual(itemRange({ start: '23:00', end: '07:00' }), [1380, 1860]);
  assert.deepEqual(itemRange({ start: '09:00', end: '10:30' }), [540, 630]);
  assert.deepEqual(itemRange({ start: '09:00', end: '' }), [540, 570]);
});

test('сон 23:00–07:00 занимает ночь целиком: и вечер, и утро следующего дня', () => {
  const c = fresh(); c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  const k = dayKey(1), slots = freeSlots(k);
  assert.ok(slots.every(([s, e]) => s >= mins('07:00') && e <= mins('23:00')), JSON.stringify(slots));
  assert.deepEqual(slots, [[420, 1380]]);
  const spans = timedSpans(k).map(x => [x.s, x.e]);
  assert.deepEqual(spans, [[0, 420], [1380, 1440]]);
});

test('ночная смена учитывается в нагрузке дня (раньше считалась за 0)', () => {
  const c = fresh(); c.schedule.push(sched('Ночная смена', '22:00', '06:00', { type: 'busy' }));
  // 2 часа вечером текущего дня + 6 часов хвоста предыдущей ночи
  assert.equal(dayLoad(dayKey(1)).hours, 8);
});

test('отдых не входит в нагрузку', () => {
  const c = fresh(); c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  assert.equal(dayLoad(dayKey(1)).hours, 0);
});

test('conflict учитывает запас между делами так же, как планировщик', () => {
  const c = fresh({ bufferMin: 15 }); c.schedule.push(sched('Работа', '09:00', '10:00', { type: 'busy' }));
  const k = dayKey(1);
  assert.ok(conflict(k, '10:05', 30, 't1'), 'вплотную после дела — конфликт из-за запаса');
  assert.ok(conflict(k, '08:30', 25, 't1'), 'вплотную до дела — конфликт из-за запаса');
  assert.equal(conflict(k, '10:15', 30, 't1'), null);
  assert.equal(conflict(k, '08:00', 45, 't1'), null);
  // с нулевым запасом — только настоящие пересечения
  c.settings.bufferMin = 0;
  assert.equal(conflict(k, '10:00', 30, 't1'), null);
  assert.ok(conflict(k, '09:30', 60, 't1'));
});

test('conflict видит хвост ночного дела с прошлого дня', () => {
  const c = fresh(); c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  const hit = conflict(dayKey(1), '05:00', 30, 't1');
  assert.equal(hit && hit.title, 'Сон');
});

test('busyRanges: запас добавляется с обеих сторон', () => {
  const c = fresh({ bufferMin: 10 }); c.schedule.push(sched('Встреча', '12:00', '13:00'));
  assert.deepEqual(busyRanges(dayKey(1)), [[710, 790]]);
});

test('автопланировщик не ставит задачу на ночь, занятую сном', () => {
  const c = fresh({ dayStart: '00:00', dayEnd: '23:59' });
  c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  c.tasks.push({ id: 't1', title: 'Отчёт', cat: 'work', priority: 1, duration: 60, due: '', goalId: '', plan: null, done: false, doneAt: 0 });
  const { res } = autoPlan(14);
  assert.equal(res.length, 1);
  const s = mins(res[0].plan.start);
  assert.ok(s >= mins('07:00') && s + 60 <= mins('23:00'), res[0].plan.start);
});

test('первый день пользования: ночной сон, начавшийся вчера, занимает время после полуночи', () => {
  const c = fresh(); c.hist.start = dayKey(0); // пользуется с сегодняшнего дня
  c.schedule.push(sched('Сон', '23:00', '07:00', { type: 'rest' }));
  assert.deepEqual(busyRanges(dayKey(0)), [[0, 420], [1380, 1440]]);
  assert.equal(freeSlots(dayKey(0)).some(([a]) => a < 420), false, 'ночью до 07:00 окон нет');
});

test('лимит задач 0 часов: автопланировщик ничего не ставит', () => {
  const c = fresh({ maxTaskHours: 0 });
  c.tasks.push({ id: 't1', title: 'Задача', cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0 });
  const { res, skipped } = autoPlan(7);
  assert.equal(res.length, 0);
  assert.equal(skipped.length, 1);
});

test('задача, сохранённая «всё равно» за полночь, становится ночным делом', () => {
  const c = fresh(), k = dayKey(1);
  c.tasks.push({ id: 't1', title: 'Поздно', duration: 30, plan: { date: k, start: '23:50' }, done: false, priority: 2, cat: 'other' });
  const it = dayItems(k).find(x => x.id === 't1');
  assert.equal(it.end, '00:20');
  assert.deepEqual(itemRange(it), [1430, 1460]);
});
