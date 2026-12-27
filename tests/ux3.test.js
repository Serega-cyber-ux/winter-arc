// Этап 3 (UX): «Просто» и «Всё сразу», чистый экран старта, подсказки о функциях, «Распланировать», просьба о копии.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
{ const d = new Date(); d.setHours(12, 0, 0, 0); mock.timers.enable({ apis: ['Date'], now: d }); }
await import('./dom.js');
const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { S, dayLog, normalize } = await import('../js/store.js');
const F = await import('../js/features.js');
const ST = await import('../js/start.js');
const V = await import('../js/views.js');
const SEC = await import('../js/sections.js');
const { UI, ACTIONS } = await import('../js/ui.js');
await import('../js/forms.js'); await import('../js/planning.js');
UI.render = () => {};
const T = dayKey(0), J = x => JSON.parse(JSON.stringify(x));
const act = (a, dataset = {}) => ACTIONS[a]({ dataset });
const home = () => { UI.day = T; return V.viewHome(); };
const start = () => { UI.startStep = 0; UI.startActive = false; UI.startMode = ''; return fresh(); };
const task = (id, x = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, ...x });
const ON = ['schedule', 'tasks', 'habits', 'calendar', 'stats', 'challenge', 'quick', 'carry', 'notify', 'autoplan', 'h-tiles', 'h-next', 'h-check', 'h-habits'];
const OFF = ['goals', 'journal', 'trackers', 'focus', 'review', 'templates', 'recur', 'subtasks', 'goalauto', 'h-goals', 'h-journal', 'h-free', 'look', 'ai'];

test('7. последний шаг старта — «Просто» или «Всё сразу», по умолчанию «Просто»', () => {
  const c = start(); assert.equal(ST.STEPS.at(-1).id, 'mode'); home();
  for (let i = 1; i < ST.STEPS.length; i++) act('start-skip');
  const h = home(); assert.match(h, /Просто/); assert.match(h, /Всё сразу/); assert.match(h, /class="btn mode on"[^>]*data-v="simple"/);
  act('start-next'); assert.equal(ST.needsStart(), false);
  ON.forEach(id => assert.equal(F.isOn(id), true, id + ' включено')); OFF.forEach(id => assert.equal(F.isOn(id), false, id + ' выключено'));
  assert.equal(F.tabOn('data'), true); assert.equal(c.profile.mode, 'simple');
  assert.match(SEC.viewSettings(), /data-v="journal"/, 'выключенное видно в «Настройках»');
});
test('7. «Всё сразу»: включено всё, кроме «Свободного времени» на главной', () => {
  const c = start(); home(); for (let i = 1; i < ST.STEPS.length; i++) act('start-skip');
  act('start-mode', { v: 'all' }); act('start-next'); assert.deepEqual(c.features, { 'h-free': false }); assert.equal(c.profile.mode, 'all');
});
test('7. пропустил весь старт — «Просто»; пропустил последний шаг — тоже', () => {
  start(); home(); act('start-skip-all'); assert.equal(F.isOn('journal'), false); assert.equal(F.isOn('tasks'), true);
  start(); home(); for (let i = 0; i < ST.STEPS.length; i++) act('start-skip'); assert.equal(F.isOn('journal'), false);
});
test('7. перезагрузка посреди старта: старт продолжается с того же шага, режим не теряется', () => {
  const c = start(); home(); act('start-skip'); act('start-skip'); ST.applyStep('habits', { titles: ['Зарядка'] }); act('start-skip');
  S.cfg = normalize(J(c)); UI.startActive = false; UI.startStep = 0;
  assert.equal(ST.needsStart(), true); assert.match(home(), /Шаг 4 из/);
});
test('7. существующим пользователям и старым копиям ничего не выключается', () => {
  const c = start(); c.habits.push({ id: 'h', title: 'Вода', cat: 'other', days: [1], remindAt: '' }); c.features = { goals: false };
  const o = J(c); delete o.profile.tips; S.cfg = normalize(o); home();
  assert.deepEqual(S.cfg.features, { goals: false }); assert.equal(ST.needsStart(), false); assert.match(home(), /Свободное время/);
});
test('8. пока идёт старт — только карточка старта и ссылки на восстановление и импорт', () => {
  start(); assert.match(home(), /id="intro"[\s\S]*data-a="restore"[\s\S]*data-v="data"/, 'сначала вступление'); act('start-go'); const h = home(); assert.match(h, /id="start"/); assert.match(h, /data-a="restore"/); assert.match(h, /data-v="data"/);
  for (const s of ['class="pline', 'id="q-in"', 'id="plan"', 'Свободное время', 'Как день?', 'Система готова']) assert.ok(!h.includes(s), 'нет: ' + s);
});

const simple = n => { const c = since(start(), -n); home(); act('start-skip-all'); c.hist.start = dayKey(-n); c.meta.lastBackup = Date.now(); return c; };
const hint = () => (/id="fhint"[^>]*data-f="(\w+)"/.exec(home()) || [])[1] || '';
const next = () => { Object.values(S.cfg.profile.hints).forEach(h => { h.d = dayKey(-1); }); };
test('9. подсказки: дневник после 3 дней, цели после 5 задач, фокус при задаче от 45 минут; одна в день, каждая один раз', () => {
  const c = simple(4); assert.equal(hint(), '');
  dayLog(T, true).note = 'x'; dayLog(dayKey(-1), true).note = 'x'; assert.equal(hint(), ''); dayLog(dayKey(-2), true).note = 'x';
  c.tasks.push(task('big', { duration: 45 })); for (let i = 0; i < 5; i++) c.tasks.push(task('d' + i, { done: true, doneAt: Date.now() }));
  const a = hint(); assert.equal(a, 'journal'); assert.equal(hint(), a, 'та же подсказка весь день');
  act('hint-no', { v: a }); assert.equal(hint(), '', 'сегодня больше не предлагаем');
  next(); assert.equal(hint(), 'goals'); act('hint-on', { v: 'goals' }); assert.equal(F.isOn('goals'), true); assert.equal(F.isOn('h-goals'), true); assert.equal(hint(), '');
  next(); assert.equal(hint(), 'focus'); next(); assert.equal(hint(), '', 'показали один раз'); S.cfg = normalize(J(c)); assert.equal(hint(), '');
  assert.equal(F.isOn('journal'), false);
});
test('9. тем, кто убрал функцию сам (не «Просто»), подсказок нет', () => {
  const c = since(fresh(), -5); c.profile.tips = ['start']; c.features.focus = false; c.tasks.push(task('big', { duration: 90 })); assert.equal(hint(), '');
});
test('10. «Распланировать задачи» на главной — когда без плана 3 задачи и больше; в «Задачах» всегда', () => {
  const c = simple(1); const b = h => h.includes('data-a="autoplan"');
  assert.equal(b(V.viewTasks()), true);
  c.tasks.push(task('1'), task('2'), task('3', { plan: { date: T, start: '' } }), task('4', { done: true, doneAt: 1 })); assert.equal(b(home()), false); assert.equal(b(V.viewTasks()), true);
  c.tasks.push(task('5')); assert.equal(b(home()), true);
});
test('11. просьба о копии: через 2 дня или после 10 записей, а не сразу; с синхронизацией — реже', () => {
  const ask = () => home().includes('data-a="backup-one"'), c = simple(0); c.meta.lastBackup = 0; c.tasks.push(task('1'));
  assert.equal(ask(), false, 'сразу после старта не просим');
  for (let i = 0; i < 9; i++) c.tasks.push(task('n' + i)); assert.equal(ask(), true, '10 записей');
  c.tasks.length = 1; c.hist.start = dayKey(-1); assert.equal(ask(), false); c.hist.start = dayKey(-2); assert.equal(ask(), true, '2 дня');
  c.meta.lastBackup = Date.now() - 5 * 864e5; assert.equal(ask(), true);
  localStorage.setItem('wa3:sync', JSON.stringify({ on: true })); assert.equal(ask(), false, 'есть синхронизация — реже');
  c.meta.lastBackup = Date.now() - 15 * 864e5; assert.equal(ask(), true, 'но совсем не убираем'); localStorage.removeItem('wa3:sync');
});
test('7. посреди старта восстановили копию или подключили синхронизацию — старт прекращается, функции чужих данных не выключаются', () => {
  start(); home(); act('start-skip'); const c = fresh(); c.habits.push({ id: 'h', title: 'Вода', cat: 'other', days: [1], remindAt: '' }); S.cfg = c;
  assert.equal(ST.needsStart(), false); assert.ok(!home().includes('id="start"')); assert.deepEqual(c.features, {});
});
