import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig, dayLog, save } = await import('../js/store.js');
const Y = await import('../js/year.js'), N = await import('../js/totals.js'), { trackMoves } = await import('../js/schedule.js'), { wipeData } = await import('../js/features.js');
const { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { fresh, dayKey, ALL } = await import('./helpers.js');
const task = (id, extra = {}) => ({ id, title: 'Т', cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: true, doneAt: Date.now(), sub: [], ...extra });
const dir = (id, title, goal = '') => ({ id, title, goal, why: '', measure: '', mine: 'yes', state: 'active', created: dayKey(-9), closed: '' });
const hab = (id, d) => ({ id, title: id, cat: 'other', days: ALL, remindAt: '', important: false, ...(d ? { dir: d } : {}) });

test('через год: тот же день, 29 февраля — 28-е', () => { assert.equal(N.nextYear('2026-12-28'), '2027-12-28'); assert.equal(N.nextYear('2028-02-29'), '2029-02-28'); assert.equal(N.nextYear('2027-02-28'), '2028-02-28'); });
test('итог по направлениям: привычки, дела, задачи и задачи через цель; пропуски и занятое время не считаются', () => {
  const c = fresh(); c.dirs = [dir('d', 'Тело'), dir('e', 'Деньги')]; c.habits = [hab('a', 'd'), hab('b')]; c.goals = [{ id: 'g', title: 'Ц', dir: 'e', steps: [] }];
  c.schedule = [{ id: 's', title: 'Зал', type: 'activity', days: ALL, dir: 'd' }, { id: 'w', title: 'Работа', type: 'busy', days: ALL, dir: 'e' }]; c.tasks = [task('t', { goalId: 'g' })];
  c.log[dayKey(-1)] = { s: { s: 1, w: 1 }, h: { a: 1, b: 1 } }; c.log[dayKey(-2)] = { s: { s: 2 }, h: {} }; c.log[dayKey(3)] = { s: {}, h: { a: 1 } };
  const t = N.totals(); assert.deepEqual([t.n, t.days], [4, 2]); assert.deepEqual(t.dirs, { d: { n: 2, days: 1 }, e: { n: 1, days: 1 } });
  assert.equal(N.totals(dayKey(0)).n, 1); assert.equal(N.totals('', dayKey(-1)).n, 3);
});
test('итог не уменьшается, когда сделанное убирают из списка; отмена не считает дважды; удаление данных стирает', () => {
  const c = fresh(); c.dirs = [dir('d', 'Тело')]; c.habits = [hab('a', 'd')]; c.tasks = [task('t', { dir: 'd' }), task('u'), task('open', { done: false, doneAt: 0, dir: 'd' })]; c.log[dayKey(-1)] = { s: {}, h: { a: 1 } }; trackMoves();
  const was = JSON.stringify(N.totals()), T = c.tasks; c.tasks = []; c.habits = []; save(); assert.equal(JSON.stringify(N.totals()), was); assert.equal(c.gone.length, 3, 'невыполненная задача не запоминается');
  c.tasks = T; save(); assert.equal(N.totals().n, 3); assert.equal(c.gone.length, 1);
  wipeData('tasks'); save(); assert.equal(N.totals().n, 1);
});
test('карта года: 12 месяцев, засчитанный день, просто активный, отдых, будущее', () => {
  const c = fresh(), t = dayKey(0), p = dayKey(-1); c.hist.start = dayKey(-9); c.run = { from: dayKey(-9), n: 0 }; c.habits = [hab('a'), hab('b')];
  c.log[p] = { s: {}, h: { a: 1 }, ok: 1 }; c.log[dayKey(-2)] = { s: {}, h: { a: 1 } }; c.log[dayKey(-3)] = { s: {}, h: {}, off: 'rest' };
  const M = Y.yearMap(), at = k => M.find(m => m.id === k.slice(0, 7)).c[+k.slice(8) - 1];
  assert.equal(M.length, 12); assert.equal(M[11].id, t.slice(0, 7)); assert.deepEqual([at(p), at(dayKey(-2)), at(dayKey(-3)), at(dayKey(-4))], [2, 1, 'o', 0]);
  const v = Y.yearMap('2028-02'); assert.equal(v[11].c.length, 29); assert.equal(v[11].c[0], 'x');
});
test('ответы превращаются в привычки: до трёх, с частотой и направлением по общим словам', () => {
  const c = fresh(); c.dirs = [dir('d', 'Тело', 'Тренировки и сон'), dir('e', 'Деньги', 'Учёт расходов')];
  const L = Y.habitIdeas({ do: 'тренировка 3 раза в неделю, расходы записывает по будням\nчтение 1.5 часа', time: 'вечером без телефона' });
  assert.deepEqual(L.map(x => x.t), ['Тренировка 3 раза в неделю', 'Расходы записывает по будням', 'Чтение 1.5 часа']); assert.deepEqual(L.map(x => x.days), ['three', 'work', 'all']); assert.deepEqual(L.map(x => x.dir), ['d', 'e', 'd']);
  assert.deepEqual(Y.habitIdeas({}), []); assert.equal(Y.habitIdeas({ do: 'сон', time: 'план утром' }).length, 2);
});
test('письмо: до срока закрыто, в срок предлагается; сравнение берёт обещания, сделанное и итоги месяцев', () => {
  const c = fresh(); c.hist.start = dayKey(-365); c.dirs = [dir('d', 'Тело')]; c.habits = [hab('a', 'd')];
  c.letters = [{ id: 'l', made: dayKey(-364), open: dayKey(1), text: 'Привет', say: 'Бег\n\n Сон ', read: '' }]; assert.equal(Y.letterDue(), null); assert.equal(Y.letterCard(), '');
  c.letters[0].open = dayKey(0); assert.equal(Y.letterDue().id, 'l'); assert.match(Y.letterCard(), /Открыть письмо/); assert.doesNotMatch(Y.viewYear(), /Привет/);
  c.log[dayKey(-5)] = { s: {}, h: { a: 1 } }; c.log[dayKey(-365)] = { s: {}, h: { a: 1 } }; c.months = [{ id: dayKey(-40).slice(0, 7), a: { real: 'Встаю раньше' }, change: 'Спать', done: dayKey(-35) }];
  const x = Y.thenNow(c.letters[0]); assert.deepEqual(x.say, ['Бег', 'Сон']); assert.deepEqual([x.n, x.days, x.dirs.d.n], [1, 1, 1], 'до письма не считается'); assert.equal(x.real[0].t, 'Встаю раньше'); assert.equal(x.change[0].t, 'Спать');
  c.letters[0].read = dayKey(0); assert.equal(Y.letterDue(), null); c.features.letter = false; assert.doesNotMatch(Y.viewYear(), /letter-card/);
});
test('пустой раздел показывается; старые копии открываются; синхронизация ничего не теряет', () => {
  fresh(); assert.match(Y.viewYear(), /Первая отметка закрасит/);
  const old = emptyConfig(); ['future', 'letters', 'gone'].forEach(k => delete old[k]); const n = normalize(old); assert.deepEqual([n.future, n.letters, n.gone], [null, [], []]);
  const c = fresh(); c.future = { a: { look: 'л', do: 'д' }, made: '2026-12-28', hab: ['h'] }; c.gone = [{ id: 'x', dir: 'd' }, { id: 'y', dir: '', day: '2026-12-01' }];
  c.letters = [{ id: 'l', made: '2026-12-28', open: '2027-12-28', text: 'т', say: '', read: '', s: { p: 50, a: { look: 'л' }, dirs: [{ t: 'Тело', goal: 'ц' }] } }, { id: 'q', made: '', open: '', text: 'черновик', say: '', read: '' }];
  const x = normalize(JSON.parse(JSON.stringify(c))); for (const k of ['future', 'letters', 'gone']) assert.deepEqual(x[k], c[k]);
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); for (const k of ['future', 'letters', 'gone']) assert.deepEqual(y[k], x[k]); for (const k of flatten(x).keys()) assert.equal(known(k), true, k);
  assert.deepEqual(normalize({ ...old, letters: [null, { id: 'z' }, 5], gone: [{ id: 'x' }], future: 'мусор' }).letters, []);
});
test('ответы и письма не попадают в «Друзья» и картинку', async () => {
  const fs = await import('node:fs'); for (const f of ['friends', 'share']) assert.doesNotMatch(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), /\.letters|\.future|cfg\.gone|\bc\.gone/);
});
