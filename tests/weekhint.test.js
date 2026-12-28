import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S } = await import('../js/store.js');
const W = await import('../js/weekhint.js'), { setDayOff } = await import('../js/schedule.js'), { setFeature } = await import('../js/features.js');
const { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const J = n => '2026-06-' + String(n).padStart(2, '0'); // 1 июня 2026 — понедельник
const setup = (week = 3) => { const c = fresh(); c.hist = { from: '', to: '', start: J(1) }; c.habits = [{ id: 'a', title: 'Бег', cat: 'other', days: ALL, remindAt: '', important: false, week, since: J(1) }]; return c; };
const mark = (c, n) => { c.log[J(n)] = { s: {}, h: { a: 1 } }; };
const text = d => at(J(d), () => W.weekHints().map(W.hintText).join());
test('подсказка появляется с четверга и только когда запаса почти нет', () => {
  const c = setup(); assert.deepEqual([1, 2, 3].map(text), ['', '', '']); assert.equal(text(4), 'Осталось 3 раза за 4 дня'); assert.equal(text(5), 'Осталось 3 раза за 3 дня, откладывать уже некуда');
  assert.equal(text(6), '', 'успеть уже нельзя — не упрекаем'); mark(c, 1); assert.equal(text(4), '', 'запас ещё есть'); assert.equal(text(5), 'Осталось 2 раза за 3 дня'); mark(c, 5); assert.equal(text(5), '', 'сегодня уже сделано');
  assert.equal(text(6), 'Осталось 1 раз за 2 дня'); assert.equal(text(7), 'Осталось 1 раз, сегодня последний день'); mark(c, 7); assert.equal(text(7), '');
});
test('почти ежедневная привычка не напоминает с понедельника; обычные привычки не участвуют', () => { const c = setup(6); assert.equal(text(2), ''); delete c.habits[0].week; assert.equal(text(5), ''); });
test('отдых и убранная функция — подсказки нет', () => { const c = setup(); at(J(5), () => { assert.match(W.weekHintCard(), /Бег/); setFeature('h-week', false); assert.equal(W.weekHintCard(), ''); setFeature('h-week', true); setDayOff(J(5), 'rest'); assert.equal(W.weekHintCard(), ''); }); assert.ok(c); });
