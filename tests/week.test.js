import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig } = await import('../js/store.js');
const SC = await import('../js/schedule.js'), { remindersBetween } = await import('../js/remind.js'), Y = await import('../js/year.js');
const { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const W = (id, week, since, extra = {}) => ({ id, title: id, cat: 'other', days: ALL, remindAt: '', important: false, week, since, ...extra });
const setup = (week = 3, since = '2026-06-01') => { const c = fresh(); c.hist = { from: '', to: '', start: '2026-06-01' }; c.habits = [W('a', week, since)]; return c; };
const mark = (c, k) => { (c.log[k] = c.log[k] || { s: {}, h: {} }).h.a = 1; };
// 1 июня 2026 — понедельник.
test('3 раза в неделю: сделано во вторник вместо среды — не пропуск; процент не падает, пока неделю можно закрыть', () => at('2026-06-07T12:00:00', () => {
  const c = setup(); assert.equal(SC.dayProgress('2026-06-01').total, 0, 'понедельник свободен'); assert.deepEqual(SC.optHabits('2026-06-01').map(h => h.id), ['a']);
  for (const d of ['02', '04', '06']) mark(c, '2026-06-' + d); const due = ['01', '02', '03', '04', '05', '06', '07'].map(d => SC.habitDue(c.habits[0], '2026-06-' + d));
  assert.deepEqual(due, [false, true, false, true, false, true, false]); assert.equal(SC.dayProgress('2026-06-02').p, 1); assert.deepEqual(SC.weekState(c.habits[0], '2026-06-07'), { need: 3, done: 3, before: 3, left: 1 });
}));
test('не успел за неделю: пропусков ровно столько, сколько не хватило', () => at('2026-06-07T12:00:00', () => {
  const c = setup(); mark(c, '2026-06-01'); const D = ['01', '02', '03', '04', '05', '06', '07'].map(d => '2026-06-' + d), due = D.filter(k => SC.habitDue(c.habits[0], k)); assert.deepEqual(due, ['2026-06-01', '2026-06-06', '2026-06-07']);
  mark(c, '2026-06-03'); assert.equal(D.filter(k => SC.habitDue(c.habits[0], k)).length, 3, 'отметка задним числом засчитана'); c.log['2026-06-07'] = { s: {}, h: {}, off: 'rest' }; assert.equal(SC.habitDue(c.habits[0], '2026-06-07'), false); assert.equal(SC.habitDue(c.habits[0], '2026-06-06'), true, 'воскресенье — отдых, последний шанс в субботу');
}));
test('первая неделя — меньше нормы; дни до перехода на счёт раз остаются прежними', () => at('2026-06-20T12:00:00', () => {
  const c = setup(3, '2026-06-06'); assert.equal(SC.weekState(c.habits[0], '2026-06-06').need, 1); assert.equal(SC.weekState(c.habits[0], '2026-06-08').need, 3);
  SC.freezePast(); assert.equal(SC.habitDue(c.habits[0], '2026-06-02'), true, 'до перехода привычка стояла каждый день'); assert.equal(SC.habitDue(c.habits[0], '2026-06-08'), false); mark(c, '2026-06-08'); assert.equal(SC.dayProgress('2026-06-08').p, 1);
  const was = SC.dayProgress('2026-06-14').total; assert.equal(was, 1); SC.freezePast(); c.habits = []; assert.equal(SC.dayProgress('2026-06-14').total, was, 'удалённая привычка остаётся в истории');
}));
test('напоминание: приходит, пока недельная норма не набрана', () => at('2026-06-03T08:00:00', () => {
  const c = setup(2); c.habits[0].remindAt = '20:00'; const n = () => remindersBetween(+new Date('2026-06-03T00:00:00'), +new Date('2026-06-07T23:59:00')).filter(r => r.kind === 'habit').length; assert.equal(n(), 5); mark(c, '2026-06-01'); assert.equal(n(), 5); mark(c, '2026-06-02'); assert.equal(n(), 0);
}));
test('данные: неделя и адрес сервера сохраняются в копии и синхронизации, мусор отбрасывается, старые привычки не меняются', () => {
  const c = fresh(); c.habits = [W('a', 3, '2026-06-01'), { id: 'b', title: 'b', cat: 'other', days: [1], remindAt: '', important: false }, W('x', 9, 'нет')]; c.srv = 'https://push.example.workers.dev';
  const x = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual([x.habits[0].week, x.habits[0].since], [3, '2026-06-01']); for (const i of [1, 2]) assert.equal('week' in x.habits[i], false); assert.equal(x.srv, c.srv);
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); assert.equal(y.srv, x.srv); assert.deepEqual(y.habits, x.habits); for (const k of flatten(x).keys()) assert.equal(known(k), true, k);
  const old = emptyConfig(); delete old.srv; assert.equal(normalize(old).srv, null); for (const s of ['http://a.b', 'javascript:1', 5, 'https://a b']) assert.equal(normalize({ ...old, srv: s }).srv, null);
});
test('«Мой год»: «3 раза в неделю» становится привычкой без точных дней', () => { fresh(); assert.deepEqual(Y.habitIdeas({ do: 'бег 3 раза в неделю, созвон раз в неделю, йога два раза в неделю' }).map(x => x.days), ['w3', 'w1', 'w2']); });
