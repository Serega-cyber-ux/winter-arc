import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig } = await import('../js/store.js');
const Sch = await import('../js/schedule.js'), HP = await import('../js/habitpause.js'), { remindersBetween } = await import('../js/remind.js');
const M = await import('../js/month.js'), { yearData } = await import('../js/share.js'), { ACTIONS } = await import('../js/ui.js'), { habitWeeks } = await import('../js/habitweeks.js'), { weekHints } = await import('../js/weekhint.js');
await import('../js/planning.js');
const { flatten, unflatten } = await import('../js/syncmodel.js'), { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s.length > 10 ? s : s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const J = n => '2026-06-' + String(n).padStart(2, '0'); // 1 июня 2026 — понедельник
const hab = (id, x = {}) => ({ id, title: id, cat: 'other', days: ALL, remindAt: '', important: false, ...x });
const setup = (...H) => { const c = fresh(); c.hist = { from: '', to: '', start: J(1) }; c.habits = H; return c; };
const task = (id, date, x = {}) => ({ id, title: id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: { date, start: '' }, done: false, doneAt: 0, sub: [], ...x });

test('пауза: не в плане и не в проценте, потом сама возвращается', () => at(J(10), () => {
  const c = setup(hab('a'), hab('b')), a = c.habits[0]; HP.setPause(a, '7'); assert.deepEqual(a.ps, [{ from: J(10), to: J(16) }]);
  assert.deepEqual(Sch.dayHabits(J(10)).map(h => h.id), ['b']); assert.equal(Sch.habitDue(a, J(16)), false); assert.equal(Sch.habitDue(a, J(17)), true); assert.equal(Sch.habitDue(a, J(9)), true, 'прошлое не меняется');
  c.log[J(10)] = { s: {}, h: { b: 1 } }; assert.equal(Sch.dayProgress(J(10)).p, 1); assert.match(HP.pauseText(a.ps[0]), /вернётся 17 июня/);
  c.log[J(10)].h.a = 1; assert.equal(Sch.dayHabits(J(10)).length, 2, 'уже сделанное сегодня остаётся сделанным');
}));
test('пауза: вернуть в тот же день — следа нет; позже — конец вчера; повторный выбор меняет конец', () => {
  let a; at(J(10), () => { a = setup(hab('a')).habits[0]; HP.setPause(a, 'open'); HP.setPause(a, 'end'); assert.equal('ps' in a, false); HP.setPause(a, 'open'); assert.equal(Sch.habitDue(a, '2027-01-01'), false); });
  at(J(12), () => { HP.setPause(a, '7'); assert.deepEqual(a.ps, [{ from: J(10), to: J(18) }]); HP.setPause(a, 'end'); assert.deepEqual(a.ps, [{ from: J(10), to: J(11) }]); assert.equal(Sch.habitDue(a, J(12)), true); });
});
test('пауза: напоминаний нет, после возвращения — есть', () => at(J(10), () => {
  const c = setup(hab('a', { remindAt: '19:00' })); HP.setPause(c.habits[0], '7'); const L = remindersBetween(+new Date(2026, 5, 10), +new Date(2026, 5, 19)).filter(r => r.kind === 'habit'); assert.deepEqual(L.map(r => r.k), [J(17), J(18)]);
}));
test('пауза у «N раз в неделю»: норма меньше, неделя целиком на паузе не считается, подсказки нет', () => at(J(18), () => {
  const c = setup(hab('w', { week: 3, since: J(1) })), h = c.habits[0]; h.ps = [{ from: J(8), to: J(14) }]; assert.equal(habitWeeks(h)[1].st, 'off');
  h.ps = [{ from: J(18), to: '' }]; assert.equal(Sch.weekState(h, J(18)).need, 2); assert.equal(Sch.habitDue(h, J(18)), false); assert.equal(Sch.optHabits(J(18)).length, 0); assert.equal(weekHints().length, 0);
}));
test('данные: пауза и связь изменения с привычкой сохраняются и синхронизируются, мусор отбрасывается', () => {
  const c = setup(hab('a', { ps: [{ from: J(1), to: '' }, { from: 'x' }, { from: J(5), to: J(2) }] }), hab('b')); c.months = [{ id: '2026-05', a: { real: 'x' }, change: 'Спать', done: '2026-05-31', hab: 'a' }];
  const x = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(x.habits[0].ps, [{ from: J(1), to: '' }]); assert.equal('ps' in x.habits[1], false); assert.equal(x.months[0].hab, 'a');
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); assert.deepEqual(y.habits, x.habits); assert.deepEqual(y.months, x.months);
});
test('изменение: кнопка «Сделать привычкой», пока привычки нет', () => at(J(3), () => {
  const c = setup(); c.months = [{ id: '2026-05', a: { real: 'x' }, change: 'Спать', done: '2026-05-31' }]; assert.match(M.changeCard(), /ch-habit/);
  c.habits = [hab('a')]; c.months[0].hab = 'a'; assert.doesNotMatch(M.changeCard(), /ch-habit/); assert.match(M.changeCard(), /Отмечается в «Привычках»/); c.habits = []; assert.match(M.changeCard(), /ch-habit/);
}));
test('«Не сделано» → разнести: днём с сегодня, вечером с завтра, время без накладок, отмена', () => {
  const go = (t, list) => at(t, () => { const c = setup(); c.tasks = list; ACTIONS.carry({ dataset: { v: 'spread' } }); return c.tasks.map(x => x.plan.date.slice(8) + (x.plan.start ? ' ' + x.plan.start : '')); });
  const L = () => [task('a', J(8)), task('b', J(8)), task('c', J(9), { priority: 1 })]; assert.deepEqual(go(J(10), L()), ['10', '11', '10']); assert.deepEqual(go(J(10) + 'T21:00:00', L()), ['11', '12', '11']);
  assert.deepEqual(go(J(10), [task('a', J(8), { plan: { date: J(8), start: '09:00' } }), task('b', J(8), { plan: { date: J(8), start: '18:00' } }), task('c', J(9), { plan: { date: J(9), start: '09:00' } })]), ['10', '10 18:00', '11 09:00'], 'прошедшее время убирается');
  assert.deepEqual(go(J(10), [task('a', J(8), { plan: { date: J(8), start: '18:00' } }), task('b', J(8), { plan: { date: J(8), start: '18:00' } })]), ['10 18:00', '10'], 'занятое — без времени');
  at(J(10), () => ACTIONS['carry-undo']()); assert.deepEqual(S.cfg.tasks.map(t => t.plan), [{ date: J(8), start: '18:00' }, { date: J(8), start: '18:00' }]);
});
test('картинка года: только цвета и числа', () => at(J(10), () => {
  const c = setup(hab('Секрет')); c.log[J(9)] = { s: {}, h: { Секрет: 1 } }; const d = yearData('2026-06'); assert.equal(d.Y.length, 12); assert.equal(d.live, 1); assert.doesNotMatch(JSON.stringify(d), /Секрет/);
}));
