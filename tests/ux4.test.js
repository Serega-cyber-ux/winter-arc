// Этап 4 (UX): быстрый ввод без формы, когда всё понятно; подписи меню в горизонтальном положении; поиск.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 25, 12, 0) }); // пятница, полдень
const { MODAL } = await import('./dom.js');
const { fresh, dayKey, sched } = await import('./helpers.js');
const { dayLog } = await import('../js/store.js');
const { parseQuick } = await import('../js/quick.js');
const { UI, ACTIONS } = await import('../js/ui.js');
await import('../js/forms.js'); await import('../js/planning.js');
const { doubt, addQuick } = await import('../js/quicksave.js');
const { search, searchHtml } = await import('../js/search.js');
UI.render = () => {};
const act = (a, dataset = {}) => ACTIONS[a]({ dataset });
const why = t => doubt(parseQuick(t));

test('12. понятные фразы сохраняются сразу', () => {
  fresh();
  for (const t of ['завтра 19:00 тренировка, напомни за 10 мин', '28 декабря 10:00-11:30 врач, напомнить за час и за 10 минут', 'каждый понедельник 18:30 бассейн', 'оплатить интернет 1-го числа', 'пн 19:00 тренировка', 'купить молоко', 'звонок в 7 вечера', 'задача: подготовить презентацию на 2 ч завтра',
    'Выучить 50 слов', 'встреча с Мариной завтра 15:00', 'купить подарок до 31 декабря', 'по будням 08:00 английский', 'сделать дз по алгебре к понедельнику', 'завтра с 10 до 12 учёба', 'подготовиться к экзамену', 'пробежка 5 км завтра 8:00'])
    assert.equal(why(t), '', t);
});
test('12. при сомнении — форма', () => {
  fresh();
  for (const t of ['завтра вечером кино', 'встреча в 5', 'завтра в 5 встреча', 'тренировка 19:00 или 20:00', 'завтра или послезавтра врач', 'через час позвонить', 'на выходных уборка', 'на следующей неделе врач', 'напомни купить хлеб', 'сегодня 9:00 врач', 'врач 9:00', '25:00 врач', 'завтра 19:70 врач',
    '31 февраля врач', 'завтра', 'футбол во вторник и четверг 18:00', 'завтра 10-12 учёба', 'раз в две недели стрижка', 'каждую неделю 10:00 планёрка', 'тренировка завтра в семь', '20 декабря 10:00 врач', 'в пятницу отчёт', 'сегодня 12:05 звонок, напомни за час', 'купить хлеб, напомни за час', '5'])
    assert.notEqual(why(t), '', t);
});
test('12. конфликт по времени и выключенная функция — форма с объяснением', () => {
  const c = fresh(); c.schedule.push(sched('Учёба', '15:00', '17:00', { type: 'busy' }));
  assert.match(why('завтра 16:00 врач'), /Учёба/); assert.match(why('каждый понедельник 16:30 бассейн'), /Учёба/); assert.match(why('задача: завтра 16:00 сдать отчёт'), /Учёба/);
  assert.equal(why('завтра 18:00 врач'), '');
  c.features.recur = false; assert.notEqual(why('оплатить интернет 1-го числа'), ''); c.features.notify = false; assert.notEqual(why('завтра 19:00 тренировка, напомни за 10 мин'), '');
  c.features.schedule = false; assert.notEqual(why('завтра 18:00 врач'), '');
});
test('12. предлог в названии не теряется', () => {
  assert.equal(parseQuick('встреча с Мариной завтра 15:00').title, 'Встреча с Мариной');
  assert.equal(parseQuick('завтра с 19:00 тренировка').title, 'Тренировка');
});
const type = text => { const old = document.querySelector, el = { value: text, focus() {} }; document.querySelector = s => (s === '#q-in' ? el : old(s)); MODAL.innerHTML = ''; UI.undo = null; act('q-go'); document.querySelector = old; };
test('12. из строки: сохранено без формы, «Отменить» убирает; сомнение — форма, ничего не сохранено', () => {
  const c = fresh(); type('завтра 19:00 тренировка, напомни за 10 мин');
  assert.equal(MODAL.innerHTML, ''); assert.equal(c.events.length, 1);
  const e = c.events[0]; assert.deepEqual([e.title, e.date, e.start, e.remind], ['Тренировка', dayKey(1), '19:00', [10]]);
  UI.undo(); assert.equal(c.events.length, 0);
  type('завтра вечером кино'); assert.match(MODAL.innerHTML, /id="m-title"/); assert.equal(c.tasks.length + c.events.length, 0);
  const x = addQuick(parseQuick('купить молоко')); assert.equal(x.kind, 'task'); act('q-edit', { k: x.kind, v: x.id }); assert.match(MODAL.innerHTML, /Купить молоко/);
});

test('13. у каждого раздела есть короткая подпись для горизонтального положения, подписи не спрятаны', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8'), land = css.slice(css.indexOf('телефон горизонтально'));
  assert.doesNotMatch(land.slice(0, 2500), /\.nav-btn span\{position:absolute;width:1px/); assert.match(land.slice(0, 2500), /content:attr\(data-s\)/);
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'); assert.match(app, /data-s="\$\{SHORT\[id\] \|\| n\}"/);
});

const fill = () => {
  const c = fresh(); c.tasks.push({ id: 't1', title: 'Купить ёлку', cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, sub: [{ id: 'x', t: 'гирлянда', d: false }], spent: 0 });
  c.events.push({ id: 'e1', title: 'Ёлка в школе', cat: 'other', type: 'activity', date: dayKey(1), start: '10:00', end: '', note: 'взять костюм' }); c.schedule.push(sched('Бассейн', '18:00', '', { id: 's1' }));
  c.habits.push({ id: 'h1', title: 'Зарядка у ёлки', cat: 'other', days: [1] }); c.goals.push({ id: 'g1', title: 'Нарядить ЁЛКУ', horizon: 'season', cat: 'other', note: '', steps: [{ t: 'шары', d: false }], progress: 0 });
  dayLog(dayKey(-3), true).note = 'Ставили елку всей семьёй'; return c;
};
test('14. поиск: группы, ё/е и регистр не важны, части слов, заметки, пункты и шаги', () => {
  fill(); const ids = q => search(q).map(g => g.id + ':' + g.items.map(x => x.v).join(','));
  assert.deepEqual(ids('елк'), ['tasks:t1', 'schedule:e1', 'habits:h1', 'goals:g1', 'journal:' + dayKey(-3)]);
  assert.deepEqual(ids('Ёлка школ'), ['schedule:e1']); assert.deepEqual(ids('костюм'), ['schedule:e1']); assert.deepEqual(ids('гирлянд'), ['tasks:t1']); assert.deepEqual(ids('шары'), ['goals:g1']); assert.deepEqual(ids('бассейн'), ['schedule:s1']);
  assert.deepEqual(ids(''), []); assert.deepEqual(ids('  '), []); assert.match(searchHtml('жираф'), /Ничего не нашлось/);
});
test('14. выключенные функции в поиск не попадают', () => {
  const c = fill(); Object.assign(c.features, { goals: false, journal: false, habits: false }); assert.deepEqual(search('елк').map(g => g.id), ['tasks', 'schedule']);
  c.features.tasks = false; c.features.schedule = false; assert.deepEqual(search('елк'), []);
});
test('14. нажатие открывает запись; текст записи экранируется', () => {
  const c = fill(); act('search'); assert.match(MODAL.innerHTML, /id="s-in"/);
  const open = (g, v) => { act('s-open', { g, k: g === 'schedule' ? (v[0] === 'e' ? 'event' : 'sched') : '', v }); return MODAL.innerHTML; };
  assert.match(open('tasks', 't1'), /Купить ёлку/); assert.match(open('schedule', 'e1'), /Ёлка в школе/); assert.match(open('habits', 'h1'), /Зарядка у ёлки/); assert.match(open('goals', 'g1'), /Нарядить ЁЛКУ/); assert.match(open('journal', dayKey(-3)), /Ставили елку/);
  c.tasks[0].title = '<b>ёлка</b>'; assert.ok(!searchHtml('елк').includes('<b>ёлка')); 
});
