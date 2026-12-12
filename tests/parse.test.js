import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, parseICS, findDays, findTime, findDate, guessType, guessCat } from '../js/parse.js';

const sorted = a => [...a].sort();

test('findDays: перечисления, диапазоны, будни и выходные', () => {
  assert.deepEqual(sorted(findDays('Пн, Ср, Пт работа').days), [1, 3, 5]);
  assert.deepEqual(sorted(findDays('с понедельника по пятницу').days), [1, 2, 3, 4, 5]);
  assert.deepEqual(sorted(findDays('пт-пн').days), [0, 1, 5, 6]);
  assert.deepEqual(sorted(findDays('по будням').days), [1, 2, 3, 4, 5]);
  assert.deepEqual(sorted(findDays('в выходные').days), [0, 6]);
  assert.deepEqual(sorted(findDays('каждый день').days), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(sorted(findDays('вівторок і четвер').days), [2, 4]);
  assert.deepEqual(findDays('просто текст').days, []);
});

test('findTime: интервалы, «с … до …», одиночное время, «в 7 вечера»', () => {
  assert.deepEqual(pick(findTime('9:00–18:00 работа')), { start: '09:00', end: '18:00' });
  assert.deepEqual(pick(findTime('с 9 до 18')), { start: '09:00', end: '18:00' });
  assert.deepEqual(pick(findTime('тренировка 19:30')), { start: '19:30', end: '' });
  assert.deepEqual(pick(findTime('в 7 вечера')), { start: '19:00', end: '' });
  assert.equal(findTime('без времени'), null);
  assert.equal(findTime('25:00'), null);
});
const pick = r => r && { start: r.start, end: r.end };

test('findDate: ISO, ДД.ММ.ГГГГ, «12 декабря 2026»', () => {
  assert.equal(findDate('сдать 2026-03-01').date, '2026-03-01');
  assert.equal(findDate('до 05.04.2027').date, '2027-04-05');
  assert.equal(findDate('12 декабря 2026 врач').date, '2026-12-12');
  assert.equal(findDate('без даты'), null);
});

test('guessType и guessCat', () => {
  assert.equal(guessType('Работа в офисе'), 'busy');
  assert.equal(guessType('Сон'), 'rest');
  assert.equal(guessType('Тренировка'), 'activity');
  assert.equal(guessCat('Тренировка в зале'), 'sport');
  assert.equal(guessCat('Лекция по истории'), 'study');
  assert.equal(guessCat('что-то странное'), 'other');
});

test('parseText: расписание, разделы и ограничения из правил', () => {
  const d = parseText(`Пн, Ср, Пт 9:00–18:00 работа
Вт 19:00 тренировка
Цели:
выучить 500 слов к 2027-03-01 (важно)

Привычки:
зарядка каждый день

Задачи:
купить продукты 1ч

Правила:
не планировать ничего после 22:00
задачам не больше 3 часов в день
перерыв 15 минут`);
  const work = d.schedule.find(x => x.title === 'работа');
  assert.ok(work); assert.deepEqual(sorted(work.days), [1, 3, 5]); assert.equal(work.start, '09:00'); assert.equal(work.end, '18:00'); assert.equal(work.type, 'busy');
  const tr = d.schedule.find(x => x.title === 'тренировка');
  assert.deepEqual(tr.days, [2]); assert.equal(tr.start, '19:00');
  assert.equal(d.goals.length, 1); assert.equal(d.goals[0].due, '2027-03-01'); assert.equal(d.goals[0].priority, 1);
  assert.equal(d.habits.length, 1); assert.equal(d.habits[0].days.length, 7);
  assert.equal(d.tasks.length, 1); assert.equal(d.tasks[0].duration, 60); assert.equal(d.tasks[0].title, 'купить продукты');
  assert.equal(d.rules.length, 3);
  assert.equal(d.settings.dayEnd, '22:00'); assert.equal(d.settings.maxTaskHours, 3); assert.equal(d.settings.bufferMin, 15);
});

test('parseText: ночное дело сохраняется с концом и мягкой пометкой, а не ошибкой', () => {
  const d = parseText('каждый день 23:00–07:00 сон');
  assert.equal(d.schedule.length, 1);
  assert.equal(d.schedule[0].type, 'rest');
  assert.equal(d.schedule[0].end, '07:00');
  assert.match(d.schedule[0].warn, /полночь/);
  assert.match(parseText('каждый день 10:00–10:00 сон').schedule[0].warn, /совпадает/);
});

test('parseText: нераспознанные строки не теряются', () => {
  const d = parseText('какая-то мысль без дат и времени');
  assert.deepEqual(d.unknown, ['какая-то мысль без дат и времени']);
});

test('parseICS: регулярное событие с BYDAY и UNTIL, разовое и отменённое', () => {
  const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
DTSTART:20261207T090000
DTEND:20261207T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270301T000000Z
SUMMARY:Английский
LOCATION:Онлайн
END:VEVENT
BEGIN:VEVENT
DTSTART:20261215T150000
DTEND:20261215T160000
SUMMARY:Врач
END:VEVENT
BEGIN:VEVENT
DTSTART:20261216T150000
SUMMARY:Отменено
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR`;
  const d = parseICS(ics);
  assert.equal(d.schedule.length, 2);
  const en = d.schedule[0];
  assert.deepEqual(sorted(en.days), [1, 3]); assert.equal(en.start, '09:00'); assert.equal(en.from, '2026-12-07'); assert.equal(en.until, '2027-03-01'); assert.equal(en.note, 'Онлайн');
  assert.equal(d.schedule[1].date, '2026-12-15');
});
