import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig } = await import('../js/store.js');
const SC = await import('../js/schedule.js'), TR = await import('../js/trip.js'), { remindersBetween } = await import('../js/remind.js'), { buildICS } = await import('../js/calendar.js');
const C = await import('../js/comeback.js'), { praise } = await import('../js/praise.js'), { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { fresh, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s.length > 10 ? s : s + 'T12:00:00'); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const J = n => '2026-06-' + String(n).padStart(2, '0'); // 1 июня 2026 — понедельник
const reg = (id, title, start, end, x = {}) => ({ id, title, cat: 'other', type: 'activity', start, end, note: '', remind: 0, important: false, days: ALL, from: '', until: '', skip: [], ...x });
const setup = () => { const c = fresh(); c.hist = { from: '', to: '', start: J(1) }; c.run = { from: J(1), n: 0 }; c.schedule = [reg('up', 'Подъём', '07:00', '07:15'), reg('prep', 'Сборы на работу', '07:30', '08:00', { days: [1, 2, 3, 4, 5] }), reg('job', 'Работа', '09:00', '18:00', { cat: 'work', days: [1, 2, 3, 4, 5] })];
  c.habits = [{ id: 'h', title: 'Вода', cat: 'other', days: ALL, remindAt: '', important: false }]; for (let i = 1; i <= 5; i++) c.log[J(i)] = { s: { up: 1, prep: 1, job: 1 }, h: { h: 1 }, ok: 1 }; return c; };
const walk = { id: '', inst: 'job', title: 'Прогулка', start: '10:00', end: '12:00', days: [1, 2, 3, 4, 5] }, N = (x = {}) => ({ from: J(8), to: J(14), off: ['prep', 'job'], add: [walk], ...x });
const titles = k => SC.dayItems(k).map(x => x.title).join();

test('в отпуске нет только убранного, замена стоит, после отпуска всё возвращается', () => at(J(5), () => {
  setup(); TR.savePart(null, N()); assert.equal(titles(J(8)), 'Подъём,Прогулка'); assert.equal(titles(J(13)), 'Подъём', 'в субботу работы и так нет'); assert.equal(titles(J(5)), 'Подъём,Сборы на работу,Работа'); assert.equal(titles(J(15)), 'Подъём,Сборы на работу,Работа');
  assert.equal(SC.dayProgress(J(8)).total, 3); assert.deepEqual(TR.trips().map(x => [x.from, x.to]), [[J(8), J(14)]]);
}));
test('серия: день отпуска засчитывается, пустой — не сжигает', () => {
  let c; at(J(5), () => { c = setup(); c.log[J(6)] = c.log[J(7)] = { s: {}, h: {}, ok: 1 }; TR.savePart(null, N()); });
  at(J(8), () => { const w = c.schedule.find(x => x.trip); c.log[J(8)] = { s: { up: 1, [w.id]: 1 }, h: { h: 1 } }; assert.equal(SC.dayProgress(J(8)).p, 1); assert.equal(SC.streak(), 8); });
  at(J(13), () => { c.log[J(8)].ok = 1; assert.deepEqual([SC.streakInfo().n, SC.streakInfo().status], [8, 'ok'], 'четыре пустых дня'); assert.equal(C.gapDays().length, 0); assert.equal(praise(new Date(2026, 5, 13, 21)).title, 'Хорошего отпуска'); });
  at(J(15), () => { assert.equal(SC.streakInfo().status, 'ok'); assert.equal(C.tripEnd().from, J(8)); }); at(J(17), () => assert.equal(SC.streakInfo().status, 'lost', 'после отпуска — как обычно'));
});
test('напоминания: по оставшемуся и заменам, по убранному — нет', () => at(J(5), () => {
  const c = setup(); TR.savePart(null, N()); const w = c.schedule.find(x => x.trip);
  const ids = new Set(remindersBetween(+new Date(2026, 5, 8), +new Date(2026, 5, 9)).filter(r => r.kind === 'sched').map(r => r.itemId)); assert.deepEqual([...ids].sort(), ['up', w.id].sort());
}));
test('изменить в отпуске: прошедшие дни прежние, отметки замены целы, даты в списке с начала', () => {
  let c, id; at(J(5), () => { c = setup(); TR.savePart(null, N()); id = c.schedule.find(x => x.trip).id; });
  at(J(10), () => {
    SC.freezePast(); const o = TR.tripAt(J(10)); const back = TR.savePart(o, { from: o.from, to: J(12), off: ['job'], add: [{ ...walk, id, title: 'Море' }] });
    assert.equal(titles(J(10)), 'Подъём,Сборы на работу,Море'); assert.equal(c.schedule.filter(x => x.trip).length, 1); assert.equal(c.schedule.find(x => x.trip).id, id); assert.equal(SC.dayItems(J(9)).length, 2); assert.equal(titles(J(15)), 'Подъём,Сборы на работу,Работа');
    assert.deepEqual(TR.trips().map(x => [x.from, x.to]), [[J(8), J(12)]]); back(); assert.equal(titles(J(10)), 'Подъём,Прогулка'); assert.equal(TR.trips()[0].to, J(14));
  });
});
test('закончить сегодня и отменить будущий', () => {
  let c; at(J(5), () => { c = setup(); TR.savePart(null, N()); const back = TR.savePart(TR.tripAt(J(8)), null); assert.deepEqual([c.trips.length, c.schedule.length], [0, 3]); back(); assert.deepEqual([c.trips.length, c.schedule.length], [1, 4]); });
  at(J(10), () => { TR.savePart(TR.tripAt(J(10)), null); assert.equal(titles(J(10)), 'Подъём,Сборы на работу,Работа'); assert.equal(titles(J(9)), 'Подъём,Прогулка'); assert.equal(TR.trips().length, 0); });
});
test('полный отдых ↔ без лишнего; задачи сами на отпуск не ставятся', () => at(J(5), () => {
  const c = setup(); TR.setTrip(null, J(8), J(14)); const back = TR.savePart(TR.tripAt(J(8)), N()); assert.equal(SC.tripOn(J(9)), false); assert.equal(SC.dayProgress(J(9)).total, 3); back(); assert.equal(SC.tripOn(J(9)), true); assert.equal(c.trips.length, 0);
  TR.savePart(TR.tripAt(J(8)), N({ from: J(5) })); c.tasks = [{ id: 't', title: 'Т', priority: 1, duration: 30, due: '', done: false, plan: null, cat: 'other', goalId: '' }]; assert.equal(SC.autoPlan(14).res[0].plan.date, J(15));
}));
test('убранная привычка «N раз в неделю» и файл календаря', () => at(J(5), () => {
  const c = setup(); c.habits[0].week = 3; c.habits[0].since = J(1); TR.savePart(null, N({ off: ['h', 'job'], add: [] })); assert.equal(SC.habitDue(c.habits[0], J(14)), false); assert.equal(SC.weekState(c.habits[0], J(10)).need, 0); assert.equal(SC.weekState(c.habits[0], J(15)).need, 3);
  const t = buildICS(c).text; assert.match(t, /EXDATE:20260608T090000/); assert.doesNotMatch(t, /EXDATE:20260615/);
}));
test('данные: отпуск и замены живут в копии и синхронизации; старая копия открывается', () => at(J(5), () => {
  const c = setup(); TR.savePart(null, N()); const x = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(x.trips, c.trips); assert.equal(x.schedule[3].trip, c.trips[0].id); assert.equal(x.schedule[3].inst, 'job');
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); assert.deepEqual(y.trips, x.trips); assert.deepEqual(y.schedule, x.schedule); for (const k of flatten(x).keys()) assert.ok(known(k), k);
  const old = emptyConfig(); delete old.trips; assert.deepEqual(normalize(old).trips, []); assert.deepEqual(normalize({ ...old, trips: [null, { id: 'a', from: J(5), to: J(2) }, 5] }).trips, []);
}));
