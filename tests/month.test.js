import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S, normalize, emptyConfig, dayLog } = await import('../js/store.js');
const M = await import('../js/month.js'), A = await import('../js/actprep.js'), U = await import('../js/audit.js');
const { flatten, unflatten, known } = await import('../js/syncmodel.js');
const { fresh, dayKey, ALL } = await import('./helpers.js');
const RealDate = Date;
const at = (s, fn) => { const t = +new RealDate(s); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; try { return fn(); } finally { globalThis.Date = RealDate; } };
const task = (id, title, extra = {}) => ({ id, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, sub: [], ...extra });
const hab = (id, title) => ({ id, title, cat: 'other', days: ALL, remindAt: '', important: false });

test('метка по названию: видео, книги и планирование — подготовка, результат — действие', () => {
  for (const s of ['Посмотреть видео про монтаж', 'Прочитать 20 страниц', 'Книга «Атомные привычки»', 'Изучить рынок', 'Спланировать неделю', 'Составить план тренировок', 'Курс по Excel', 'Вебинар в 19:00', 'Подготовиться к экзамену']) assert.equal(A.guessAct(s), 'prep', s);
  for (const s of ['Снять видео', 'Написать статью', 'Вернуть книгу', 'Планка 2 минуты', 'Подготовить отчёт', 'Тренировка', 'Позвонить в банк', 'Купить книгу', 'Смонтировать ролик', '', 'Стать сильнее', 'Экскурсия']) assert.equal(A.guessAct(s), 'do', s);
  assert.equal(A.kindOf({ title: 'Книга', act: 'do' }), 'do', 'поправка человека важнее');
});
test('соотношение за неделю: восьмой день не входит; подсказка — от трёх задач и когда подготовки больше', () => at('2026-06-20T12:00:00', () => {
  const c = fresh(), n = Date.now(), d = 864e5;
  c.tasks = [task('1', 'Видео', { done: true, doneAt: n }), task('2', 'Книга', { done: true, doneAt: n - 6 * d }), task('3', 'Курс', { done: true, doneAt: n - 7 * d })];
  assert.deepEqual(A.weekSplit(), { prep: 2, act: 0, total: 2, tilt: false });
  c.tasks.push(task('4', 'Отчёт', { done: true, doneAt: n })); assert.equal(A.weekSplit().tilt, true); c.tasks.push(task('5', 'Звонок', { done: true, doneAt: n })); assert.equal(A.weekSplit().tilt, false, 'поровну — не навязываем');
}));
test('первый шаг: действие по направлению, иначе практика по изученному, иначе ничего', () => {
  const c = fresh(); assert.equal(A.firstStep(), null);
  c.tasks = [task('p', 'Курс по монтажу', { done: true, doneAt: 5 })]; assert.equal(A.firstStep().title, '10 минут практики: Курс по монтажу');
  c.dirs = [{ id: 'd', title: 'Тело', state: 'active' }]; c.tasks.push(task('a', 'Срочное', { priority: 1 }), task('b', 'Зал', { priority: 3, dir: 'd' }), task('v', 'Видео', { priority: 1, dir: 'd' })); assert.equal(A.firstStep().task.id, 'b');
});
test('аудит: сколько по привычке и сколько предложить отдать; отдых не трогаем', () => {
  const a = (h, j = 0) => ({ items: [{ t: 'x', min: h, k: 'habit' }, { t: 'y', min: j, k: 'joy' }, { t: 'z', min: 60, k: 'use' }] });
  assert.deepEqual(U.sums(a(90, 120)), { use: 60, joy: 120, habit: 90, all: 270 });
  assert.equal(U.giveMin(a(0, 600)), 0); assert.equal(U.giveMin(a(15)), 0); assert.equal(U.giveMin(a(30)), 10); assert.equal(U.giveMin(a(120)), 30); assert.equal(U.giveMin(a(600)), 60);
});
test('факты месяца: только этот месяц; откладывал — перенос или просрочка', () => at('2026-06-20T12:00:00', () => {
  const c = fresh(); c.hist.start = '2026-05-10'; c.run = { from: '2026-05-10', n: 0 }; c.habits = [hab('h', 'Чтение')]; c.goals = [{ id: 'g', title: 'Проект', steps: [], progress: 40, touched: +new Date('2026-06-05T12:00'), priority: 2 }];
  for (const k of ['2026-05-31', '2026-06-01', '2026-06-02', '2026-06-19']) Object.assign(dayLog(k, true), { h: { h: 1 }, ok: 1 });
  dayLog('2026-06-03', true).mv = { m: { k: 'task', t: 'Перенос', c: 'other' } }; const on = s => ({ done: true, doneAt: +new Date(s) });
  c.tasks = [task('m', 'Перенос', on('2026-06-04T10:00')), task('l', 'Поздно', { due: '2026-06-01', ...on('2026-06-05T10:00') }), task('o', 'Вовремя', { due: '2026-06-09', goalId: 'g', ...on('2026-06-05T10:00') }), task('x', 'Май', on('2026-05-31T23:59')), task('y', 'Июнь', on('2026-06-01T00:00'))];
  const f = M.monthFacts('2026-06'); assert.equal(f.met, 3); assert.equal(f.days, 19, 'сегодня ещё не закончилось'); assert.deepEqual(f.habits, [{ t: 'Чтение', n: 3, of: 19 }]);
  assert.deepEqual(f.tasks.map(x => x.id).sort(), ['l', 'm', 'o', 'y']); assert.deepEqual(f.late.map(x => x.id).sort(), ['l', 'm']); assert.equal(f.goals[0].n, 1);
  const may = M.monthFacts('2026-05'); assert.equal(may.days, 22, 'с первого дня пользования'); assert.equal(may.met, 1); assert.equal(M.monthFacts('2026-04').days, 0); assert.match(M.factsFor('real', f, may)[0], /Засчитано 3 из 19 дней/);
}));
test('итог предлагается в последний день и первую неделю, один раз, и только когда есть данные', () => {
  const go = (d, months = [], start = '2026-01-01') => at(d + 'T12:00:00', () => { const c = fresh(); c.hist.start = start; c.habits = [hab('h', 'x')]; c.months = months; return M.monthDue(); });
  assert.equal(go('2026-06-30'), '2026-06'); assert.equal(go('2026-06-29'), ''); assert.equal(go('2026-07-01'), '2026-06'); assert.equal(go('2026-07-07'), '2026-06'); assert.equal(go('2026-07-08'), ''); assert.equal(go('2027-01-02'), '2026-12'); assert.equal(go('2026-02-28'), '2026-02');
  assert.equal(go('2026-07-01', [{ id: '2026-06', a: {}, change: '', done: '2026-06-30' }]), ''); assert.equal(go('2026-07-01', [{ id: '2026-06', a: {}, skip: 1 }]), ''); assert.equal(go('2026-07-01', [], '2026-06-28'), '', 'меньше недели данных');
});
test('изменение видно в своём месяце и пропадает через месяц', () => {
  const go = d => at(d + 'T12:00:00', () => { fresh().months = [{ id: '2026-06', a: { real: 'x' }, change: 'Спать', done: '2026-06-30' }]; return M.currentChange(); });
  assert.equal(go('2026-06-30').on, '2026-07'); assert.equal(go('2026-07-20').text, 'Спать'); assert.equal(go('2026-08-01'), null);
});
test('данные: старая копия открывается, новое сохраняется, мусор отбрасывается', () => {
  const old = emptyConfig(); delete old.months; delete old.audits; const n = normalize(old); assert.deepEqual([n.months, n.audits], [[], []]);
  const c = fresh(); c.tasks = [task('t', 'Т', { act: 'prep' }), task('u', 'У')]; c.months = [{ id: '2026-06', a: { real: 'да' }, change: 'Спать', done: '2026-06-30', f: { met: 3, days: 30, p: null, best: 2, tasks: 1 } }, { id: 'мусор' }];
  c.audits = [{ id: '2026-06-01', date: '2026-06-01', items: [{ id: 'i', t: 'Соцсети', min: 60, k: 'habit' }, { t: 'плохо', k: 'нет' }], give: { dir: 'd', min: 15 } }, { date: '2026-06-02', items: [] }];
  const x = normalize(JSON.parse(JSON.stringify(c))); assert.deepEqual(x.months, [c.months[0]]); assert.equal(x.audits.length, 1); assert.equal(x.audits[0].items.length, 1); assert.equal(x.tasks[0].act, 'prep'); assert.equal('act' in x.tasks[1], false);
  const y = normalize(unflatten(x.meta.id, flatten(x), null, () => emptyConfig())); assert.deepEqual(y.months, x.months); assert.deepEqual(y.audits, x.audits); for (const k of flatten(x).keys()) assert.equal(known(k), true, k);
});
test('ответы и аудит не попадают в «Друзья» и картинку', async () => {
  const fs = await import('node:fs'); for (const f of ['friends', 'share']) assert.doesNotMatch(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), /\.months|\.audits/);
});
