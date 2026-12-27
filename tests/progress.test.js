// Этап 3: таймер фокуса, еженедельный обзор, дневник и связи, трекеры, прогресс целей, сезон и значки.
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
globalThis.document = { documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} }, body: { style: {} }, querySelector: s => (s === '#modal' ? MODAL : null), querySelectorAll: () => [], addEventListener() {}, getElementById: () => null };
globalThis.confirm = () => true;

const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { S, normalize, dayLog, DEFAULT_TRACKERS } = await import('../js/store.js');
const P = await import('../js/progress.js');
const U = await import('../js/progressui.js');
const { setFeature } = await import('../js/features.js');
const { ACTIONS } = await import('../js/ui.js');
const { freezePast } = await import('../js/schedule.js');
const { remindersBetween } = await import('../js/remind.js');
const { key, addDays, today, parseKey } = await import('../js/util.js');

const task = (id, extra = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0, ...extra });
const goal = (extra = {}) => ({ id: 'g', title: 'Цель', cat: 'other', horizon: 'month', due: '', priority: 2, steps: [], progress: 40, note: '', touched: Date.now(), ...extra });

test('прогресс цели: шаги и задачи — единицы, совпадающие по названию считаются один раз', () => {
  const c = fresh();
  c.goals.push(goal({ steps: [{ id: 'a', t: 'Черновик', d: false }, { id: 'b', t: 'План', d: true }] }));
  c.tasks.push(task('t1', { goalId: 'g', title: 'черновик', done: true }), task('t2', { goalId: 'g', title: 'Отправить', done: false }), task('t3', { goalId: 'g', title: 'Еженедельно', repeat: { k: 'day' }, done: true }));
  // шаги: Черновик (задача с тем же названием выполнена → выполнен), План; задача «Отправить»; повторяющаяся не считается
  assert.equal(P.goalUnits(c.goals[0]).length, 3);
  assert.equal(P.goalProgress(c.goals[0]), 67);
  setFeature('goalauto', false);
  assert.equal(P.goalProgress(c.goals[0]), 50, 'без функции — только шаги');
  setFeature('goalauto', true);
  c.goals.push(goal({ id: 'g2', progress: 40 }));
  assert.equal(P.goalProgress(c.goals[1]), 40, 'без шагов и задач — ручной процент');
  c.tasks.push(task('t4', { goalId: 'g2', done: true }));
  assert.equal(P.goalProgress(c.goals[1]), 100, 'появилась задача — ручной процент больше не складывается с ней');
});

test('таймер фокуса: реальное время, через полночь, «планировал 30, ушло 50»', () => {
  const c = fresh();
  c.tasks.push(task('t', { duration: 30 }));
  const mid = new Date(today().getTime()).getTime(); // полночь сегодня
  P.addFocus('t', mid - 10 * 60e3, mid + 40 * 60e3);
  assert.equal(c.log[dayKey(-1)].fz.t, 600);
  assert.equal(c.log[dayKey(0)].fz.t, 2400);
  assert.equal(c.tasks[0].spent, 3000);
  const L = P.focusByTask(dayKey(-1), dayKey(0));
  assert.deepEqual([L[0].plan, Math.round(L[0].total / 60)], [30, 50]);
  // запуск и остановка через действия: время берётся от момента запуска
  c.focus.run = { task: 't', start: Date.now() - 25 * 60e3, sig: 0 };
  ACTIONS['fc-stop']();
  assert.equal(c.focus.run, null);
  assert.ok(Math.abs(c.tasks[0].spent - 3000 - 1500) <= 2);
  // забыли остановить: спросить, записать одно помодоро
  c.focus.run = { task: 't', start: Date.now() - 6 * 3600e3, sig: 0 };
  ACTIONS['fc-stop']();
  assert.ok(c.focus.run, 'сначала вопрос');
  assert.match(MODAL.innerHTML, /одно помодоро/);
  const before = c.tasks[0].spent;
  ACTIONS['fc-stop-ok']({ dataset: { v: 'pomo' } });
  assert.equal(c.tasks[0].spent - before, 25 * 60);
});

test('таймер переживает перезапуск: запуск хранится в конфигурации и в копии', () => {
  const c = fresh(); c.tasks.push(task('t'));
  ACTIONS['fc-start']({ dataset: { v: 't' } });
  const back = normalize(JSON.parse(JSON.stringify(c)));
  assert.equal(back.focus.run.task, 't');
  assert.equal(back.focus.run.start, c.focus.run.start);
});

test('дневник: связи только при достаточных данных, с числом дней и без слова «причина»', () => {
  const c = since(fresh(), -20);
  c.schedule.push(sched('Дело', '10:00', '11:00'), sched('Дело2', '12:00', '13:00'));
  for (let i = 1; i <= 10; i++) dayLog(dayKey(-i), true).j = { sleepH: 6 };
  freezePast();
  let r = P.correlations();
  assert.equal(r.list.find(x => x.id === 'sleepH').ok, false, 'одна группа — связи нет');
  for (let i = 1; i <= 20; i++) { const lg = dayLog(dayKey(-i), true); lg.j = { sleepH: i <= 8 ? 6 : 8, mood: 3 }; lg.s = i <= 8 ? { 's_Дело': 1 } : { 's_Дело': 1, 's_Дело2': 1 }; }
  r = P.correlations();
  const s = r.list.find(x => x.id === 'sleepH');
  assert.equal(s.ok, true);
  assert.deepEqual([s.pa, s.pb, s.used], [50, 100, 20]);
  assert.equal(r.list.find(x => x.id === 'mood').ok, false);
  const html = U.viewJournal();
  assert.match(html, /на 50 пунктов меньше/);
  assert.match(html, /Посчитано по 20 дням/);
  assert.match(html, /не доказательство причины/);
});

test('трекеры: по умолчанию, значения, отдельное скрытие, старые копии', () => {
  const c = fresh();
  assert.deepEqual(c.trackers.map(t => t.id), DEFAULT_TRACKERS.map(t => t.id));
  const T = dayKey(0);
  U.TCHANGES['t-val']({ dataset: { d: T, v: 'water' }, value: '1,5' });
  assert.equal(P.tval(T, 'water'), 1.5);
  U.TCHANGES['trk-sw']({ dataset: { v: 'weight' }, checked: false });
  assert.equal(c.trackers.find(t => t.id === 'weight').off, true);
  const html = U.viewTrackers();
  assert.match(html, /Выберите, за чем следить/); U.TCHANGES['trk-sw']({ dataset: { v: 'water' }, checked: true }); const h2 = U.viewTrackers();
  assert.doesNotMatch(h2, /<h2>Вес<\/h2>/); assert.match(h2, /<h2>Вода/); assert.match(h2, /Ещё можно добавить/);
  assert.doesNotMatch(html, /ИМТ|норм[аы] веса|ожирен|похуде/i, 'вес без оценок и советов');
  const back = normalize(JSON.parse(JSON.stringify(c)));
  assert.equal(back.log[T].t.water, 1.5);
  assert.equal(back.trackers.find(t => t.id === 'weight').off, true);
  assert.deepEqual(normalize({ format: 'winter-arc', version: 1 }).trackers.map(t => t.id), DEFAULT_TRACKERS.map(t => t.id));
});

test('еженедельный обзор: когда показывать, что проседает, план на неделю', () => {
  const c = since(fresh(), -13);
  const now = new Date(); c.review = { day: now.getDay(), time: '00:00', last: '' };
  assert.equal(P.reviewDue(now), true);
  c.review.last = key(today());
  assert.equal(P.reviewDue(now), false, 'уже пройден сегодня');
  c.review.last = '';
  assert.ok(remindersBetween(+today(), +today() + 864e5 - 1).some(r => r.kind === 'review'));
  c.habits.push({ id: 'h', title: 'Вода', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
  for (let i = 7; i <= 13; i++) dayLog(dayKey(-i), true).h.h = 1; // прошлая неделя — 100%
  dayLog(dayKey(-1), true).h.h = 1;
  c.goals.push(goal({ touched: Date.now() - 10 * 864e5 }), goal({ id: 'g2', touched: Date.now() }));
  const d = P.reviewData();
  assert.equal(d.habits.length, 1);
  assert.equal(d.stalled.map(g => g.id).join(), 'g');
  const ids = U.planLines('пн 19:00 тренировка\nотчёт до пятницы\n\nкупить подарок');
  assert.equal(ids.length, 3);
  assert.equal(c.events.length, 1);
  assert.equal(c.tasks.length, 2);
});

test('сезон: три этапа, лучшая серия, значки, итоги', () => {
  const c = since(fresh(), -10);
  c.settings.season = { start: dayKey(-29), end: dayKey(60) };
  c.schedule.push(sched('Дело', '10:00', '11:00'));
  for (let i = 1; i <= 10; i++) dayLog(dayKey(-i), true).s['s_Дело'] = 1;
  freezePast();
  const si = P.season();
  assert.equal(si.stages.length, 3);
  assert.equal(si.stages[0].st, 'now');
  assert.equal(si.best, 10);
  assert.equal(si.perfect, 10);
  const B = P.badges(si);
  assert.ok(B.find(b => b.id === 'streak7').got);
  assert.equal(B.find(b => b.id === 'streak14').got, false);
  assert.ok(B.find(b => b.id === 'perfect10').got);
  const html = U.viewSeason();
  assert.match(html, /Итоги сезона/);
  assert.match(html, /Серия 7 дней/);
});

test('старая копия без новых полей открывается, данные этапа 3 сохраняются в копии', () => {
  const old = normalize({ format: 'winter-arc', version: 1, goals: [{ id: 'g', title: 'Старая цель', progress: 30 }], log: { '2025-01-01': { s: {}, h: {} } } });
  assert.equal(old.goals[0].progress, 30);
  assert.ok(old.goals[0].touched > 0);
  assert.deepEqual(old.review, { day: 0, time: '19:00', last: '' });
  assert.equal(old.focus.run, null);
  const c = fresh(); dayLog(dayKey(-1), true).j = { mood: 4, sleepH: 7.5 }; dayLog(dayKey(-1), true).fz = { t: 600 };
  const back = normalize(JSON.parse(JSON.stringify(c)));
  assert.deepEqual(back.log[dayKey(-1)].j, { mood: 4, sleepH: 7.5 });
  assert.deepEqual(back.log[dayKey(-1)].fz, { t: 600 });
});
