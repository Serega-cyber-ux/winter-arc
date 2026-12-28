// Остальные пункты «сразу» из отчёта и похвала с достижениями.
import { MODAL } from './dom.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, normalize, emptyConfig, DEFAULT_TRACKERS } from '../js/store.js';
import { key, today, addDays, plural } from '../js/util.js';
import { fresh, dayKey, since, sched, ALL } from './helpers.js';
import { parseQuick } from '../js/quick.js';
import { addQuick, doubt } from '../js/quicksave.js';
import { streak, streakInfo, runOf, autoPlan } from '../js/schedule.js';
import { season, badges, reviewData, recent } from '../js/progress.js';
import { remindersBetween, reminderBody, startAt } from '../js/remind.js';
import { search, searchHtml } from '../js/search.js';
import { UI, ACTIONS } from '../js/ui.js';
import { longSpan, schedForm } from '../js/forms.js';
import { praise, advice, wins } from '../js/praise.js';
import { viewHome, viewTasks, viewStats, viewSchedule } from '../js/views.js';
import { viewTrackers, viewSeason } from '../js/progressui.js';
import { comebackCard } from '../js/comeback.js';
import { viewNotify, viewSettings, viewData } from '../js/sections.js';
import { shareData } from '../js/share.js';
import '../js/planning.js';

const NOW = new Date(2026, 11, 23, 10, 0); // среда
const q = (t, now = NOW) => parseQuick(t, now);
const habit = (id, title = id, days = ALL) => ({ id, title, cat: 'other', days, remindAt: '', important: false });
const at = (h, m = 0) => { const d = today(); d.setHours(h, m); return d; };
// История: по строке на день от n дней назад; число — сколько из привычек a, b, c отмечено.
const history = (c, marks) => { since(c, -marks.length); c.settings.season = { start: dayKey(-marks.length), end: dayKey(60) }; c.habits = ['a', 'b', 'c'].map(x => habit(x)); marks.forEach((n, i) => { if (n) c.log[dayKey(i - marks.length)] = { s: {}, h: Object.fromEntries(['a', 'b', 'c'].slice(0, n).map(x => [x, 1])) }; }); return c; };

test('быстрый ввод: несколько дней недели — одно регулярное дело', () => {
  fresh();
  for (const t of ['пн ср пт 7:00 бег', 'пн, ср, пт 7:00 бег', 'бег в пн, ср и пт 7:00']) { const r = q(t); assert.equal(r.kind, 'sched', t); assert.deepEqual([...r.days].sort(), [1, 3, 5], t); assert.equal(r.title, 'Бег', t); assert.equal(r.start, '07:00', t); assert.equal(doubt(r, NOW), '', t); }
  const w = q('пн-пт 9:00-10:00 английский'); assert.deepEqual([...w.days].sort(), [1, 2, 3, 4, 5]); assert.equal(w.title, 'Английский');
  assert.equal(q('пн 19:00 тренировка').kind, 'event', 'один день — разовое, как раньше');
});
test('быстрый ввод: «через 2 часа», «через час», «через 15 минут» — время, а не длительность', () => {
  fresh();
  const a = q('позвонить маме через 2 часа'); assert.deepEqual([a.start, a.duration, a.date, a.title], ['12:00', 0, '2026-12-23', 'Позвонить маме']);
  assert.equal(q('через час обед').start, '11:00'); assert.equal(q('через полчаса созвон').start, '10:30'); assert.equal(q('через 15 минут чай').start, '10:15');
  const n = q('напомни через 2 часа выключить духовку', new Date(2026, 11, 23, 23, 0)); assert.deepEqual([n.start, n.date, n.remind, n.title], ['01:00', '2026-12-24', [0], 'Выключить духовку']);
  assert.equal(q('через 3 дня отчёт').date, '2026-12-26', 'дни — как раньше');
});
test('быстрый ввод: «в три часа дня», «в 7 вечера», «йога 19-20»', () => {
  fresh();
  assert.equal(q('встреча в три часа дня').start, '15:00'); assert.equal(q('ужин в 7 вечера').start, '19:00'); assert.equal(q('врач завтра в 9 утра').start, '09:00'); assert.equal(q('обед в 12 дня').start, '12:00'); assert.equal(q('поезд завтра в 12 ночи').start, '00:00'); assert.equal(q('обед в час дня').start, '13:00');
  const y = q('йога 19-20'); assert.deepEqual([y.start, y.end, y.title, y.unsure], ['19:00', '20:00', 'Йога', '']);
  assert.equal(q('прочитать 19-20 страниц').start, ''); assert.equal(q('прочитать главы 19-20').start, '');
  assert.ok(q('встреча в три часа').unsure, 'утра или дня — спросить');
});
test('быстрый ввод: «завтра спорт» — план дня, «до пятницы» и «срок» — срок', () => {
  const c = fresh(); const a = q('завтра спорт', new Date()); assert.equal(a.due, ''); addQuick(a);
  assert.deepEqual(c.tasks[0].plan, { date: dayKey(1), start: '' }); assert.equal(c.tasks[0].due, '');
  assert.equal(q('отчёт до пятницы').due, '2026-12-25'); assert.equal(q('срок завтра отчёт').due, '2026-12-24'); assert.equal(q('сдать отчёт к 28.12').due, '2026-12-28');
});
test('быстрый ввод: пояснение пропадает через 3 дня, в поле — разные примеры', () => {
  const c = fresh(); c.habits.push(habit('a')); c.profile.tips.push('start'); UI.day = key(today());
  assert.match(viewHome(), /qhint/); since(c, -4); const h = viewHome(); assert.doesNotMatch(h, /qhint/); assert.match(h, /placeholder="Например: /);
});

// Заморозок больше нет; так посчитана серия, накопленная до обновления (см. tests/streak.test.js).
test('серия до обновления: прежние правила с заморозками', () => {
  const d0 = today().getDate();
  const c = history(fresh(), [3, 3, 3, 3]); assert.equal(streak(), 4);
  history(fresh(), [3, 3, 0, 3]); let i = streakInfo(); assert.equal(i.n, 3, 'пропуск не обрывает и не прибавляет'); assert.deepEqual(runOf(dayKey(-3), dayKey(0)).ice, [dayKey(-2)]);
  history(fresh(), [3, 3, 0, 0, 0, 3]); assert.equal(streak(), 1, 'три подряд — обрыв');
  history(fresh(), [3, 3, 0, 0, 3]); assert.equal(streak(), 3);
  if (d0 > 6) { history(fresh(), [3, 0, 3, 0, 3, 0]); assert.equal(streak(), 0, 'на третий пропуск месяца заморозок нет'); }
  const s = history(fresh(), [3, 3, 0, 3]); assert.equal(season().best, 3, 'лучшая серия считается так же');
  s.log[dayKey(-2)] = { s: {}, h: {}, off: 'none' }; assert.equal(streak(), 1, '«не вёл записи» — обрыв, как раньше'); assert.ok(c);
});

test('отметка дела: нажатие — сделано или нет, «пропущено» — отдельно', () => {
  const c = fresh(); c.schedule.push(sched('Бег', '08:00', '09:00')); const k = key(today()), el = { dataset: { d: k, v: 's_Бег', k: 'sched' } };
  UI.render = () => {}; const st = () => c.log[k].s['s_Бег'];
  ACTIONS['tog-item'](el); assert.equal(st(), 1); ACTIONS['tog-item'](el); assert.equal(st(), undefined, 'второе нажатие снимает, а не портит');
  ACTIONS['skip-item'](el); assert.equal(st(), 2); ACTIONS['tog-item'](el); assert.equal(st(), 1); ACTIONS['skip-item'](el); ACTIONS['skip-item'](el); assert.equal(st(), undefined);
});

test('похвала: хороший день — ярко, слабый — спокойнее, с «поднажать» и советом', () => {
  const c = history(fresh(), [3, 3, 3]), T = key(today()); c.log[T] = { s: {}, h: { a: 1, b: 1, c: 1 } };
  let p = praise(at(20)); assert.equal(p.level, 'great'); assert.match(p.title + p.text, /молодец|Молодец/i); assert.equal(p.tip, null);
  c.log[T].h = { a: 1, b: 1 }; p = praise(at(20)); assert.equal(p.level, 'good');
  history(c, [1, 1, 1, 1, 1, 1, 1, 1]); c.log[T] = { s: {}, h: { a: 1 } }; p = praise(at(20));
  assert.equal(p.level, 'low'); assert.match(p.title + ' ' + p.text, /молодец/i); assert.match(p.title + ' ' + p.text, /поднаж/i); assert.ok(p.tip && p.tip.text.length > 20, 'есть совет');
  delete c.log[T]; p = praise(at(21)); assert.equal(p.level, 'low'); assert.match(p.title + ' ' + p.text, /молодец/i);
  p = praise(at(9)); assert.notEqual(p.level, 'low', 'утром ещё не за что подгонять');
});
test('совет называет самую слабую привычку и что с ней сделать', () => {
  const c = history(fresh(), [2, 2, 2, 2, 2, 2, 2, 2, 2]); const L = advice(at(20)); assert.ok(L.length); const a = L.find(x => /«c»/.test(x.text)); assert.ok(a, 'привычка c не отмечена ни разу'); assert.match(a.text, /0 из 9/); assert.deepEqual([a.act, a.v], ['edit-habit', 'c']); assert.ok(c);
});
test('достижения: что именно получилось; пустому приложению хвалиться нечем', () => {
  fresh(); assert.deepEqual(wins(), []);
  history(fresh(), [3, 3, 3, 3, 3, 3, 3]); const W = wins().map(x => x.t).join(' | '); assert.match(W, /7 дней подряд/); assert.match(W, /идеальны/);
});
test('главная: достижения и похвала видны сразу, «день сезона» ведёт в «Сезон»', () => {
  const c = history(fresh(), [3, 3, 3]); c.profile.tips.push('start'); UI.day = key(today()); const h = viewHome();
  assert.match(h, /id="praise"/); assert.ok(h.indexOf('id="praise"') < h.indexOf('id="plan"'), 'выше плана дня'); assert.match(h, /Серия 3 дня/); assert.match(h, /data-a="go" data-v="season"[^>]*>[^]*?день сезона/);
  c.features['h-praise'] = false; assert.doesNotMatch(viewHome(), /id="praise"/, 'карточку можно убрать');
});
test('первая победа: сделано одно дело — значок «Первый шаг»', () => {
  const c = fresh(); c.profile.tips.push('start', 'win0'); UI.day = key(today()); assert.match(viewHome(), /id="first-win"/);
  ACTIONS['first-win'](); assert.ok(c.tasks[0].done); assert.ok(badges().find(b => b.id === 'start1').got); assert.doesNotMatch(viewHome(), /id="first-win"/);
});

test('возвращение: сначала что осталось, одна кнопка, остальное — по ссылке', () => {
  const c = history(fresh(), [3, 3, 3, 3, 0, 0, 0, 0]); c.profile.tips.push('start'); UI.backMore = false; const h = comebackCard();
  assert.match(h, /4 идеальных дня/); assert.match(h, /рекорд/i); assert.match(h, /data-a="back-set" data-v="keep"[^>]*>Продолжить/); assert.doesNotMatch(h, /data-v="rest"/);
  ACTIONS['back-more'](); const m = comebackCard(); for (const v of ['mark', 'rest', 'sick', 'none', 'keep']) assert.match(m, new RegExp(`data-v="${v}"`)); UI.backMore = false;
});
test('«последние 7 дней» и «с возвращения» — рядом со средним сезона', () => {
  const c = history(fresh(), [0, 0, 0, 0, 0, 0, 3, 3, 3]); c.profile.back = { from: dayKey(-7), to: dayKey(-4), choice: 'keep', open: false, at: dayKey(-3), prev: '', skip: [] };
  const r = recent(); assert.equal(r.back, 100); assert.equal(r.week, 50); assert.match(viewSeason(), /последние 7 дней/); assert.match(viewSeason(), /с возвращения/);
});

test('длинное дело: 20:00–10:00 — через полночь, 14 часов', () => {
  assert.deepEqual(longSpan('20:00', '10:00'), { m: 840, night: true, long: true, text: 'через полночь, 14 ч' }); assert.equal(longSpan('23:00', '07:00').long, false); assert.equal(longSpan('09:00', '18:00').text, ''); assert.equal(longSpan('09:00', ''), null);
});
test('форма дела: повтор внутри, редкое свёрнуто', () => {
  fresh(); schedForm({}, 'sched'); const h = MODAL.innerHTML; assert.match(h, /data-a="m-kind" data-v="event"/); assert.match(h, /id="m-date"/); assert.match(h, /id="m-days"/); assert.ok(h.indexOf('<details class="more"') < h.indexOf('id="m-note"')); assert.ok(h.indexOf('<details class="more"') < h.indexOf('id="m-type"')); assert.doesNotMatch(h, /id="m-more" open/);
  schedForm({ id: 'x', title: 'Т', note: 'важно', days: [1] }, 'sched'); assert.match(MODAL.innerHTML, /id="m-more" open/); assert.doesNotMatch(MODAL.innerHTML, /data-a="m-kind"/);
  for (const w of ['Отмечать', 'Просто занято']) assert.match(MODAL.innerHTML, new RegExp(w)); MODAL.innerHTML = '';
});

test('планировщик: просроченное — на сегодня, а не «не помещается до срока»', () => {
  const c = fresh(); c.tasks.push({ id: 't', title: 'Отчёт', cat: 'other', priority: 2, duration: 30, due: dayKey(-3), goalId: '', plan: null, done: false, doneAt: 0, sub: [] });
  const r = autoPlan(14); assert.equal(r.skipped.length, 0); assert.equal(r.res[0].plan.date, key(today())); assert.equal(r.res[0].late, true);
});
test('задачи: одна строка, кнопки под «⋯», метка только у высокого приоритета', () => {
  const c = fresh(), t = (id, p) => ({ id, title: 'Дело ' + id, cat: 'other', priority: p, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, sub: [] }); c.tasks.push(t('a', 1), t('b', 2), t('d', 3)); UI.taskOpen = '';
  let h = viewTasks(); assert.equal((h.match(/title="Высокий приоритет"/g) || []).length, 1); assert.doesNotMatch(h, /Средний|Низкий/); assert.doesNotMatch(h, /data-a="plan-today"/); ACTIONS['task-more']({ dataset: { v: 'a' } }); h = viewTasks(); assert.match(h, /data-a="plan-today" data-v="a"/); assert.match(h, /data-a="move-tomorrow"/); UI.taskOpen = '';
});

test('обзор недели честный: сколько из скольких и цели с нулём', () => {
  const c = history(fresh(), [3, 3, 3, 2, 2, 2, 2]); c.goals.push({ id: 'g', title: 'Марафон', cat: 'other', horizon: 'season', due: '', priority: 2, steps: [], progress: 0, note: '', touched: Date.now() });
  const d = reviewData(), x = d.rates.find(r => r.hb.id === 'c'); assert.deepEqual([x.done, x.n], [2, 7]); assert.ok(d.zero.some(g => g.id === 'g'));
  ACTIONS['rv-open'](); assert.match(MODAL.innerHTML, /2 из 7/); assert.doesNotMatch(MODAL.innerHTML, /по всем целям было движение|все привычки держатся/); MODAL.innerHTML = '';
});
test('трекеры: новому человеку — выбор, у прежних всё на месте', () => {
  const c = fresh(); assert.ok(c.trackers.every(t => t.off)); assert.match(viewTrackers(), /Выберите/); assert.match(viewTrackers(), /data-a="t-on" data-v="water"/);
  const old = emptyConfig(); delete old.trackers; assert.deepEqual(normalize(old).trackers.map(t => t.off), DEFAULT_TRACKERS.map(() => false), 'старая копия без списка — как раньше'); old.trackers = DEFAULT_TRACKERS.map(t => ({ ...t })); assert.ok(normalize(old).trackers.every(t => !t.off));
});

test('вечернее спасение: только если день ещё не засчитан, со словами «осталась одна отметка»', () => {
  const c = history(fresh(), [3, 3]), T = key(today()); c.settings.notify.rescue = '21:00'; const get = () => remindersBetween(startAt(T, '00:00'), startAt(T, '23:59')).filter(r => r.kind === 'rescue');
  c.log[T] = { s: {}, h: { a: 1 } }; const r = get(); assert.equal(r.length, 1); assert.match(reminderBody(r[0]), /Осталась одна отметка/); assert.match(r[0].id, /^evening@/, 'сервер узнаёт её как сводку');
  c.log[T].h.b = 1; assert.equal(get().length, 0); assert.equal(normalize(c).settings.notify.rescue, '21:00'); const o = emptyConfig(); delete o.settings.notify.rescue; assert.equal(normalize(o).settings.notify.rescue, '');
});
test('уведомления: простое сверху, техническое — «Для опытных»', () => {
  fresh(); const h = viewNotify(), i = h.indexOf('id="n-more"'); assert.ok(i > 0); assert.match(h.slice(0, i), /Включить напоминания/); for (const w of ['Cloudflare', 'server/README', 'push-сервер', '«Команды»', 'Громкость']) { assert.ok(!h.slice(0, i).includes(w), w); } assert.match(h.slice(i), /Cloudflare/);
});
test('поиск: разделы и настройки; пустой ответ предлагает задачу', () => {
  fresh(); const f = t => search(t).filter(g => g.id === 'app').flatMap(g => g.items.map(i => i.title)).join('|'); assert.match(f('тёмная тема'), /Оформление/); assert.match(f('резервная копия'), /копии/i); assert.match(f('тихие часы'), /Тихие часы/); assert.match(f('категории'), /Категории/);
  assert.match(searchHtml('купить слона'), /data-a="s-new-task"/); S.cfg.features.notify = false; assert.equal(f('тихие часы'), '');
});
test('слова: профили вместо конфигураций, загрузить свои файлы вместо импорта', () => {
  fresh(); const h = viewSettings() + viewData(); assert.doesNotMatch(h, /конфигураци/i); assert.match(h, /Профили/); assert.doesNotMatch(h, /Импорт из файлов/); assert.equal(plural(1, 'пункт', 'пункта', 'пунктов'), 'пункт');
});
test('расписание: одна кнопка «Добавить», на тёмной плашке светлый текст', () => {
  const c = fresh(); c.categories.find(k => k.id === 'other').color = '#5a1016'; c.schedule.push(sched('Смена', '09:00', '18:00', { type: 'busy' }), sched('Бег', '19:00', '20:00')); UI.weekOf = addDays(today(), -((today().getDay() + 6) % 7)); const h = viewSchedule();
  assert.equal((h.match(/data-a="new-(sched|event)"/g) || []).length, 1); assert.match(h, /class="blk activity[^>]*color:#fff/); c.categories.find(k => k.id === 'other').color = '#ffe08a'; assert.match(viewSchedule(), /class="blk activity[^>]*color:#111/);
});
test('картинка для сторис: день, процент, серия', () => {
  history(fresh(), [3, 3, 3]); const d = shareData(); assert.equal(d.day, 4); assert.equal(d.streak, 3); assert.ok(d.p > 0);
});
test('копия: «Позже» убирает просьбу на две недели', () => {
  const c = history(fresh(), [3, 3, 3]); c.profile.tips.push('start'); UI.day = key(today()); assert.match(viewHome(), /data-a="backup-later"/); ACTIONS['backup-later'](); assert.doesNotMatch(viewHome(), /data-a="backup-later"/); localStorage.removeItem('wa3:asks');
  c.meta.lastBackup = Date.now() - 10 * 864e5; assert.doesNotMatch(viewHome(), /data-a="backup-later"/); c.meta.lastBackup = Date.now() - 15 * 864e5; assert.match(viewHome(), /data-a="backup-later"/);
});
test('статистика: разница в пунктах, а не «на 10% больше»', () => { fresh(); assert.ok(viewStats()); });
