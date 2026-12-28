import test from 'node:test';
import assert from 'node:assert/strict';

const el = () => ({ innerHTML: '', textContent: '', dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, append() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, addEventListener() {}, focus() {}, scrollTo() {} });
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const NODES = { '#modal': el(), '#toasts': el() };
globalThis.document = { documentElement: el(), body: el(), createElement: el, querySelector: s => NODES[s] || null, querySelectorAll: () => [], addEventListener() {}, getElementById: () => null };
const { S, normalize, dayLog } = await import('../js/store.js');
const { viewDirs, active, dirsHint } = await import('../js/dirs.js');
const { streakCard, moodCard, pickAct, leftToday } = await import('../js/streakui.js');
const { ACTIONS, UI } = await import('../js/ui.js');
const { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { setEasy, streakInfo, trackMoves } = await import('../js/schedule.js');
const { notifySimple } = await import('../js/notifysettings.js');
const { fresh, dayKey, ALL } = await import('./helpers.js');

const T = dayKey(0), d = (id, extra = {}) => ({ id, title: 'Н ' + id, goal: 'g', why: 'w', measure: 'm', mine: 'yes', state: 'active', created: T, closed: '', ...extra });
const h = (id, extra = {}) => ({ id, title: 'П ' + id, cat: 'other', days: ALL, remindAt: '', important: false, ...extra });
const ready = () => { const c = fresh(); c.profile.tips = ['start']; UI.render = () => {}; return c; };

test('направления: активных не больше трёх, четвёртое — только после освобождения места', () => {
  const c = ready(); c.dirs = [d('1'), d('2'), d('3'), d('4', { state: 'arch', closed: T })];
  ACTIONS['dir-back']({ dataset: { v: '4' } }); assert.equal(active().length, 3); assert.equal(c.dirs[3].state, 'arch');
  ACTIONS['dir-close']({ dataset: { v: '1', m: 'done' } }); assert.equal(c.dirs[0].state, 'done'); assert.deepEqual(active().map(x => x.id), ['2', '3', '4'], 'место освободилось — выбранное вернулось');
  assert.match(viewDirs(), /Завершённые и архив: 1/);
});
test('пустые состояния: направлений нет; подсказка на главной — один раз', () => {
  const c = ready(); assert.match(viewDirs(), /Выбрать первое/); assert.match(dirsHint(), /Три направления года/); ACTIONS['dirs-hint-no'](); assert.equal(dirsHint(), ''); assert.ok(c);
});
test('старые записи без новых полей после проверки не меняются, новые — сохраняются', () => {
  const c = ready(); c.habits = [h('a'), h('b', { dir: 'd1', min: '5 минут' })]; c.tasks = [{ id: 't', title: 'Т', dir: 'd1' }]; c.dirs = [d('d1')];
  const n = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(n.habits[0], h('a')); assert.equal(n.habits[1].min, '5 минут'); assert.equal(n.habits[1].dir, 'd1'); assert.equal(n.tasks[0].dir, 'd1'); assert.deepEqual(n.dirs, c.dirs);
});
test('синхронизация переносит направления, минимум и серию; незнакомые записи новой версии не удаляются', () => {
  const c = ready(); c.dirs = [d('d1')]; c.run = { from: T, n: 4 }; Object.assign(dayLog(T, true), { h: { a: 1 }, m: { a: 1 }, ok: 1, low: 1 });
  const x = normalize(unflatten(c.meta.id, flatten(c), null, () => fresh())); assert.deepEqual(x.dirs, c.dirs); assert.deepEqual(x.run, c.run); assert.equal(x.log[T].ok, 1); assert.equal(x.log[T].low, 1); assert.deepEqual(x.log[T].m, { a: 1 });
  S.cfg = c; for (const k of flatten(c).keys()) assert.equal(known(k), true, k);
  assert.equal(known('c/1/i/newlist/5'), false); assert.equal(known(`c/1/l/${T}/audit`), false); assert.equal(known('c/1/k/newfield'), false);
});
test('карточка «под угрозой»: таймер и минимальное действие; после срыва — новый старт', () => {
  const c = ready(); c.dirs = [d('d1')]; c.habits = [h('x'), h('full', { dir: 'd1' }), h('a', { dir: 'd1', min: '10 минут' })]; c.run = { from: dayKey(-1), n: 12 }; c.hist.start = dayKey(-30); trackMoves();
  assert.equal(pickAct().id, 'a'); let s = streakCard(); assert.match(s, /под угрозой: 12 дней/); assert.match(s, /data-left/); assert.match(s, /data-a="do-min"[^>]*data-v="a"/);
  ACTIONS['do-min']({ dataset: { k: 'habit', v: 'a' } }); assert.equal(streakInfo().n, 13); assert.equal(streakCard(), ''); assert.equal(c.log[T].m.a, 1);
  c.log = {}; c.run = { from: dayKey(-2), n: 12 }; c.hist.start = dayKey(-2); // перерыв короче трёх дней: карточки возвращения нет
  s = streakCard(); assert.match(s, /Срыв. Серия: 0/); ACTIONS['streak-start'](); assert.equal(streakCard(), '');
});
test('карточка «под угрозой» без минимумов и без дел: понятно, что делать', () => {
  const c = ready(); c.run = { from: dayKey(-1), n: 3 }; assert.match(streakCard(), /Добавить действие/);
  c.habits = [h('1'), h('2'), h('3')]; assert.match(streakCard(), /Задать минимум/);
});
test('«Нет настроения» и время до конца дня', () => {
  const c = ready(); assert.equal(moodCard(), '', 'нечего делать — нет и карточки'); c.habits = [h('a', { min: '5 минут' })]; assert.match(moodCard(), /data-a="mood-on"/); setEasy(T, true); assert.match(moodCard(), /Вернуть полный/);
  assert.equal(leftToday(new Date(2026, 2, 1, 18, 48)), '5 ч 12 мин'); assert.equal(leftToday(new Date(2026, 2, 1, 23, 59, 30)), '1 мин'); assert.equal(leftToday(new Date(2026, 2, 1, 21, 0)), '3 ч');
});
test('уведомления: включён один переключатель из трёх', () => { const c = ready(); Object.assign(c.settings.notify, { morning: '08:00', evening: '21:30' }); assert.equal((notifySimple().match(/checked/g) || []).length, 1); });
