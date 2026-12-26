// Функции приложения: каждую можно убрать и вернуть, данные при этом целы; без всего, что можно убрать,
// разделы показываются без ошибок и без ссылок в никуда.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.Notification = { permission: 'default' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test', platform: '', maxTouchPoints: 0 }, configurable: true });
globalThis.matchMedia = () => ({ matches: false });
globalThis.location = { protocol: 'https:', search: '', pathname: '/' };
globalThis.document = { documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} }, body: { style: {} }, querySelectorAll: () => [], querySelector: s => (s === '#modal' ? MODAL : null), addEventListener() {}, getElementById: () => null };
const MODAL = { innerHTML: '' };

const { fresh, dayKey, sched } = await import('./helpers.js');
const { S, normalize, dayLog } = await import('../js/store.js');
const F = await import('../js/features.js');
const { UI, ACTIONS } = await import('../js/ui.js');
const { CHANGES } = await import('../js/forms.js');
const { PCHANGES } = await import('../js/personalize.js');
const { SCHANGES } = await import('../js/settings.js');
const V = await import('../js/views.js'); await import('../js/search.js');
const SEC = await import('../js/sections.js');
const { remindersBetween } = await import('../js/remind.js');
const { pushPayload } = await import('../js/push.js');
const { dayItems, dayProgress, freezePast } = await import('../js/schedule.js');
const { buildICS } = await import('../js/calendar.js');
const { splitTomorrow } = await import('../js/notifysettings.js');
await import('../js/alarm.js');

const PU = await import('../js/progressui.js');
const VIEWS = { home: V.viewHome, schedule: V.viewSchedule, tasks: V.viewTasks, habits: V.viewHabits, goals: V.viewGoals, calendar: V.viewCalendar, stats: V.viewStats, journal: PU.viewJournal, trackers: PU.viewTrackers, season: PU.viewSeason, notify: SEC.viewNotify, look: SEC.viewLook, data: SEC.viewData, settings: SEC.viewSettings };
const ALLCH = { ...CHANGES, ...PCHANGES, ...SCHANGES };

function filled() {
  const c = fresh(), T = dayKey(0);
  c.profile.name = 'Тест';
  c.schedule.push(sched('Зарядка', '07:00', '07:30', { remind: [10] }), sched('Работа', '09:00', '18:00', { type: 'busy' }));
  c.events.push({ id: 'e1', title: 'Врач', cat: 'health', type: 'activity', date: T, start: '23:58', end: '', note: '', remind: [0], important: false });
  c.tasks.push({ id: 't1', title: 'Отчёт', cat: 'work', priority: 1, duration: 30, due: T, goalId: 'g1', plan: { date: T, start: '23:59' }, done: false, doneAt: 0, remind: [0], important: false, repeat: { k: 'week', days: [1] }, next: '', sub: [{ id: 'x', t: 'Пункт', d: false }] });
  c.tasks.push({ id: 't0', title: 'Старая', cat: 'work', priority: 2, duration: 30, due: '', goalId: '', plan: { date: dayKey(-2), start: '10:00' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [] });
  c.tplUndo = { date: T, name: 'Выходной', added: [], removed: [], skipped: [] };
  c.goals.push({ id: 'g1', title: 'Сдать проект', cat: 'work', horizon: 'month', due: '', priority: 1, steps: [{ id: 'st', t: 'Шаг', d: false }], progress: 0, note: '' });
  c.habits.push({ id: 'h1', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '23:59', important: false });
  c.priorities.push('Здоровье'); c.rules.push('Без телефона утром');
  c.settings.notify.morning = '23:59';
  dayLog(dayKey(-1), true).s['s_Зарядка'] = 1;
  dayLog(dayKey(-1), true).j = { mood: 4, sleepH: 7 };
  dayLog(dayKey(-1), true).t = { water: 2 }; dayLog(dayKey(-2), true).t = { water: 1.5 };
  dayLog(dayKey(-1), true).fz = { t1: 1200 }; c.tasks[0].spent = 1200;
  c.focus.run = { task: 't1', start: Date.now() - 60e3, sig: 0 };
  return c;
}
// Все разделы, которые сейчас видны в меню, показываются без ошибок; у кнопок есть обработчики;
// переходы ведут только в видимые разделы.
function checkAll(label) {
  const out = {};
  for (const [id, v] of Object.entries(VIEWS)) {
    if (!F.tabOn(id)) continue;
    UI.tab = id;
    const h = v(); out[id] = h;
    for (const [, a] of h.matchAll(/data-a="([^"]+)"/g)) assert.ok(a === 'go' || ACTIONS[a], `${label}/${id}: нет обработчика ${a}`);
    for (const [, c] of h.matchAll(/data-c="([^"]+)"/g)) assert.ok(ALLCH[c], `${label}/${id}: нет обработчика поля ${c}`);
    for (const [, t] of h.matchAll(/data-a="go" data-v="([^"]+)"/g)) assert.ok(F.tabOn(t), `${label}/${id}: ссылка в убранный раздел ${t}`);
    for (const [, t] of h.matchAll(/data-a="feat-off" data-v="([^"]+)"/g)) assert.ok(F.isOn(t), `${label}/${id}: кнопка «Убрать» у уже убранной ${t}`);
    assert.doesNotMatch(h.replace(/data-[a-z]+="[^"]*"/g, ''), /undefined|NaN|\[object/, `${label}/${id}`);
  }
  return out;
}

test('по умолчанию включено всё', () => {
  fresh();
  F.FEATURES.forEach(f => assert.equal(F.isOn(f.id), true, f.id));
  assert.deepEqual(S.cfg.features, {});
});

test('каждую функцию можно убрать и вернуть — разделы работают, данные целы', () => {
  for (const f of F.FEATURES) {
    const c = filled(), before = JSON.stringify({ s: c.schedule, e: c.events, t: c.tasks, g: c.goals, h: c.habits, p: c.priorities, r: c.rules, l: c.log, tp: c.templates, tr: c.trackers });
    F.setFeature(f.id, false);
    assert.equal(F.isOn(f.id), false, f.id);
    checkAll('без ' + f.id);
    F.setFeature(f.id, true);
    assert.equal(F.isOn(f.id), true);
    assert.equal(JSON.stringify({ s: c.schedule, e: c.events, t: c.tasks, g: c.goals, h: c.habits, p: c.priorities, r: c.rules, l: c.log, tp: c.templates, tr: c.trackers }), before, 'данные изменились: ' + f.id);
  }
});

test('убрано всё, что можно: остаются Главная, Данные, Настройки, и они работают', () => {
  filled();
  F.FEATURES.forEach(f => F.setFeature(f.id, false));
  const out = checkAll('без всего');
  assert.deepEqual(Object.keys(out).sort(), ['data', 'home', 'settings']);
  assert.equal(dayItems(dayKey(0)).length, 0);
  assert.deepEqual(remindersBetween(Date.now() - 864e5, Date.now() + 864e5), []);
  assert.doesNotMatch(out.home, /Распланировать|data-a="new-task"|Приоритеты|Правила дня|Свободное время/);
  assert.match(out.settings, /Функции приложения/);
  assert.match(out.settings, /Удалить данные/);
});

test('зависимости: без задач нет автопланировщика, без напоминаний — push и экспорта', () => {
  fresh();
  F.setFeature('tasks', false);
  assert.equal(F.isOn('autoplan'), false);
  assert.equal(F.ownOn('autoplan'), true);
  assert.deepEqual(F.missingDeps('autoplan'), ['tasks']);
  F.setFeature('tasks', true);
  assert.deepEqual(F.dependents('notify').map(f => f.id).sort(), ['ics', 'iphone', 'push']);
  assert.deepEqual(F.dependents('h-prio'), []);
});

test('убранная функция исчезает из напоминаний, push, экспорта и статистики', () => {
  filled();
  const now = Date.now(), win = [now - 3600e3, now + 2 * 864e5];
  const kinds = () => new Set(remindersBetween(...win).map(r => r.kind));
  assert.ok(kinds().has('habit'));
  F.setFeature('habits', false);
  assert.equal(kinds().has('habit'), false);
  assert.equal(dayProgress(dayKey(0)).total, 1 + 1 + 1); // зарядка, врач, отчёт — без привычки
  F.setFeature('habits', true); F.setFeature('tasks', false);
  assert.equal(kinds().has('task') || kinds().has('due'), false);
  assert.equal(dayItems(dayKey(0)).some(it => it.kind === 'task'), false);
  F.setFeature('tasks', true); F.setFeature('schedule', false);
  assert.equal(dayItems(dayKey(0)).some(it => it.kind === 'sched' || it.kind === 'event'), false);
  const ics = buildICS(S.cfg, { feat: { schedule: false, tasks: true, habits: true } });
  assert.doesNotMatch(ics.text, /Зарядка|Врач/);
  assert.match(ics.text, /Отчёт/);
  F.setFeature('schedule', true);
  assert.ok(pushPayload(now).length > 0);
  F.setFeature('push', false);
  assert.deepEqual(pushPayload(now), [], 'сервер получает пустой список и перестаёт присылать');
  F.setFeature('push', true); F.setFeature('notify', false);
  assert.deepEqual(pushPayload(now), []);
});

test('удаление данных — только отдельной кнопкой и только данных этой функции', () => {
  const c = filled();
  F.setFeature('habits', false);
  assert.equal(F.dataCount('habits'), 1);
  F.wipeData('habits');
  assert.equal(c.habits.length, 0);
  assert.equal(c.schedule.length, 2);
  F.wipeData('goals');
  assert.equal(c.goals.length, 0);
  assert.equal(c.tasks[0].goalId, '');
});

test('выбор функций хранится в конфигурации и в резервной копии', () => {
  const c = filled();
  F.setFeature('stats', false); F.setFeature('h-free', false);
  const back = normalize(JSON.parse(JSON.stringify(c)));
  assert.deepEqual(back.features, { stats: false, 'h-free': false });
  assert.deepEqual(normalize({ format: 'winter-arc', version: 1, features: { stats: 'нет', 'x y': false, goals: false } }).features, { goals: false });
});

test('переключатель в настройках убирает и возвращает функцию, раздел исчезает из меню', () => {
  filled(); UI.tab = 'stats';
  SCHANGES['feat-sw']({ dataset: { v: 'h-free' }, checked: false });
  assert.equal(F.isOn('h-free'), false);
  SCHANGES['feat-sw']({ dataset: { v: 'h-free' }, checked: true });
  assert.equal(F.isOn('h-free'), true);
  ACTIONS['feat-off-ok']({ dataset: { v: 'stats' } });
  assert.equal(F.tabOn('stats'), false);
  assert.equal(UI.tab, 'home', 'открытый раздел убран — переход на главную');
  // включение функции включает и то, без чего она не работает
  F.setFeature('tasks', false);
  SCHANGES['feat-sw']({ dataset: { v: 'autoplan' }, checked: true });
  assert.equal(F.isOn('autoplan'), true);
});

test('будильники на завтра: время без даты — передаются только те, что не прозвенят сегодня', () => {
  const now = new Date(2026, 11, 15, 14, 30).getTime();
  const r = splitTomorrow(['07:00|Зарядка', '14:30|Обед', '19:00|Тренировка'], now);
  assert.deepEqual(r.ok, ['07:00|Зарядка']);
  assert.deepEqual(r.later, ['14:30|Обед', '19:00|Тренировка']);
});

test('история и функции вместе: убранная функция не ломает прошлые снимки', () => {
  filled(); freezePast();
  const p = dayProgress(dayKey(-1));
  F.setFeature('schedule', false); F.setFeature('schedule', true);
  assert.deepEqual(dayProgress(dayKey(-1)), p);
});

test('пустая конфигурация с частью убранных функций: главная показывается', () => {
  for (const off of [[], ['schedule'], ['schedule', 'tasks'], ['schedule', 'tasks', 'habits', 'goals', 'import']]) {
    fresh(); off.forEach(id => F.setFeature(id, false));
    checkAll('пусто без ' + off.join(','));
  }
});
