import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { normalize } = await import('../js/store.js'), D = await import('../js/discover.js'), { ACTIONS } = await import('../js/ui.js');
const { isOn, setFeature, applyMode } = await import('../js/features.js'), { viewHome } = await import('../js/views.js'), { UI } = await import('../js/ui.js');
const { fresh, sched, dayKey, since } = await import('./helpers.js');
const ready = () => { const c = fresh(); c.profile.tips.push('start'); UI.day = dayKey(0); UI.render = () => {}; return c; };
const task = (i, o = {}) => ({ id: 't' + i, title: 'Дело ' + i, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, sub: [], spent: 0, next: '', ...o });
const five = c => { c.tasks = [1, 2, 3, 4, 5].map(i => task(i)); };

test('ряд на главной: четыре кнопки, своя настройка, убранная функция не возвращается сама', () => {
  const c = ready(); assert.deepEqual(D.pins(), ['place', 'easy', 'trip', 'friends']); assert.match(viewHome(), /id="ds-row"/);
  setFeature('place', false); assert.deepEqual(D.pins(), ['easy', 'trip', 'friends']);
  c.profile.disc = { pins: ['year', 'month'] }; assert.deepEqual(D.pins(), ['year', 'month']);
  setFeature('h-quick', false); assert.doesNotMatch(viewHome(), /id="ds-row"/);
});
ACTIONS.go = el => { UI.tab = el.dataset.v; }; // настоящий переход живёт в app.js
test('режим «Просто»: выключенная им функция видна и включается одной кнопкой', () => {
  const c = ready(); applyMode('simple'); assert.equal(isOn('friends'), false); assert.ok(isOn('h-quick') && D.pins().includes('friends'));
  ACTIONS['ds-run']({ dataset: { v: 'friends' } }); assert.ok(isOn('friends')); assert.equal(UI.tab, 'season'); assert.ok(D.used('friends')); assert.ok(c.profile.disc.tried.includes('friends')); UI.tab = 'home';
});
test('«Тяжёлый день?» не повторяется рядом с кнопкой, но без кнопки остаётся', () => {
  const c = ready(); c.habits = [{ id: 'h', title: 'Чтение', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }];
  assert.doesNotMatch(viewHome(), /data-a="mood-on"/); c.profile.disc = { pins: ['place'] }; assert.match(viewHome(), /data-a="mood-on"/);
  c.profile.disc = {}; c.log[dayKey(0)] = { h: {}, s: {}, low: 1 }; assert.match(viewHome(), /data-a="mood-off"/);
});
test('подсказка: к месту, раз в два дня, не о знакомом и не после отказа', () => {
  let c = ready(); assert.equal(D.nudge(), null, 'пусто — нет подсказок'); five(c); assert.equal(D.nudge().id, 'autoplan');
  assert.match(D.nudgeCard(), /data-f="autoplan"/); assert.equal(c.profile.disc.seen.autoplan, dayKey(0)); assert.equal(D.nudge().id, 'autoplan', 'весь день на месте');
  c.profile.disc = { seen: { friends: dayKey(-1) } }; assert.equal(D.nudge(), null); c.profile.disc = { seen: { friends: dayKey(-2) } }; assert.equal(D.nudge().id, 'autoplan');
  c.profile.disc = { seen: { autoplan: dayKey(-5) } }; assert.equal(D.nudge(), null, 'та же — не раньше двух недель');
  c.profile.disc = {}; ACTIONS['ds-no']({ dataset: { v: 'autoplan' } }); assert.equal(D.nudge(), null);
  c.profile.disc = {}; D.noteUse('autoplan'); assert.equal(D.nudge(), null); c.profile.disc = {}; setFeature('autoplan', false); assert.equal(D.nudge(), null, 'убрали сами');
});
test('три дела в одно время — помощник; два или подряд — нет', () => {
  const c = ready(), s = (n, a, b) => sched(n, a, b); c.schedule = [s('А', '10:00', '12:00'), s('Б', '11:00', '13:00'), s('В', '12:00', '14:00')]; assert.equal(D.crowded(), false);
  c.schedule[2].start = '11:30'; assert.equal(D.crowded(), true); assert.equal(D.nudge().id, 'place');
});
test('несколько дней пропущено — минимум на день', () => {
  const c = ready(); since(c, -6); c.habits = [{ id: 'h', title: 'Чтение', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }]; setFeature('h-streak', false);
  c.log[dayKey(-1)] = { h: { h: 1 }, s: {} }; c.log[dayKey(-4)] = { h: { h: 1 }, s: {} }; assert.equal(D.nudge().id, 'easy');
});
test('копия хранит выбор, мусор отбрасывается, старая копия открывается', () => {
  const c = ready(); c.profile.disc = { pins: ['year'], tried: ['place'], no: ['easy'], seen: { month: '2026-12-01' } }; assert.deepEqual(normalize(JSON.parse(JSON.stringify(c))).profile.disc, c.profile.disc);
  const o = JSON.parse(JSON.stringify(c)); o.profile.disc = { pins: 'x', tried: [1, '<b>'], seen: { a: 'нет' } }; assert.deepEqual(normalize(o).profile.disc, { tried: [], no: [], seen: {} });
  delete o.profile.disc; assert.equal(normalize(o).profile.disc, undefined);
});
