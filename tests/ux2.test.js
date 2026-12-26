// Этап 2 (UX): возвращение после перерыва — карточка, четыре варианта с отменой, «нет данных», просроченное.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
{ const d = new Date(); d.setHours(12, 0, 0, 0); mock.timers.enable({ apis: ['Date'], now: d }); }
await import('./dom.js');
const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { S, save, dayLog, normalize } = await import('../js/store.js');
const Z = await import('../js/schedule.js');
const { UI, ACTIONS } = await import('../js/ui.js');
const V = await import('../js/views.js');
const P = await import('../js/progress.js');
const M = await import('../js/syncmodel.js');
await import('../js/forms.js'); await import('../js/planning.js');
const B = await import('../js/comeback.js').catch(() => ({}));
UI.render = () => {};
const T = dayKey(0), TM = dayKey(1);
const act = (a, dataset = {}) => ACTIONS[a]({ dataset });
const home = () => { UI.day = T; return V.viewHome(); };
const card = () => (/id="comeback"[\s\S]*?(?=<div class="card quick)/.exec(home()) || [''])[0];
const task = (id, x = {}) => ({ id, title: 'Задача ' + id, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, ...x });
const ev = (id, date, start = '15:00', end = '16:00') => ({ id, title: 'Дело ' + id, cat: 'other', type: 'activity', date, start, end, note: '', remind: null, important: false });
// 3 хороших дня, затем n дней без отметок. Сегодня отметок ещё нет.
function gap(n) {
  UI.undo = null; const c = since(fresh(), -n - 3); c.profile.tips = ['start']; c.meta.lastBackup = Date.now(); c.settings.season = { start: dayKey(-n - 3), end: dayKey(60) };
  c.schedule.push(sched('Бег', '08:00', '09:00')); c.habits.push({ id: 'h', title: 'Вода', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
  for (let i = n + 1; i <= n + 3; i++) { dayLog(dayKey(-i), true).s['s_Бег'] = 1; dayLog(dayKey(-i), true).h.h = 1; }
  Z.freezePast(); save(); return c;
}
const nums = () => [P.season().p, Z.streak(), P.season().best];

test('5. карточка: после 1–2 дней нет, после 3 и 8 есть, с числом дней', () => {
  for (const n of [1, 2]) { gap(n); assert.equal(card(), ''); }
  for (const [n, w] of [[3, '3 дня'], [8, '8 дней']]) { gap(n); assert.match(card(), /С возвращением/); assert.ok(card().includes('Не было отметок ' + w)); assert.ok(!/\bbad\b/.test(card()), 'без красного'); }
});
test('5. любая запись — отметка, дневник, трекер, выполненная задача, отдых — это не перерыв', () => {
  const y = dayKey(-1);
  for (const f of [c => { dayLog(y, true).j = { mood: 3 }; }, c => { dayLog(y, true).t = { water: 1 }; }, c => { c.tasks.push(task('d', { done: true, doneAt: Date.now() - 864e5 })); }, () => Z.setDayOff(y, 'rest')]) { const c = gap(5); f(c); assert.equal(card(), ''); }
});
test('5. «Отдых» и «Болел»: все дни перерыва отмечены, серия сохранена, но не выросла; отмена', () => {
  for (const v of ['rest', 'sick']) {
    gap(8); const was = nums(); assert.equal(Z.streak(), 0);
    act('back-set', { v }); for (let i = 1; i <= 8; i++) assert.equal(Z.dayOff(dayKey(-i)), v);
    assert.equal(Z.dayOff(T), ''); assert.equal(Z.dayOff(dayKey(-9)), '', 'дни с отметками не тронуты');
    assert.deepEqual(nums(), [75, 3, 3]); // 3 дня по 100% и сегодня 0%
    act('back-undo'); assert.deepEqual(nums(), was); assert.match(card(), /С возвращением/);
  }
});
test('5. «Не вёл записи»: дни — «нет данных», в проценты не входят, серию прерывают; отмена', () => {
  gap(8); const was = nums(); act('back-set', { v: 'none' });
  const q = Z.dayProgress(dayKey(-2)); assert.equal(q.total, 0); assert.equal(q.nodata, true); assert.equal(Z.dayOff(dayKey(-2)), '');
  assert.deepEqual(nums(), [75, 0, 3]); assert.equal(Z.habitDue(S.cfg.habits[0], dayKey(-2)), false);
  assert.match(V.viewCalendar() + V.dayModal(dayKey(-2)), /[Нн]ет данных/); assert.match(V.viewHabits(), /за 30 дней 75% · серия 0/);
  act('back-undo'); assert.deepEqual(nums(), was);
});
test('5. «Продолжить с сегодня»: ничего не меняется, карточка больше не спрашивает; отмена', () => {
  const c = gap(4), was = nums(), log = JSON.stringify(c.log); act('back-set', { v: 'keep' });
  assert.deepEqual(nums(), was); assert.equal(JSON.stringify(c.log), log);
  act('back-close'); assert.equal(card(), ''); S.cfg = normalize(JSON.parse(JSON.stringify(c))); assert.equal(card(), '', 'и после перезапуска');
  gap(4); act('back-set', { v: 'keep' }); act('back-undo'); assert.match(card(), /С возвращением/);
});
test('5. «Отметить пропущенные дни»: список по дням, отметка и отмена', () => {
  gap(4); act('back-set', { v: 'mark' }); const h = card(); for (let i = 1; i <= 4; i++) assert.ok(h.includes(`data-d="${dayKey(-i)}"`));
  act('back-day', { d: dayKey(-1) }); assert.equal(Z.dayProgress(dayKey(-1)).p, 1); act('undo-last'); assert.equal(Z.dayProgress(dayKey(-1)).p, 0);
  assert.ok(card().includes(`data-d="${dayKey(-1)}"`), 'список остаётся, пока не нажато «Готово»');
});
test('5. отметка в дне «нет данных» возвращает его в проценты (в том числе с другого устройства)', () => {
  gap(4); act('back-set', { v: 'none' }); dayLog(dayKey(-1), true).h.h = 1;
  const q = Z.dayProgress(dayKey(-1)); assert.equal(q.total, 2); assert.ok(!q.nodata);
});
test('5. «нет данных» и выбор сохраняются в копии и при синхронизации', () => {
  const c = gap(4); act('back-set', { v: 'none' }); const J = x => JSON.parse(JSON.stringify(x));
  const a = normalize(J(c)), b = normalize(M.unflatten(c.meta.id, new Map(J([...M.flatten(c)])), null, () => normalize(J(c))));
  for (const x of [a, b]) { for (let i = 1; i <= 4; i++) assert.equal(x.log[dayKey(-i)].off, 'none'); assert.deepEqual(x.profile.back, c.profile.back); }
});
const ids = () => B.leftovers().map(x => x.id).sort();
test('6. просроченное и пропущенное за перерыв: по одному и всё сразу; отмена', () => {
  const c = gap(5); c.tasks.push(task('a', { due: dayKey(-2) }), task('b', { plan: { date: dayKey(-3), start: '10:00' } }), task('new', { due: TM })); c.events.push(ev('e', dayKey(-2)), ev('old', dayKey(-7)), ev('f', TM)); save();
  assert.deepEqual(ids(), ['a', 'b', 'e']); assert.ok(card().includes('Дело e')); assert.ok(!home().includes('id="urgent"'), 'не дублируется в «Срочно»');
  act('back-left', { m: 'tomorrow', v: 'b' }); assert.deepEqual(c.tasks[1].plan, { date: TM, start: '10:00' }); assert.deepEqual(ids(), ['a', 'e']);
  act('undo-last'); assert.deepEqual(ids(), ['a', 'b', 'e']);
  const snap = JSON.stringify([c.tasks, c.events]);
  act('back-left', { m: 'today' }); assert.equal(c.tasks[0].plan.date, T); assert.equal(c.tasks[1].plan.date, T); assert.equal(c.events[0].date, T); assert.equal(c.events[0].start, '15:00'); assert.deepEqual(ids(), []);
  act('undo-last'); assert.equal(JSON.stringify([c.tasks, c.events]), snap);
  act('back-left', { m: 'drop' }); assert.equal(c.tasks[0].due, ''); assert.equal(c.tasks[1].plan, null); assert.equal(c.events.length, 3, 'дело осталось в своём дне'); assert.deepEqual(ids(), []);
  act('undo-last'); assert.equal(JSON.stringify([c.tasks, c.events]), snap); assert.deepEqual(ids(), ['a', 'b', 'e']);
});
test('6. разбор просроченного не делает день перерыва «отмеченным» и остаётся после выбора', () => {
  const c = gap(4); c.events.push(ev('e', dayKey(-2))); save(); act('back-set', { v: 'none' }); assert.ok(card().includes('Дело e'));
  act('back-left', { m: 'today', v: 'e' }); assert.equal(Z.dayProgress(dayKey(-2)).nodata, true); assert.equal(c.events[0].date, T);
});
