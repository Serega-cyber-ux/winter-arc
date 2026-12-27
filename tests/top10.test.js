// Первая десятка правок после проверки «глазами новичка»: разбор «напомни …» и имя файла копии.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 25, 12, 0) }); // пятница, полдень
const { MODAL } = await import('./dom.js');
const { fresh, dayKey } = await import('./helpers.js');
const { parseQuick } = await import('../js/quick.js');
const { doubt } = await import('../js/quicksave.js');
const { UI, ACTIONS } = await import('../js/ui.js');
await import('../js/forms.js'); await import('../js/planning.js');
const { latinName } = await import('../js/util.js');
UI.render = () => {};
const type = text => { const old = document.querySelector, el = { value: text, focus() {} }; document.querySelector = s => (s === '#q-in' ? el : old(s)); MODAL.innerHTML = ''; ACTIONS['q-go']({ dataset: {} }); document.querySelector = old; };

test('1. «напомни … в 21:30» — дело на это время с напоминанием в момент начала', () => {
  fresh();
  for (const t of ['напомни выпить таблетку в 21:30', 'Напомни мне в 21:30 выпить таблетку', 'напомни, пожалуйста, выпить таблетку в 21:30', 'выпить таблетку 21:30, напомни']) {
    const q = parseQuick(t); assert.deepEqual([q.title, q.start, q.remind], ['Выпить таблетку', '21:30', [0]], t); assert.equal(doubt(q), '', t);
  }
  const c = fresh(); type('напомни выпить таблетку в 21:30');
  assert.equal(MODAL.innerHTML, ''); assert.deepEqual([c.events.length, c.events[0].date, c.events[0].start, c.events[0].remind], [1, dayKey(0), '21:30', [0]]);
});
test('1. «напомни …» с датой, повтором и сроком «за»', () => {
  fresh();
  let q = parseQuick('напомни завтра в 9:00 позвонить маме'); assert.deepEqual([q.title, q.date, q.start, q.remind], ['Позвонить маме', dayKey(1), '09:00', [0]]);
  q = parseQuick('каждый день в 21:30 напомни выпить таблетку'); assert.deepEqual([q.kind, q.title, q.start, q.remind], ['sched', 'Выпить таблетку', '21:30', [0]]);
  q = parseQuick('завтра 19:00 тренировка, напомни за 10 мин'); assert.deepEqual([q.title, q.remind], ['Тренировка', [10]]);
  q = parseQuick('завтра 19:00 тренировка, напомни'); assert.deepEqual([q.title, q.remind], ['Тренировка', [0]]);
});
test('1. время в напоминании не понято или не названо — форма, а не молчаливое «Добавлено»', () => {
  for (const t of ['напомни выпить таблетку', 'напомни выпить таблетку вечером', 'напомни в 9 про таблетку', 'напомни через час позвонить', 'напомни завтра купить хлеб', 'напомни в 21:30']) {
    const c = fresh(); type(t); assert.notEqual(MODAL.innerHTML, '', t); assert.equal(c.tasks.length + c.events.length + c.schedule.length, 0, t);
  }
});
test('4. имя файла копии — латиницей, с расширением, конфигурации не путаются', () => {
  assert.equal(latinName('Сергей'), 'sergey'); assert.equal(latinName('Моя зима 2026!'), 'moya-zima-2026');
  assert.equal(latinName('Main config'), 'main-config'); assert.equal(latinName('❄️'), ''); assert.match(latinName('Щётка съёмная'), /^[a-z0-9-]+$/);
});
