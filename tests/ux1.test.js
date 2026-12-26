// Этап 1 (UX): порядок главной, «Срочно», один расчёт процента, «На завтра» с отменой, полученные значки.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
{ const d = new Date(); d.setHours(12, 0, 0, 0); mock.timers.enable({ apis: ['Date'], now: d }); }
await import('./dom.js');
const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { S, save, dayLog, normalize } = await import('../js/store.js');
const { dayProgress, streak, setDayOff, dayItems } = await import('../js/schedule.js');
const { UI, ACTIONS } = await import('../js/ui.js');
const V = await import('../js/views.js');
const P = await import('../js/progress.js');
const PU = await import('../js/progressui.js');
const M = await import('../js/syncmodel.js');
await import('../js/forms.js'); await import('../js/planning.js');
const X = await import('../js/tomorrow.js').catch(() => ({}));
UI.render = () => {};

const T = dayKey(0), TM = dayKey(1), Y = dayKey(-1);
const task = (id, x = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, ...x });
const ev = (id, date, start = '15:00', end = '16:00', x = {}) => ({ id, title: 'Дело ' + id, cat: 'other', type: 'activity', date, start, end, note: '', remind: null, important: false, ...x });
const habit = id => ({ id, title: 'Привычка ' + id, cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
const act = (a, dataset = {}) => ACTIONS[a]({ dataset });
const home = () => { UI.day = T; return V.viewHome(); };
const pq = k => { const q = dayProgress(k); return [q.done, q.total]; };
const ready = c => { c.profile.tips = ['start']; c.meta.lastBackup = Date.now(); return c; };

/* ---------- 1. порядок главной ---------- */
test('1. главная: строка прогресса → быстрый ввод → сейчас и далее → план → привычки → остальное', () => {
  const c = ready(since(fresh(), -3)); c.habits.push(habit('h')); c.schedule.push(sched('Бег', '18:00', '19:00')); c.rules.push('Правило'); c.meta.lastBackup = 0;
  const h = home(), at = s => { const i = h.indexOf(s); assert.ok(i >= 0, 'есть ' + s); return i; };
  const L = [at('class="pline'), at('id="q-in"'), at('id="nownext"'), at('id="plan"'), at('id="home-habits"'), at('data-a="backup-one"'), at('Правила дня')];
  assert.deepEqual([...L].sort((a, b) => a - b), L);
  assert.ok(!h.includes('class="tiles"'), 'больших плиток нет');
});
test('1. строка прогресса: процент дня, серия, день сезона; нажатие открывает статистику', () => {
  const c = ready(since(fresh(), -3)); c.schedule.push(sched('А', '08:00', '09:00'), sched('Б', '10:00', '11:00')); dayLog(T, true).s['s_А'] = 1;
  const line = /<(button|div)[^>]*class="pline[\s\S]*?<\/\1>/.exec(home())[0];
  assert.match(line, /data-a="go" data-v="stats"/); assert.match(line, /50%/); assert.match(line, /1 из 2/); assert.match(line, /сезон/i);
  c.features['h-tiles'] = false; assert.ok(!home().includes('class="pline'), 'настройка «Сводка дня» действует');
});
test('1. подсказка под быстрым вводом — только первые несколько раз', () => {
  ready(fresh()); localStorage.removeItem('wa3:q-used');
  assert.match(home(), /class="card quick hint"/);
  localStorage.setItem('wa3:q-used', '3'); assert.match(home(), /class="card quick"/);
});

/* ---------- 2. срочно ---------- */
const urgent = h => { const m = /<div class="card" id="urgent">[\s\S]*?(?=<div class="card" id="plan">)/.exec(h); return m ? m[0] : ''; };
const plan = h => h.slice(h.indexOf('id="plan"'));
test('2. «Срочно»: просроченные и со сроком сегодня; без повтора в плане; нет срочного — нет блока', () => {
  const c = ready(fresh()); c.tasks.push(task('a', { due: Y }), task('b', { due: T }), task('v', { due: TM }), task('g', { due: Y, done: true, doneAt: 1 }));
  let u = urgent(home());
  assert.match(u, /Задача a/); assert.match(u, /Задача b/); assert.ok(!/Задача [vg]/.test(u)); assert.match(u, /просрочено 1 день/);
  c.tasks[1].plan = { date: T, start: '15:00' };
  const h = home(); assert.equal(h.split('data-v="b"').length > 1, true);
  assert.ok(urgent(h).includes('Задача b') !== plan(h).includes('Задача b'), 'задача ровно в одном из блоков');
  c.tasks = []; assert.equal(urgent(home()), '');
  c.tasks.push(task('a', { due: Y })); c.features.tasks = false; assert.equal(urgent(home()), '', 'задачи выключены');
});
test('2. «Срочно»: действия «Сегодня», «Завтра», «Готово» и отмена', () => {
  const c = ready(fresh()); c.tasks.push(task('a', { due: Y, plan: { date: Y, start: '10:00' } })); save();
  act('move-today', { v: 'a' }); assert.equal(c.tasks[0].plan.date, T); assert.ok(plan(home()).includes('Задача a')); assert.equal(urgent(home()), '');
  act('undo-last'); assert.deepEqual(c.tasks[0].plan, { date: Y, start: '10:00' });
  act('move-tomorrow', { k: 'task', v: 'a' }); assert.deepEqual(c.tasks[0].plan, { date: TM, start: '10:00' }); assert.equal(urgent(home()), '', 'решено на завтра — сегодня не торопит');
  act('undo-last'); act('urgent-done', { v: 'a' }); assert.equal(c.tasks[0].done, true);
  act('undo-last'); assert.equal(c.tasks[0].done, false); assert.equal(c.tasks[0].doneAt, 0);
});
test('2. «Срочно»: больше трёх задач сворачивается', () => {
  const c = ready(fresh()); for (let i = 1; i <= 5; i++) c.tasks.push(task('n' + i, { due: Y }));
  UI.urgAll = false; let u = urgent(home()); assert.equal((u.match(/Задача n/g) || []).length, 3); assert.match(u, /Ещё 2/);
  act('urgent-all'); assert.equal((urgent(home()).match(/Задача n/g) || []).length, 5); UI.urgAll = false;
});

/* ---------- 3. один расчёт процента ---------- */
// День −1: 1 из 10 (10%), день −2: 1 из 2 (50%), сегодня 0 из 2: доля дел 2/14 = 14%, среднее по дням 20%.
function uneven() {
  const c = ready(since(fresh(), -2)); c.settings.season = { start: dayKey(-2), end: dayKey(60) };
  for (let i = 0; i < 10; i++) c.events.push(ev('y' + i, Y)); dayLog(Y, true).s.y0 = 1;
  for (let i = 0; i < 2; i++) c.events.push(ev('p' + i, dayKey(-2)), ev('t' + i, T)); dayLog(dayKey(-2), true).s.p0 = 1;
  return c;
}
test('3. «Статистика», «Сезон», этап и обзор недели дают один процент — среднее по дням', () => {
  uneven();
  assert.equal(P.season().p, 20); assert.equal(P.season().stages[0].p, 20); assert.equal(P.reviewData().p, 20);
  assert.match(V.viewStats(), /<b>20%<\/b><span>Среднее по дням/);
  assert.match(PU.viewSeason(), /<b>20%<\/b><span>Среднее по дням/);
});
test('3. отдых, болезнь и дни до начала в среднее не входят', () => {
  const c = uneven(); setDayOff(Y, 'rest'); assert.equal(P.season().p, 25); assert.equal(P.reviewData().p, 25); assert.match(V.viewStats(), /<b>25%<\/b>/);
  setDayOff(Y, 'sick'); assert.equal(P.season().p, 25);
  c.hist.start = Y; setDayOff(Y, ''); assert.equal(P.season().p, 5); assert.match(V.viewStats(), /<b>5%<\/b>/);
});
test('3. полученный значок остаётся: после «Убрать выполненные», в копии и при синхронизации', () => {
  globalThis.confirm = () => true;
  const c = ready(since(fresh(), -5)); c.settings.season = { start: dayKey(-5), end: dayKey(60) };
  for (let i = 0; i < 10; i++) c.tasks.push(task('d' + i, { done: true, doneAt: Date.now() }));
  const got = () => P.badges().filter(b => b.got).map(b => b.id);
  assert.ok(got().includes('tasks10'));
  act('clear-done'); assert.equal(c.tasks.length, 0); assert.ok(got().includes('tasks10'), 'значок не отобран');
  const back = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(back.log[T].bg, c.log[T].bg);
  const two = normalize(M.unflatten(c.meta.id, M.flatten(c), null, () => normalize(JSON.parse(JSON.stringify(c))))); assert.deepEqual(two.log[T].bg, c.log[T].bg);
  S.cfg.settings.season = { start: TM, end: dayKey(90) }; assert.deepEqual(got(), [], 'новый сезон начинается без старых значков');
});

/* ---------- 4. на завтра ---------- */
test('4. кнопка «На завтра» — у разовых дел и задач, не у регулярных, выполненных и завтрашних', () => {
  const c = ready(fresh()); c.schedule.push(sched('Рег', '08:00', '09:00')); c.events.push(ev('e', T), ev('ok', T)); dayLog(T, true).s.ok = 1; c.tasks.push(task('t', { plan: { date: T, start: '' } }), task('z', { plan: { date: TM, start: '' } }));
  const btn = (h, id) => new RegExp(`data-a="move-tomorrow"[^>]*data-v="${id}"`).test(h), h = home();
  assert.ok(btn(h, 'e')); assert.ok(btn(h, 't')); assert.ok(!btn(h, 's_Рег')); assert.ok(!btn(h, 'ok'));
  const v = V.viewTasks(); assert.ok(btn(v, 't')); assert.ok(!btn(v, 'z'));
});
test('4. «На завтра»: время сохраняется, процент сегодня не растёт, отмена возвращает', () => {
  const c = ready(fresh()); c.events.push(ev('e', T), ev('ok', T, '09:00', '10:00')); dayLog(T, true).s.ok = 1; c.tasks.push(task('t', { plan: { date: T, start: '17:00' } })); save();
  assert.deepEqual(pq(T), [1, 3]);
  act('move-tomorrow', { k: 'event', v: 'e' }); assert.equal(c.events[0].date, TM); assert.equal(c.events[0].start, '15:00'); assert.deepEqual(pq(T), [1, 3]);
  act('move-tomorrow', { k: 'task', v: 't' }); assert.deepEqual(c.tasks[0].plan, { date: TM, start: '17:00' }); assert.deepEqual(pq(T), [1, 3]);
  act('undo-last'); assert.deepEqual(c.tasks[0].plan, { date: T, start: '17:00' }); assert.deepEqual(pq(T), [1, 3]); assert.equal(dayItems(TM).length, 1);
});
test('4. если завтра в это время занято — предупреждение', () => {
  const c = ready(fresh()); c.schedule.push(sched('Врач', '15:30', '16:30')); c.events.push(ev('e', T), ev('f', T, '18:00', '19:00'));
  assert.match(X.moveTomorrow('event', 'e').warn, /Врач/); assert.equal(c.events[0].date, TM);
  assert.equal(X.moveTomorrow('event', 'f').warn, '');
});
