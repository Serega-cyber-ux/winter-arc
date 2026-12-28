import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { normalize, emptyConfig } = await import('../js/store.js');
const M = await import('../js/month.js'), { flatten, unflatten } = await import('../js/syncmodel.js'), { setDayOff } = await import('../js/schedule.js');
const { fresh } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const setup = (chk, done = '2026-06-30') => { const c = fresh(); c.months = [{ id: '2026-06', a: { real: 'x' }, change: 'Спать до 23', done, ...(chk ? { chk } : {}) }]; return c; };
const due = (d, chk, done) => at(d, () => { setup(chk, done); return !!M.changeDue(); });
test('спрашивает через неделю после начала и дальше раз в неделю, только в своём месяце', () => {
  assert.equal(due('2026-07-07'), false); assert.equal(due('2026-07-08'), true); assert.equal(due('2026-07-10', null, '2026-07-05'), false, 'итог подвели позже — неделя с этого дня'); assert.equal(due('2026-07-12', null, '2026-07-05'), true);
  const chk = [{ d: '2026-07-08', v: 'yes' }]; assert.equal(due('2026-07-14', chk), false); assert.equal(due('2026-07-15', chk), true); assert.equal(due('2026-08-01'), false);
});
test('без изменения и в день отдыха или отпуска не спрашивает', () => { at('2026-07-08', () => { const c = setup(); c.months[0].change = ''; assert.equal(M.changeDue(), null); setup(); setDayOff('2026-07-08', 'rest'); assert.equal(M.changeDue(), null); }); });
test('итог проверок словами', () => {
  assert.equal(M.heldText({}), ''); assert.equal(M.heldText({ chk: [{ v: 'yes' }] }), 'Держалось: 1 из 1 проверки'); assert.equal(M.heldText({ chk: [{ v: 'yes' }, { v: 'part' }, { v: 'no' }] }), 'Держалось: 1 из 3 проверок, частично: 1');
});
test('данные: ответы сохраняются в копии и синхронизации, мусор отбрасывается', () => {
  const c = setup([{ d: '2026-07-08', v: 'no', t: 'Спать до 22' }, { d: 'x', v: 'yes' }, { d: '2026-07-15', v: 'z' }]), x = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(x.months[0].chk, [{ d: '2026-07-08', v: 'no', t: 'Спать до 22' }]);
  assert.deepEqual(normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())).months, x.months); assert.equal('chk' in normalize(setup()).months[0], false);
});
