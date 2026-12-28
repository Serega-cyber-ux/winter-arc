import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S } = await import('../js/store.js');
const C = await import('../js/comeback.js'), { setDayOff } = await import('../js/schedule.js');
const { fresh, dayKey, ALL, since } = await import('./helpers.js');
const T = dayKey(0), task = (id, k, priority = 2) => ({ id, title: id, priority, duration: 30, due: '', done: false, plan: { date: k, start: '' }, cat: 'other', goalId: '' });
// Отпуск закончился last дней назад, длился 5 дней.
const setup = (last = 1) => { const c = since(fresh(), 20); c.run = { from: dayKey(-20), n: 0 }; c.habits = [{ id: 'h', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false }]; for (let i = 1; i <= 20; i++) c.log[dayKey(-i)] = i >= last && i < last + 5 ? { s: {}, h: {}, off: 'rest', tr: 1 } : { s: {}, h: { h: 1 }, ok: 1 }; return c; };
test('карточка — первые три дня после отпуска; на второй и третий только если что-то накопилось', () => {
  setup(); assert.deepEqual([C.tripEnd().from, C.tripEnd().to, C.tripEnd().n], [dayKey(-5), dayKey(-1), 5]); assert.match(C.comebackCard(), /С возвращением из отпуска/);
  const c = setup(2); assert.equal(C.comebackCard(), ''); c.tasks = [task('a', dayKey(-3))]; assert.match(C.comebackCard(), /Накопилось/); setup(4); assert.equal(C.tripEnd(), null);
});
test('обычный отдых и сам отпуск карточку не показывают', () => { const c = setup(); for (let i = 1; i <= 5; i++) delete c.log[dayKey(-i)].tr; assert.equal(C.tripEnd(), null); setup(); setDayOff(T, 'rest'); assert.equal(C.tripEnd(), null); });
test('накопившееся: задачи и разовые дела отпуска; сделанное и будущее не входит', () => {
  const c = setup(); c.tasks = [task('a', dayKey(-3)), { ...task('b', dayKey(-3)), done: true }, task('d', dayKey(2))]; c.events = [{ id: 'e', title: 'e', cat: 'other', type: 'activity', date: dayKey(-2), start: '', end: '' }]; assert.deepEqual(C.leftovers().map(x => x.id), ['a', 'e']);
});
test('разнести: по два в день, важное раньше, дни отдыха пропускаются', () => {
  const c = setup(); c.tasks = ['a', 'b', 'd', 'e', 'f'].map((id, i) => task(id, dayKey(-3), id === 'f' ? 1 : 2)); setDayOff(dayKey(1), 'rest');
  assert.deepEqual(C.spreadDays(C.leftovers()), { f: T, a: T, b: dayKey(2), d: dayKey(2), e: dayKey(3) });
});
