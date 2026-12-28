import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const H = await import('../js/habitweeks.js'), { setTrip } = await import('../js/trip.js');
const { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const J = n => '2026-06-' + String(n).padStart(2, '0'); // 1 июня 2026 — понедельник
const setup = (since = J(1), marks = []) => { const c = fresh(); c.hist = { from: '', to: '', start: J(1) }; c.habits = [{ id: 'a', title: 'Бег', cat: 'other', days: ALL, remindAt: '', important: false, week: 3, since }]; marks.forEach(n => { c.log[J(n)] = { s: {}, h: { a: 1 } }; }); return c.habits[0]; };
const st = L => L.map(x => `${x.done}/${x.need} ${x.st}`);
test('недели: норма набрана, не набрана, идёт сейчас', () => at(J(24), () => {
  const h = setup(J(1), [1, 3, 5, 8, 15, 16, 17, 18, 22]), L = H.habitWeeks(h); assert.deepEqual(st(L), ['3/3 ok', '1/3 miss', '4/3 ok', '1/3 now']); assert.deepEqual(H.weeksSum(L), { ok: 2, of: 3, run: 1 });
  assert.match(H.weeksRow(h), /Норма набрана: 2 из 3 недель/);
}));
test('текущая неделя входит, как только норма набрана', () => at(J(12), () => { const L = H.habitWeeks(setup(J(1), [1, 2, 3, 8, 9, 10])); assert.deepEqual(H.weeksSum(L), { ok: 2, of: 2, run: 2 }); }));
test('неделя отпуска не портит счёт и не прерывает недели подряд', () => {
  let h; at(J(5), () => { h = setup(J(1), [1, 2, 3, 15, 16, 17]); setTrip(null, J(8), J(14)); }); at(J(23), () => { const L = H.habitWeeks(h); assert.deepEqual(st(L), ['3/3 ok', '0/0 off', '3/3 ok', '0/3 now']); assert.deepEqual(H.weeksSum(L), { ok: 2, of: 2, run: 2 }); });
});
test('недели до перехода не входят, первая неполная — с меньшей нормой, не больше восьми', () => {
  at(J(24), () => assert.deepEqual(st(H.habitWeeks(setup(J(13), [13]))), ['1/1 ok', '0/3 miss', '0/3 now'])); at('2026-09-20', () => assert.equal(H.habitWeeks(setup()).length, 8)); at(J(3), () => assert.match(H.weeksRow(setup()), /Первая неделя ещё идёт/));
  const h = setup(); delete h.week; assert.equal(H.weeksRow(h), '');
});
