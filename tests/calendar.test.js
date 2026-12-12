import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, sched } from './helpers.js';
import { buildICS, fold, shift } from '../js/calendar.js';
import { pushPayload, pushBody, explainStatus } from '../js/push.js';

const NOW = new Date(2027, 0, 13, 9, 0).getTime(); // среда
const lines = t => t.replace(/\r\n /g, '').split('\r\n');
const events = t => { const L = lines(t), out = []; let cur = null; L.forEach(l => { if (l === 'BEGIN:VEVENT') cur = []; else if (l === 'END:VEVENT') { out.push(cur); cur = null; } else if (cur) cur.push(l); }); return out; };
const field = (ev, name) => (ev.find(l => l.startsWith(name + ':') || l.startsWith(name + ';')) || '').replace(/^[^:]+:/, '');

test('shift: переход через полночь', () => {
  assert.deepEqual(shift('2027-01-13', '23:00', 480), ['2027-01-14', '07:00']);
  assert.deepEqual(shift('2027-01-13', '09:00', 30), ['2027-01-13', '09:30']);
});

test('fold: строки не длиннее 75 байт, кириллица не разрывается', () => {
  const long = 'SUMMARY:' + 'Очень длинное название тренировки по плаванию в бассейне '.repeat(4);
  const f = fold(long), enc = new TextEncoder();
  f.split('\r\n').forEach(l => assert.ok(enc.encode(l).length <= 75, l));
  assert.equal(f.replace(/\r\n /g, ''), long);
  assert.equal(fold('SHORT:x'), 'SHORT:x');
});

test('регулярное дело → повторяющееся событие с будильником', () => {
  const c = fresh(); c.schedule.push(sched('Тренировка', '19:00', '20:30', { days: [1, 3, 5], remind: 10, until: '2027-03-01' }));
  const r = buildICS(c, { now: NOW, only: true });
  assert.equal(r.count, 1);
  const [ev] = events(r.text);
  assert.equal(field(ev, 'SUMMARY'), 'Тренировка');
  assert.equal(field(ev, 'DTSTART'), '20270113T190000'); // первая подходящая дата — сегодня (среда)
  assert.equal(field(ev, 'DTEND'), '20270113T203000');
  assert.equal(field(ev, 'RRULE'), 'FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270301T235959');
  assert.equal(field(ev, 'TRIGGER'), '-PT10M');
  assert.equal(field(ev, 'UID'), 's_Тренировка@winter-arc');
  assert.ok(r.text.startsWith('BEGIN:VCALENDAR\r\n') && r.text.endsWith('END:VCALENDAR\r\n'));
});

test('ночное дело заканчивается на следующий день; «в момент начала» — TRIGGER:PT0M', () => {
  const c = fresh(); c.schedule.push(sched('Сон', '23:00', '07:00', { days: [4], remind: 0 }));
  const [ev] = events(buildICS(c, { now: NOW }).text);
  assert.equal(field(ev, 'DTSTART'), '20270114T230000'); // ближайший четверг
  assert.equal(field(ev, 'DTEND'), '20270115T070000');
  assert.equal(field(ev, 'TRIGGER'), 'PT0M');
});

test('фильтр «только с напоминаниями», прошедшие и выполненные не выгружаются, спецсимволы экранируются', () => {
  const c = fresh();
  c.schedule.push(sched('Без напоминания', '10:00', '11:00'));
  c.events.push({ id: 'e1', title: 'Врач; кабинет 5, этаж 2', cat: 'health', type: 'busy', start: '15:00', end: '', note: 'взять\nанализы', date: '2027-01-20', remind: 60 });
  c.events.push({ id: 'e2', title: 'Прошло', cat: 'other', type: 'busy', start: '15:00', end: '', note: '', date: '2027-01-01', remind: 60 });
  c.tasks.push({ id: 't1', title: 'Отчёт', cat: 'work', priority: 1, duration: 90, due: '', goalId: '', plan: { date: '2027-01-14', start: '23:00' }, done: false, doneAt: 0, remind: 15 });
  c.tasks.push({ id: 't2', title: 'Сделано', cat: 'work', priority: 1, duration: 30, due: '', goalId: '', plan: { date: '2027-01-14', start: '10:00' }, done: true, doneAt: 1, remind: 15 });
  const only = buildICS(c, { now: NOW, only: true });
  assert.equal(only.count, 2);
  const all = buildICS(c, { now: NOW });
  assert.equal(all.count, 3);
  const E = events(only.text), doc = E.find(e => field(e, 'UID') === 'e1@winter-arc'), task = E.find(e => field(e, 'UID') === 't1@winter-arc');
  assert.equal(field(doc, 'SUMMARY'), 'Врач\\; кабинет 5\\, этаж 2');
  assert.equal(field(doc, 'DESCRIPTION'), 'взять\\nанализы');
  assert.equal(field(doc, 'TRIGGER'), '-PT60M');
  assert.equal(field(task, 'DTEND'), '20270115T003000'); // 23:00 + 90 мин
});

test('дело без времени — событие на весь день без будильника', () => {
  const c = fresh(); c.schedule.push(sched('День рождения', '', '', { days: [3] }));
  const [ev] = events(buildICS(c, { now: NOW }).text);
  assert.equal(field(ev, 'DTSTART'), '20270113'); assert.equal(field(ev, 'DTEND'), '20270114');
  assert.equal(ev.some(l => l === 'BEGIN:VALARM'), false);
});

test('pushPayload: будущие напоминания на 14 дней и отложенные, без повторов', () => {
  const c = fresh(); c.schedule.push(sched('Зарядка', '08:00', '', { remind: 0 }));
  const L = pushPayload(NOW, [{ id: 'snz', title: 'Отложено', start: '09:00', end: '', remind: 0, at: NOW + 5 * 60e3 }]);
  assert.equal(L[0].id, 'snz');
  assert.equal(L.filter(r => r.title === 'Напоминание: Зарядка').length, 14); // сегодняшняя 08:00 уже прошла
  assert.ok(L.every(r => r.at > NOW));
});

test('pushBody', () => {
  assert.equal(pushBody({ start: '19:00', end: '20:00', remind: 10 }), '19:00–20:00 · начнётся через 10 мин');
  assert.equal(pushBody({ start: '19:00', end: '', remind: 0 }), '19:00 · начинается сейчас');
  assert.equal(pushBody({ start: '19:00', end: '', remind: 120 }), '19:00 · начнётся через 2 ч');
});

test('pushPayload: тестовое push добавляется первым, прошедшее — нет', () => {
  fresh();
  assert.equal(pushPayload(NOW, [], NOW + 60e3)[0].id, 'test:push');
  assert.equal(pushPayload(NOW, [], NOW - 1).length, 0);
});

test('explainStatus: понятные объяснения результата отправки', () => {
  assert.match(explainStatus({ known: false }), /не знает/);
  assert.match(explainStatus({ known: true, pending: 0, last: null }), /Отправок ещё не было/);
  assert.match(explainStatus({ known: true, pending: 0, last: { status: 201, at: NOW } }), /принято/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 403, info: 'BadJwtToken', at: NOW } }), /отклонил подпись.*BadJwtToken.*health/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 410, at: NOW } }), /устарела/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 0, info: 'Ошибка на сервере: x', at: NOW } }), /Ошибка на сервере/);
});
