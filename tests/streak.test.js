// Серия и шанс отыграться: один пропуск — «под угрозой», два подряд — срыв. Часы подменяются, время местное.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { S, dayLog, normalize, emptyConfig } from '../js/store.js';
import { key, today, addDays } from '../js/util.js';
import { streakInfo, streak, keepRun, credit, creditPast, trackMoves, dayMet, dayProgress, setDayOff, setEasy, byMin, goodDay } from '../js/schedule.js';
import { season } from '../js/progress.js';
import { remindersBetween, startAt } from '../js/remind.js';
import { applyDone } from '../js/alarm.js';
import { fresh } from './helpers.js';

process.env.TZ = 'Europe/Kyiv';
const at = (d, t = '12:00') => mock.timers.setTime(+new Date(`${d}T${t}:00`));
const D = n => `2026-03-${String(n).padStart(2, '0')}`;
mock.timers.enable({ apis: ['Date'], now: +new Date('2026-03-01T12:00:00') });
const hab = (id, extra = {}) => ({ id, title: 'Привычка ' + id, cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false, ...extra });
const dir = (id, extra = {}) => ({ id, title: 'Тело', goal: '', why: '', measure: '', mine: 'yes', state: 'active', created: D(1), closed: '', ...extra });
// n0 — серия к вечеру вчерашнего дня; привычка a связана с направлением, b — нет.
function start(d, n0 = 12) { at(d); const c = fresh(); c.hist.start = '2026-01-01'; c.dirs = [dir('d1')]; c.habits = [hab('a', { dir: 'd1', min: '10 минут' }), hab('b')]; c.run = { from: d, n: n0 }; trackMoves(); return c; }
const commit = () => S.beforeSave();
const mark = (id = 'a', k = key(today())) => { trackMoves(); const h = dayLog(k, true).h; if (h[id]) delete h[id]; else h[id] = 1; commit(); };

test('день засчитан одним действием по направлению; без направлений — от 60%', () => {
  const c = start(D(2)); mark('b'); assert.equal(streak(), 12, 'дело без направления серию не двигает');
  mark('a'); assert.equal(streak(), 13); assert.equal(dayLog(D(2)).ok, 1); assert.equal(dayMet(D(2)), true);
  const e = start(D(2)); e.dirs = []; e.habits = [hab('a'), hab('b'), hab('x')]; mark('a'); assert.equal(streak(), 12); mark('b'); assert.equal(streak(), 13);
  // Направление есть, но сегодня по нему ничего не стоит — правило 60%.
  const f = start(D(2)); f.habits = [hab('b')]; mark('b'); assert.equal(streak(), 13);
  assert.ok(c);
});
test('текущий день не пропуск, пока не закончился', () => { start(D(2)); mark(); at(D(3), '23:59'); const s = streakInfo(); assert.equal(s.n, 13); assert.equal(s.status, 'ok'); });

test('один пропуск: «под угрозой», возвращение — 12 становится 13', () => {
  start(D(2), 11); mark(); assert.equal(streak(), 12);
  at(D(4)); let s = streakInfo(); assert.equal(s.status, 'risk'); assert.equal(s.n, 12); assert.equal(s.missed, D(3));
  mark(); s = streakInfo(); assert.equal(s.status, 'ok'); assert.equal(s.n, 13); assert.equal(s.back, true);
  at(D(5)); assert.equal(streakInfo().n, 13); assert.equal(streakInfo().back, false);
});
test('два пропуска подряд: срыв до 0, потом серия с начала', () => {
  start(D(2), 11); mark(); at(D(5)); let s = streakInfo(); assert.equal(s.n, 0); assert.equal(s.status, 'lost'); assert.equal(s.lost, 12); assert.equal(s.lostAt, D(4));
  mark(); s = streakInfo(); assert.equal(s.n, 1); assert.equal(s.status, 'ok');
});
test('пропуски через день серию не сжигают, пропущенные дни в неё не входят', () => {
  start(D(2), 0); [2, 4, 6, 8].forEach((d, i) => { at(D(d)); if (i) assert.equal(streakInfo().status, 'risk'); mark(); assert.equal(streak(), i + 1); });
});
test('приложение не открывали несколько дней', () => {
  start(D(2), 11); mark(); at(D(12)); const s = streakInfo(); assert.equal(s.n, 0); assert.equal(s.status, 'lost'); assert.equal(s.lost, 12); assert.equal(s.lostAt, D(4), 'сгорела на второй день, а не сегодня');
});
test('отметка около полуночи: 23:59 — сегодня, 00:01 — уже новый день', () => {
  start(D(2), 5); at(D(2), '23:59'); mark(); assert.equal(streak(), 6); at(D(3), '00:01'); assert.equal(streakInfo().n, 6); assert.equal(streakInfo().status, 'ok');
  mark(); assert.equal(streak(), 7);
  // За вчера отметили после полуночи: в проценты входит, серию не спасает.
  start(D(2), 5); at(D(3), '00:01'); assert.equal(streakInfo().status, 'risk'); mark('a', D(2)); assert.equal(dayProgress(D(2)).done, 1); assert.equal(streakInfo().status, 'risk'); assert.equal(goodDay(D(2)), false);
});
test('«Выполнено» в уведомлении в 23:58, приложение открыли утром — день засчитан', () => {
  const c = start(D(2), 5), t = +new Date(D(2) + 'T23:58:00'); at(D(3), '09:00'); assert.equal(applyDone(`habit:a@${D(2)}T20:00`, t), true); assert.equal(streakInfo().n, 6); assert.equal(streakInfo().status, 'ok');
  start(D(2), 5); at(D(3), '09:00'); applyDone(`habit:a@${D(2)}T20:00`, +new Date(D(3) + 'T00:05:00')); assert.equal(streakInfo().status, 'risk', 'нажали после полуночи — поздно');
  assert.ok(c); assert.equal(typeof creditPast, 'function');
});
test('смена часового пояса не сжигает и не удваивает серию', () => {
  try {
    start(D(2), 5); mark(); at(D(3), '01:00'); mark(); assert.equal(streak(), 7);
    process.env.TZ = 'America/New_York'; new Date().getTimezoneOffset(); // улетели на запад: снова 2 марта
    assert.equal(key(today()), D(2)); let s = streakInfo(); assert.equal(s.n, 7); assert.equal(s.status, 'ok');
    mock.timers.setTime(+new Date(D(3) + 'T10:00:00')); assert.equal(streakInfo().n, 7, 'тот же день второй раз не прибавляется');
    mock.timers.setTime(+new Date(D(4) + 'T10:00:00')); mark(); assert.equal(streak(), 8);
    process.env.TZ = 'Asia/Tokyo'; assert.equal(streakInfo().status, 'ok'); assert.equal(streakInfo().n, 8);
  } finally { process.env.TZ = 'Europe/Kyiv'; }
});
test('перевод часов на летнее время дни не теряет', () => { start('2026-03-28', 3); mark(); at('2026-03-29'); mark(); at('2026-03-30'); mark(); assert.equal(streak(), 6); });

test('отдых и болезнь серию не спасают, минимум в такой день — спасает', () => {
  start(D(2), 5); setDayOff(D(2), 'sick'); commit(); at(D(3)); assert.equal(streakInfo().status, 'risk');
  start(D(2), 5); setDayOff(D(2), 'rest'); mark(); assert.equal(streak(), 6);
});
test('сняли отметку — день больше не засчитан; новая привязка к направлению засчитанный день не отнимает', () => {
  start(D(2), 5); mark(); mark(); assert.equal(streak(), 5); assert.equal(dayLog(D(2)).ok, undefined);
  const c = start(D(2), 5); c.dirs = []; mark('a'); mark('b'); assert.equal(streak(), 6); trackMoves(); c.dirs = [dir('d1')]; c.habits.push(hab('n', { dir: 'd1' })); delete c.habits[0].dir; commit(); assert.equal(streak(), 6);
});
test('задача, закрытая вчера заранее, сегодняшний день не засчитывает', () => {
  const c = start(D(2), 5); c.habits = []; const t = { id: 't1', title: 'Отчёт', cat: 'other', priority: 2, duration: 30, dir: 'd1', plan: { date: D(3), start: '' }, done: true, doneAt: Date.now(), sub: [] }; c.tasks.push(t); commit(); assert.equal(streak(), 6);
  at(D(3)); assert.equal(dayMet(D(3)), false);
});
test('«Нет настроения»: отметка засчитывается как минимум и как выполненный день', () => {
  const c = start(D(2), 5); setEasy(D(2), true); mark('a'); assert.equal(byMin(D(2), 'a'), true); assert.equal(streak(), 6); assert.equal(dayProgress(D(2)).done, 1);
  mark('b'); assert.equal(byMin(D(2), 'b'), false, 'без минимальной версии — обычная отметка'); mark('a'); assert.equal(byMin(D(2), 'a'), false);
  c.dirs = []; mark('b'); mark('a'); assert.equal(streak(), 6, 'без направлений минимума тоже хватает');
  const n = normalize(JSON.parse(JSON.stringify(c))); assert.equal(n.log[D(2)].low, 1); assert.equal(n.log[D(2)].m.a, 1); assert.equal(n.log[D(2)].ok, 1); assert.equal(n.habits[0].min, '10 минут');
});
test('обновление сохраняет накопленную серию, новые правила — с этого дня', () => {
  at(D(10)); const c = fresh(); c.hist.start = '2026-01-01'; c.habits = [hab('a')]; for (let i = 1; i <= 7; i++) dayLog(key(addDays(today(), -i)), true).h.a = 1;
  assert.equal(streak(), 7); assert.equal(keepRun(), true); assert.deepEqual(c.run, { from: D(10), n: 7 }); assert.equal(keepRun(), false); assert.equal(streak(), 7);
  mark(); assert.equal(streak(), 8); at(D(12)); assert.equal(streakInfo().status, 'risk'); assert.equal(streakInfo().n, 8);
  assert.equal(season().best >= 0, true); assert.deepEqual(normalize(JSON.parse(JSON.stringify(c))).run, { from: D(10), n: 7 });
  const old = emptyConfig(); delete old.run; delete old.dirs; const n = normalize(old); assert.equal(n.run, null); assert.deepEqual(n.dirs, []);
});

test('уведомления приложения: одно в день, в день «под угрозой» — предупреждение о серии', () => {
  const c = start(D(2), 5), n = c.settings.notify; n.morning = '08:00'; n.evening = '21:30'; n.rescue = '21:00'; mark(); c.review = { day: 4, time: '19:00', last: '' };
  const own = d => remindersBetween(+startAt(d, '00:00'), +startAt(d, '23:59')).filter(r => ['morning', 'evening', 'rescue', 'review', 'risk'].includes(r.kind)).map(r => r.kind);
  assert.deepEqual(own(D(3)), ['evening']); assert.deepEqual(own(D(4)), ['risk'], 'если завтра пропустить, послезавтра придёт предупреждение — даже без открытия приложения');
  assert.deepEqual(own(D(5)), ['review'], 'в день обзора — только обзор');
  n.daily = 'morning'; assert.deepEqual(own(D(3)), ['morning']);
  at(D(4), '07:00'); assert.deepEqual(own(D(4)), ['risk']); mark(); assert.deepEqual(own(D(4)), ['morning']); assert.deepEqual(own(D(5)), ['review']); assert.deepEqual(own(D(6)), ['risk']);
  n.daily = ''; assert.deepEqual(own(D(6)), [], 'выключено — ничего не приходит');
});
