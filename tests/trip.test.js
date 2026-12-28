import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig } = await import('../js/store.js');
const SC = await import('../js/schedule.js'), TR = await import('../js/trip.js'), { remindersBetween } = await import('../js/remind.js'), { monthFacts } = await import('../js/month.js');
const { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const J = n => '2026-06-' + String(n).padStart(2, '0');
// Привычка каждый день; 1–5 июня засчитаны. 1 июня 2026 — понедельник.
const setup = () => { const c = fresh(); c.hist = { from: '', to: '', start: J(1) }; c.run = { from: J(1), n: 0 }; c.habits = [{ id: 'a', title: 'Вода', cat: 'other', days: ALL, remindAt: '20:00', important: false }]; for (let i = 1; i <= 5; i++) c.log[J(i)] = { s: {}, h: { a: 1 }, ok: 1 }; return c; };

test('отпуск: серия стоит на паузе и продолжается после него', () => {
  let c; at(J(5), () => { c = setup(); TR.setTrip(null, J(6), J(12)); assert.deepEqual(TR.trips(), [{ from: J(6), to: J(12) }]); assert.equal(SC.streak(), 5); });
  at(J(9), () => { const s = SC.streakInfo(); assert.deepEqual([s.n, s.status], [5, 'ok']); assert.equal(SC.dayProgress(J(9)).total, 0, 'в проценты не входит'); });
  at(J(13), () => { const s = SC.streakInfo(); assert.deepEqual([s.n, s.status], [5, 'ok']); c.log[J(13)] = { s: {}, h: { a: 1 }, ok: 1 }; assert.equal(SC.streak(), 6); });
  at(J(15), () => { delete c.log[J(13)]; assert.equal(SC.streakInfo().status, 'lost', 'после отпуска пропуски считаются как обычно'); });
});
test('обычный день отдыха серию по-прежнему не защищает', () => { let c; at(J(5), () => { c = setup(); SC.setDayOff(J(6), 'rest'); SC.setDayOff(J(7), 'rest'); }); at(J(8), () => assert.equal(SC.streakInfo().status, 'lost')); });
test('сделанное в отпуске засчитывается', () => { let c; at(J(5), () => { c = setup(); TR.setTrip(null, J(6), J(12)); }); at(J(8), () => { c.log[J(8)].h.a = 1; assert.equal(SC.streak(), 6); }); });
test('пропуск перед отпуском: угроза ждёт до возвращения', () => {
  let c; at(J(5), () => { c = setup(); delete c.log[J(5)]; TR.setTrip(null, J(6), J(12)); }); at(J(8), () => { assert.equal(SC.streakInfo().status, 'ok'); assert.equal(SC.riskDay(), J(13)); }); at(J(13), () => assert.equal(SC.streakInfo().status, 'risk'));
});
test('уведомления: в отпуске молчат, кроме «Важное»; предупреждение о серии — после него', () => at(J(5), () => {
  const c = setup(); c.habits.push({ ...c.habits[0], id: 'b', title: 'Таблетка', important: true }); assert.equal(SC.riskDay(), J(7)); TR.setTrip(null, J(6), J(12)); assert.equal(SC.riskDay(), J(14));
  const R = remindersBetween(+new Date(J(6) + 'T00:00:00'), +new Date(J(12) + 'T23:59:00')); assert.ok(R.length === 7 && R.every(r => r.itemId === 'b'));
}));
test('изменить, закончить раньше, отменить и вернуть', () => {
  let c; at(J(5), () => { c = setup(); SC.setDayOff(J(7), 'sick'); const back = TR.setTrip(null, J(6), J(12)); back(); assert.equal(TR.trips().length, 0); assert.equal(SC.dayOff(J(7)), 'sick'); assert.equal(SC.dayOff(J(6)), ''); TR.setTrip(null, J(6), J(12)); });
  at(J(9), () => { TR.setTrip(TR.tripAt(J(9)), J(6), J(10)); assert.deepEqual(TR.trips(), [{ from: J(6), to: J(10) }]); TR.setTrip(TR.tripAt(J(9)), '', ''); assert.equal(TR.trips().length, 0); assert.equal(SC.tripOn(J(8)), true, 'прошедшие дни остаются отпуском'); assert.equal(SC.dayOff(J(9)), ''); });
});
test('итог месяца и привычка на неделю учитывают отпуск', () => {
  let c; at(J(5), () => { c = setup(); TR.setTrip(null, J(6), J(12)); c.habits.push({ id: 'w', title: 'Бег', cat: 'other', days: ALL, remindAt: '', important: false, week: 3, since: J(1) }); });
  at(J(13), () => { assert.equal(monthFacts('2026-06').days, 5); assert.equal(SC.weekState(c.habits[1], J(8)).need, 1, 'на неделе остался один обычный день'); assert.equal(SC.weekState(c.habits[1], J(1)).need, 3, 'пять дней из семи — три раза'); });
});
test('распределение задач пропускает отпуск', () => at(J(5), () => {
  const c = setup(); c.settings.dayStart = '08:00'; c.settings.dayEnd = '20:00'; TR.setTrip(null, J(5), J(9)); c.tasks = [{ id: 't', title: 'Отчёт', priority: 1, duration: 30, due: '', done: false, plan: null, cat: 'other', goalId: '' }]; assert.equal(SC.autoPlan(14).res[0].plan.date, J(10));
  c.tasks[0].due = J(8); assert.deepEqual(TR.planned(J(5), J(9)), ['Отчёт']);
}));
test('данные: пометка живёт в копии и синхронизации, без «отдыха» — отбрасывается', () => at(J(5), () => {
  const c = setup(); TR.setTrip(null, J(6), J(7)); const x = normalize(JSON.parse(JSON.stringify(c))); assert.equal(x.log[J(6)].tr, 1); assert.deepEqual(x.log[J(6)].off, 'rest');
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); assert.equal(y.log[J(7)].tr, 1); for (const k of flatten(x).keys()) assert.ok(known(k), k);
  c.log[J(6)].off = 'sick'; assert.equal('tr' in normalize(c).log[J(6)], false); SC.setDayOff(J(7), ''); assert.equal(SC.tripOn(J(7)), false);
}));
