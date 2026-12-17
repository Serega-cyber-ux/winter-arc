// Прошлые дни не меняются задним числом: новые, изменённые и удалённые привычки и регулярные дела
// влияют только на сегодня и будущее.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, dayKey, sched, since } from './helpers.js';
import { S, normalize, dayLog } from '../js/store.js';
import { dayProgress, freezePast, streak, dayItems, dayHabits } from '../js/schedule.js';

const habit = (id, extra = {}) => ({ id, title: 'Привычка ' + id, cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false, ...extra });
function setup() {
  const c = since(fresh(), -5);
  c.schedule.push(sched('Зарядка', '07:00', '07:30'));
  c.habits.push(habit('h1'));
  for (let i = 1; i <= 5; i++) { const lg = dayLog(dayKey(-i), true); lg.s['s_Зарядка'] = 1; lg.h.h1 = 1; }
  return c;
}
const pastP = () => [1, 2, 3, 4, 5].map(i => dayProgress(dayKey(-i))).map(q => [q.done, q.total]);

test('новая привычка не меняет проценты и серию прошлых дней', () => {
  setup(); freezePast();
  const before = pastP(), st = streak();
  assert.deepEqual(before[0], [2, 2]);
  S.cfg.habits.push(habit('h2'));
  assert.deepEqual(pastP(), before);
  assert.equal(streak(), st);
  // сегодня — по текущим привычкам
  assert.equal(dayProgress(dayKey(0)).total, 3);
});

test('удаление и изменение привычки и регулярного дела не трогают прошлое', () => {
  setup(); freezePast();
  const before = pastP(), st = streak();
  S.cfg.habits = [];
  S.cfg.schedule[0].days = [];
  assert.deepEqual(pastP(), before);
  assert.equal(streak(), st);
  // удалённая привычка видна в своих прошлых днях, регулярное дело — тоже
  assert.equal(dayHabits(dayKey(-1))[0].id, 'h1');
  assert.equal(dayItems(dayKey(-1))[0].title, 'Зарядка');
  assert.equal(dayProgress(dayKey(0)).total, 0);
});

test('старые данные без снимков: после обновления проценты остаются прежними', () => {
  setup();
  const before = pastP();
  assert.equal(S.cfg.hist.to, '');
  assert.equal(freezePast(), true);
  assert.equal(S.cfg.hist.to, dayKey(-1));
  assert.deepEqual(pastP(), before);
  assert.equal(freezePast(), false, 'второй раз ничего не делает');
});

test('пропущенные дни фиксируются, когда приложение снова открыли', () => {
  setup(); freezePast();
  S.cfg.hist.to = dayKey(-4); // приложение не открывали три дня
  assert.equal(freezePast(), true);
  assert.equal(S.cfg.hist.to, dayKey(-1));
  assert.ok(S.cfg.log[dayKey(-2)].f);
});

test('снимки и отметка истории сохраняются в копии и восстанавливаются', () => {
  setup(); freezePast();
  S.cfg.features = { goals: false };
  const c = normalize(JSON.parse(JSON.stringify(S.cfg)));
  assert.deepEqual(c.hist, S.cfg.hist);
  assert.deepEqual(c.log[dayKey(-1)].f, S.cfg.log[dayKey(-1)].f);
  assert.deepEqual(c.features, { goals: false });
});

test('старая резервная копия (без функций и снимков) открывается без потерь', () => {
  const old = { format: 'winter-arc', version: 1, meta: { id: 'c1', name: 'Старая' }, schedule: [{ id: 's1', title: 'Работа', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', type: 'busy' }], habits: [{ id: 'h', title: 'Вода', days: [1] }], log: { '2025-01-06': { s: { s1: 1 }, h: { h: 1 }, note: 'ок' } } };
  const c = normalize(old);
  assert.deepEqual(c.features, {});
  assert.deepEqual(c.hist, { from: '', to: '', start: '2025-01-06' }); // первый день пользования — по первой отметке
  assert.equal(c.log['2025-01-06'].note, 'ок');
  assert.equal(c.schedule[0].title, 'Работа');
  assert.equal(c.habits[0].title, 'Вода');
});

test('пустая конфигурация не получает записей истории', () => {
  fresh(); freezePast();
  assert.deepEqual(Object.keys(S.cfg.log), []);
});

test('переименование регулярного дела и смена категории видны во всех днях, включая прошедшие отмеченные; проценты не меняются', () => {
  const c = since(fresh(), -7);
  c.schedule.push(sched('Работа', '09:00', '17:00', { id: 's_job', cat: 'work', type: 'activity' }));
  for (let i = 1; i <= 7; i++) dayLog(dayKey(-i), true).s.s_job = 1; // отмечено «сделано» в прошлые дни
  freezePast();
  const before = pastP();
  Object.assign(c.schedule[0], { title: 'Учёба', cat: 'study' });
  for (let i = -7; i <= 3; i++) {
    const it = dayItems(dayKey(i)).find(x => x.id === 's_job');
    assert.ok(it, 'дело есть в дне ' + i);
    assert.equal(it.title, 'Учёба', 'название в дне ' + i);
    assert.equal(it.cat, 'study', 'категория в дне ' + i);
  }
  assert.deepEqual(pastP(), before, 'проценты прошлых дней не изменились');
});
