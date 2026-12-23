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
  assert.equal(L.filter(r => r.title === '🔥 Зарядка').length, 14); // сегодняшняя 08:00 уже прошла
  assert.ok(L.every(r => !r.rep)); // повтор выключен по умолчанию
  assert.ok(L.every(r => r.at > NOW));
});

test('pushBody: время, категория, сколько осталось и что дальше', () => {
  const r = (m, extra = {}) => ({ kind: 'sched', start: '19:00', end: '', startTs: NOW + m * 60e3, at: NOW, remind: m, k: '', ...extra });
  assert.equal(pushBody(r(10, { end: '20:00', cat: 'Спорт', next: { title: 'Ужин', start: '20:30' } })), '19:00–20:00 · Спорт · через 10 мин · дальше: Ужин 20:30');
  assert.equal(pushBody(r(0)), '19:00 · начинается сейчас');
  assert.equal(pushBody(r(120)), '19:00 · через 2 ч');
  assert.equal(pushBody(r(90)), '19:00 · через 1 ч 30 мин');
  assert.equal(pushBody(r(1440)), '19:00 · завтра');
});

test('pushPayload: повтор, пока не отреагируете — кроме сводок', () => {
  const c = fresh(); c.schedule.push(sched('Зарядка', '08:00', '', { remind: 0 }));
  Object.assign(c.settings.notify, { repeatTimes: 3, repeatEvery: 10, morning: '07:30' });
  const L = pushPayload(NOW, []);
  const z = L.find(r => r.title === '🔥 Зарядка'), m = L.find(r => r.id.startsWith('morning@'));
  assert.deepEqual(z.rep, { every: 10, times: 3 }); assert.equal(m.rep, undefined);
});

test('несколько напоминаний у дела — несколько VALARM в календаре; привычки с временем тоже попадают', () => {
  const c = fresh(); c.schedule.push(sched('Тренировка', '19:00', '20:00', { days: [3], remind: [60, 10, 0] }));
  c.habits.push({ id: 'h1', title: 'Зарядка', cat: 'other', days: [1, 3, 5], remindAt: '07:00' });
  const all = events(buildICS(c, { now: NOW, only: true }).text);
  assert.deepEqual(all[0].filter(l => l.startsWith('TRIGGER:')), ['TRIGGER:-PT60M', 'TRIGGER:-PT10M', 'TRIGGER:PT0M']);
  const hb = all.find(e => field(e, 'SUMMARY') === 'Пора: Зарядка');
  assert.ok(hb); assert.equal(field(hb, 'RRULE'), 'FREQ=WEEKLY;BYDAY=MO,WE,FR'); assert.equal(field(hb, 'TRIGGER'), 'PT0M');
});

test('pushPayload: тестовое push добавляется первым, прошедшее — нет', () => {
  fresh();
  assert.equal(pushPayload(NOW, [], NOW + 60e3)[0].id, 'test:push');
  assert.equal(pushPayload(NOW, [], NOW - 1).filter(r => r.id === 'test:push').length, 0);
  // в пустой конфигурации есть только напоминание об обзоре недели — без повторов, как у сводок
  assert.ok(pushPayload(NOW, [], 0, { repeatTimes: 3, repeatEvery: 5 }).every(r => r.id.startsWith('review@') && !r.rep));
});

test('explainStatus: понятные объяснения результата отправки', () => {
  assert.match(explainStatus({ known: false }), /не знает/);
  assert.match(explainStatus({ known: true, pending: 0, last: null }), /Отправок ещё не было/);
  assert.match(explainStatus({ known: true, pending: 0, last: { status: 201, at: NOW } }), /принято/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 403, info: 'BadJwtToken', at: NOW } }), /отклонил подпись.*BadJwtToken.*health/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 410, at: NOW } }), /устарела/);
  assert.match(explainStatus({ known: true, pending: 1, next: NOW, last: { status: 0, info: 'Ошибка на сервере: x', at: NOW } }), /Ошибка на сервере/);
});

test('заголовок напоминания: «Через 10 минут: Тренировка» — для каждого времени напоминания своё', async () => {
  const { reminderHead, reminderBody } = await import('../js/remind.js');
  const r = (m, extra = {}) => ({ kind: 'sched', title: 'Тренировка', start: '19:00', end: '20:00', cat: 'Спорт', startTs: NOW + m * 60e3, at: NOW, remind: m, k: '', ...extra });
  assert.equal(reminderHead(r(10)), 'Через 10 минут: Тренировка');
  assert.equal(reminderHead(r(5)), 'Через 5 минут: Тренировка');
  assert.equal(reminderHead(r(1)), 'Через 1 минуту: Тренировка');
  assert.equal(reminderHead(r(2)), 'Через 2 минуты: Тренировка');
  assert.equal(reminderHead(r(60)), 'Через 1 час: Тренировка');
  assert.equal(reminderHead(r(120)), 'Через 2 часа: Тренировка');
  assert.equal(reminderHead(r(90)), 'Через 1 ч 30 мин: Тренировка');
  assert.equal(reminderHead(r(0)), 'Сейчас: Тренировка');
  assert.equal(reminderHead(r(1440)), 'Завтра в 19:00: Тренировка');
  assert.equal(reminderHead(r(-5)), 'Началось 5 мин назад: Тренировка', 'отложенное после начала');
  assert.equal(reminderHead(r(10, { kind: 'task', title: 'Отчёт' })), 'Через 10 минут: Отчёт');
  assert.equal(reminderHead(r(10, { kind: 'event', title: 'Врач' })), 'Через 10 минут: Врач');
  // в тексте под заголовком «через …» не повторяется
  assert.equal(reminderBody(r(10), NOW, true), '19:00–20:00 · Спорт');
  // привычки, сроки и сводки — как раньше
  assert.equal(reminderHead({ kind: 'habit', title: 'Зарядка' }), 'Пора: Зарядка');
  assert.equal(reminderHead({ kind: 'due', title: 'Отчёт' }), 'Срок задачи: Отчёт');
});

test('push: у каждого времени напоминания своё — «Через 30 минут», «Через 10 минут», «Пора!»; дело — в заголовке', () => {
  const c = fresh(); c.schedule.push(sched('Тренировка', '23:58', '', { remind: [30, 10, 0], days: [0, 1, 2, 3, 4, 5, 6] }));
  const L = pushPayload(NOW, []).filter(r => r.id.includes('s_Тренировка'));
  const first = new Set(L.map(r => r.title + ' | ' + r.body.split('\n')[0].split(' · ')[0]));
  assert.ok(first.has('⏰ Тренировка | Через 30 минут, в 23:58') && first.has('⏰ Тренировка | Через 10 минут, в 23:58') && first.has('🔥 Тренировка | Пора! Начинается сейчас'), [...first].join(' / '));
});
