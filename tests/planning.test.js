// Этап 2: повторяющиеся задачи, подзадачи, перенос невыполненного, быстрый ввод, шаблоны дня.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.Notification = { permission: 'default' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test', platform: '', maxTouchPoints: 0 }, configurable: true });
globalThis.matchMedia = () => ({ matches: false });
globalThis.location = { protocol: 'https:', search: '', pathname: '/' };
const MODAL = { innerHTML: '' };
globalThis.document = { documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} }, body: { style: {} }, querySelector: s => (s === '#modal' ? MODAL : null), addEventListener() {}, getElementById: () => null };
globalThis.confirm = () => true;

const { fresh, dayKey, sched } = await import('./helpers.js');
const { S, normalize, DEFAULT_TEMPLATES } = await import('../js/store.js');
const { nextDate, firstOnOrAfter, parseRepeat, repeatText, setTaskDone } = await import('../js/recur.js');
const { parseQuick } = await import('../js/quick.js');
const { carryItems, parseTplLines } = await import('../js/planning.js');
const { dayItems } = await import('../js/schedule.js');
const { buildICS } = await import('../js/calendar.js');
const { setFeature } = await import('../js/features.js');
const { ACTIONS, UI } = await import('../js/ui.js');
const { key, addDays, today } = await import('../js/util.js');

const task = (id, extra = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], ...extra });

test('повтор: следующая дата, 31-е число в коротком месяце — последний день', () => {
  assert.equal(nextDate({ k: 'month', d: 31 }, '2026-01-31'), '2026-02-28');
  assert.equal(nextDate({ k: 'month', d: 31 }, '2026-02-28'), '2026-03-31');
  assert.equal(nextDate({ k: 'month', d: 30 }, '2028-01-30'), '2028-02-29', 'високосный год');
  assert.equal(nextDate({ k: 'month', d: 1 }, '2026-12-15'), '2027-01-01');
  assert.equal(nextDate({ k: 'month', d: 20 }, '2026-12-15'), '2026-12-20');
  assert.equal(nextDate({ k: 'week', days: [1] }, '2026-12-14'), '2026-12-21', 'понедельник → следующий понедельник');
  assert.equal(nextDate({ k: 'week', days: [1, 4] }, '2026-12-14'), '2026-12-17');
  assert.equal(nextDate({ k: 'every', n: 3 }, '2026-12-30'), '2027-01-02');
  assert.equal(nextDate({ k: 'day' }, '2026-12-31'), '2027-01-01');
  assert.equal(firstOnOrAfter({ k: 'week', days: [2] }, '2026-12-15'), '2026-12-15', 'сам день подходит');
  assert.equal(firstOnOrAfter({ k: 'every', n: 3 }, '2026-12-15'), '2026-12-15', 'каждые 3 дня — начиная с сегодня');
  assert.equal(firstOnOrAfter({ k: 'month', d: 10 }, '2026-12-15'), '2027-01-10');
  assert.equal(nextDate(null, '2026-12-15'), '');
});

test('повтор из текста: «каждый понедельник», «каждые 3 дня», «1-го числа»', () => {
  assert.deepEqual(parseRepeat('каждый понедельник').rep, { k: 'week', days: [1] });
  assert.deepEqual(parseRepeat('каждые 3 дня').rep, { k: 'every', n: 3 });
  assert.deepEqual(parseRepeat('каждые три дня').rep, { k: 'every', n: 3 });
  assert.deepEqual(parseRepeat('1-го числа').rep, { k: 'month', d: 1 });
  assert.deepEqual(parseRepeat('каждое 15 число').rep, { k: 'month', d: 15 });
  assert.deepEqual(parseRepeat('по вторникам и пятницам').rep, { k: 'week', days: [2, 5] });
  assert.deepEqual(parseRepeat('ежедневно').rep, { k: 'day' });
  assert.equal(parseRepeat('купить хлеб'), null);
  assert.equal(repeatText({ k: 'month', d: 31 }), 'каждое 31-е число (или последний день месяца)');
});

test('выполненная повторяющаяся задача создаёт следующую; снятие отметки убирает её', () => {
  const c = fresh(), T = dayKey(0);
  c.tasks.push(task('a', { due: T, repeat: { k: 'every', n: 3 }, plan: { date: T, start: '10:00' }, sub: [{ id: 's', t: 'Пункт', d: true }] }));
  const n = setTaskDone(c.tasks[0], true);
  assert.ok(n);
  assert.equal(n.due, dayKey(3));
  assert.deepEqual(n.plan, { date: dayKey(3), start: '10:00' });
  assert.equal(n.sub[0].d, false, 'подзадачи следующей — не отмечены');
  assert.equal(c.tasks.length, 2);
  assert.equal(setTaskDone(c.tasks[0], true), null, 'повторное выполнение не плодит копии');
  setTaskDone(c.tasks[0], false);
  assert.equal(c.tasks.length, 1);
  // старый срок давно прошёл — следующая не раньше сегодня
  c.tasks[0].due = dayKey(-10); c.tasks[0].plan = null; c.tasks[0].done = false;
  const m = setTaskDone(c.tasks[0], true);
  assert.ok(m.due >= T);
  // функция убрана — следующая не появляется, правило сохраняется
  const c2 = fresh(); c2.tasks.push(task('b', { due: T, repeat: { k: 'day' } }));
  setFeature('recur', false);
  assert.equal(setTaskDone(c2.tasks[0], true), null);
  assert.deepEqual(c2.tasks[0].repeat, { k: 'day' });
});

test('быстрый ввод: дата, время, напоминание, повтор — без ИИ и интернета', () => {
  const now = new Date(2026, 11, 15, 14, 0);
  let q = parseQuick('завтра 19:00 тренировка, напомни за 10 мин', now);
  assert.deepEqual([q.kind, q.title, q.date, q.start, q.remind], ['event', 'Тренировка', '2026-12-16', '19:00', [10]]);
  q = parseQuick('20 декабря 10:00-11:30 врач, напомнить за час и за 10 минут', now);
  assert.deepEqual([q.kind, q.date, q.start, q.end, q.remind], ['event', '2026-12-20', '10:00', '11:30', [60, 10]]);
  q = parseQuick('каждый понедельник 18:30 бассейн', now);
  assert.deepEqual([q.kind, q.days, q.start], ['sched', [1], '18:30']);
  q = parseQuick('оплатить интернет 1-го числа', now);
  assert.deepEqual([q.kind, q.title, q.repeat], ['task', 'Оплатить интернет', { k: 'month', d: 1 }]);
  q = parseQuick('отчёт до пятницы важно', now);
  assert.deepEqual([q.kind, q.title, q.due, q.priority, q.important], ['task', 'Отчёт', '2026-12-18', 1, true]);
  q = parseQuick('пн 19:00 тренировка', now);
  assert.deepEqual([q.kind, q.title, q.date], ['event', 'Тренировка', '2026-12-21']);
  q = parseQuick('пятница отчёт сдать', now);
  assert.deepEqual([q.kind, q.date], ['task', '2026-12-18']);
  q = parseQuick('купить молоко', now);
  assert.deepEqual([q.kind, q.title, q.date], ['task', 'Купить молоко', '']);
  q = parseQuick('звонок в 9 утра', now);
  assert.equal(q.date, '2026-12-16', 'время уже прошло — завтра');
  q = parseQuick('задача: подготовить презентацию на 2 ч завтра', now);
  assert.deepEqual([q.kind, q.title, q.duration, q.date, q.due], ['task', 'Подготовить презентацию', 120, '2026-12-16', '']);
});

test('перенос невыполненного: старые задачи из «Пропущенного плана» и сегодняшние вечером', (t) => {
  // Вечер сегодняшнего дня: дела на 11:00 и 12:00 уже прошли (иначе ночью они ещё «не наступили»).
  { const d = new Date(); d.setHours(22, 0, 0, 0); t.mock.timers.enable({ apis: ['Date'], now: d }); }
  const c = fresh(), T = dayKey(0);
  c.settings.notify.evening = '00:00'; // «вечер» уже наступил
  c.tasks.push(task('old', { plan: { date: dayKey(-3), start: '10:00' } }), task('td', { plan: { date: T, start: '11:00' } }), task('done', { plan: { date: dayKey(-2), start: '' }, done: true }));
  c.events.push({ id: 'e', title: 'Встреча', cat: 'work', type: 'activity', date: T, start: '12:00', end: '', note: '', remind: null, important: false });
  const r = carryItems();
  assert.deepEqual(r.old.map(t => t.id), ['old']);
  assert.deepEqual(r.tasks.map(t => t.id), ['td']);
  assert.deepEqual(r.events.map(e => e.id), ['e']);
  ACTIONS['carry']({ dataset: { v: 'tomorrow' } });
  assert.deepEqual(c.tasks.find(t => t.id === 'old').plan, { date: dayKey(1), start: '10:00' });
  assert.equal(c.tasks.find(t => t.id === 'td').plan.date, dayKey(1));
  assert.equal(c.events[0].date, dayKey(1));
  ACTIONS['carry-undo']();
  assert.equal(c.tasks.find(t => t.id === 'old').plan.date, dayKey(-3));
  assert.equal(c.events[0].date, T);
  // в свободные окна — начиная с завтра
  ACTIONS['carry']({ dataset: { v: 'slots', o: 'old' } });
  const p = c.tasks.find(t => t.id === 'old').plan;
  assert.ok(p && p.date >= dayKey(1) && p.start);
  assert.equal(c.tasks.find(t => t.id === 'td').plan.date, T, 'только старые');
  UI.carryUndo = null;
});

test('шаблон дня: применить, добавить или заменить, отменить', () => {
  const c = fresh(), k = dayKey(1);
  assert.equal(c.templates.length, 3);
  c.schedule.push(sched('Работа', '09:00', '18:00', { type: 'busy' }));
  c.events.push({ id: 'e1', title: 'Врач', cat: 'health', type: 'activity', date: k, start: '15:00', end: '', note: '', remind: null, important: false });
  const tid = c.templates[1].id, n = c.templates[1].items.length;
  // в дне уже есть дела — сначала вопрос, ничего не меняется
  ACTIONS['tpl-apply']({ dataset: { v: tid, d: k } });
  assert.equal(c.events.length, 1);
  assert.match(MODAL.innerHTML, /Добавить[\s\S]*Заменить/);
  ACTIONS['tpl-apply']({ dataset: { v: tid, d: k, m: 'replace' } });
  assert.equal(dayItems(k).filter(it => it.kind === 'sched').length, 0, 'регулярное дело в этот день не стоит');
  assert.equal(dayItems(dayKey(2)).filter(it => it.kind === 'sched').length, 1, 'в другие дни — стоит');
  assert.equal(c.events.filter(e => e.date === k).length, n);
  assert.match(buildICS(c).text, /EXDATE:/);
  ACTIONS['tpl-undo']();
  assert.deepEqual(c.events.map(e => e.id), ['e1']);
  assert.equal(dayItems(k).filter(it => it.kind === 'sched').length, 1);
  assert.equal(c.tplUndo, null);
  ACTIONS['tpl-apply']({ dataset: { v: tid, d: k, m: 'add' } });
  assert.equal(c.events.length, 1 + n);
});

test('строки шаблона разбираются так же, как файлы; старые копии получают шаблоны по умолчанию', () => {
  const L = parseTplLines('07:00-07:30 Зарядка\n09:00-18:00 Работа\nЧтение\n\n');
  assert.deepEqual(L.map(x => [x.start, x.end, x.title, x.type]), [['07:00', '07:30', 'Зарядка', 'activity'], ['09:00', '18:00', 'Работа', 'busy'], ['', '', 'Чтение', 'activity']]);
  const old = normalize({ format: 'winter-arc', version: 1, tasks: [{ id: 't', title: 'Старая' }] });
  assert.deepEqual(old.templates.map(t => t.name), DEFAULT_TEMPLATES.map(t => t.name));
  assert.deepEqual(old.tasks[0].sub, []);
  assert.equal(old.tasks[0].repeat, null);
  assert.deepEqual(normalize({ format: 'winter-arc', version: 1, templates: [] }).templates, []);
  const back = normalize(JSON.parse(JSON.stringify({ ...fresh(), tasks: [task('r', { repeat: { k: 'week', days: [1, 3] }, sub: [{ id: 'x', t: 'Пункт', d: true }] })] })));
  assert.deepEqual(back.tasks[0].repeat, { k: 'week', days: [1, 3] });
  assert.deepEqual(back.tasks[0].sub, [{ id: 'x', t: 'Пункт', d: true }]);
});
