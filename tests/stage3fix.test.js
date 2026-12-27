// Этап 3: короткий старт, форма задачи, «Убрать» только в настройках, три состояния отметки, день отдыха.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { MODAL } = await import('./dom.js');
const { fresh, dayKey, since, sched } = await import('./helpers.js');
const { S, dayLog, normalize, hasPersonalData } = await import('../js/store.js');
const S_ = await import('../js/schedule.js');
const P = await import('../js/progress.js');
const V = await import('../js/views.js');
const SEC = await import('../js/sections.js');
const F = await import('../js/features.js');
const { taskForm } = await import('../js/forms.js');
const { remindersBetween } = await import('../js/remind.js');
const ST = await import('../js/start.js');
const { ACTIONS } = await import('../js/ui.js');
const { parseKey } = await import('../js/util.js');

const T = dayKey(0);

/* ---------- 9. Короткий старт ---------- */
const UIM = await import('../js/ui.js'); UIM.UI.render = () => {};
test('9. старт: только для пустого приложения; 4 шага и выбор режима; любой шаг и весь старт можно пропустить', () => {
  fresh();
  assert.equal(ST.needsStart(), true, 'пустое приложение — старт показывается');
  assert.ok(ST.STEPS.length <= 5, '4 шага и выбор режима');
  assert.deepEqual(ST.STEPS.map(s => s.id), ['name', 'season', 'habits', 'first', 'mode']);
  assert.match(V.viewHome(), /id="intro"[\s\S]*data-a="start-skip-all"/, 'и со вступления можно пропустить всё');
  UIM.ACTIONS['start-go'](); const h = V.viewHome();
  assert.match(h, /data-a="start-skip-all"/, 'весь старт можно пропустить');
  assert.match(h, /data-a="start-skip"/, 'шаг можно пропустить');
  assert.match(h, /data-a="restore"/, 'восстановление из копии остаётся доступно');
  assert.match(h, /data-a="go" data-v="data"/, 'импорт остаётся доступен');
  ST.skipAll();
  assert.equal(ST.needsStart(), false, 'после «Пропустить всё» не показывается');
  assert.doesNotMatch(V.viewHome(), /start-skip-all/);
});
test('9. старт: шаги сохраняют имя, даты сезона, 2–3 привычки и первое дело', () => {
  const c = fresh();
  ST.applyStep('name', { name: '  Сергей ' }); assert.equal(c.profile.name, 'Сергей');
  ST.applyStep('season', { start: dayKey(0), end: dayKey(89) }); assert.deepEqual(c.settings.season, { start: dayKey(0), end: dayKey(89) });
  ST.applyStep('season', { start: dayKey(10), end: dayKey(0) }); assert.deepEqual(c.settings.season, { start: dayKey(0), end: dayKey(89) }, 'неверные даты не сохраняются');
  ST.applyStep('habits', { titles: ['Зарядка', 'Чтение', 'Вода', 'Сон'] });
  assert.deepEqual(c.habits.map(h => h.title), ['Зарядка', 'Чтение', 'Вода'], 'не больше трёх привычек');
  ST.applyStep('first', { title: 'Позвонить маме', date: T, start: '19:00' });
  assert.equal(c.tasks.length, 1); assert.deepEqual(c.tasks[0].plan, { date: T, start: '19:00' });
  ST.finish();
  assert.equal(ST.needsStart(), false);
  const n = normalize(JSON.parse(JSON.stringify(c)));
  assert.ok(n.profile.tips.includes('start'), 'отметка о пройденном старте переживает перезагрузку и копию');
});
test('9. старт не показывается тем, у кого уже есть данные (в том числе старой копии без новых полей)', () => {
  const c = fresh(); c.habits.push({ id: 'h1', title: 'Зарядка', days: [0, 1, 2, 3, 4, 5, 6], cat: 'other' });
  assert.equal(ST.needsStart(), false);
  const old = JSON.parse(JSON.stringify(c)); delete old.profile.tips; delete old.hist;
  S.cfg = normalize(old); assert.equal(hasPersonalData(), true); assert.equal(ST.needsStart(), false);
});

/* ---------- 10. Форма задачи ---------- */
test('10. форма задачи: сразу видны название, день, время, срок и напоминание; остальное под «Ещё»', () => {
  fresh(); taskForm({});
  const h = MODAL.innerHTML, more = h.indexOf('id="m-more"');
  assert.ok(more > 0, 'есть раздел «Ещё»');
  for (const id of ['m-title', 'm-pd', 'm-ps', 'm-due', 'm-rems']) assert.ok(h.indexOf(`id="${id}"`) > 0 && h.indexOf(`id="${id}"`) < more, id + ' виден сразу');
  for (const id of ['m-pr', 'm-dur', 'm-cat']) assert.ok(h.indexOf(`id="${id}"`) > more, id + ' под «Ещё»');
  assert.doesNotMatch(h, /<details[^>]*id="m-more"[^>]*open/, 'пустой раздел свёрнут');
});
test('10. если в «Ещё» что-то заполнено, раздел открыт', () => {
  fresh();
  for (const t of [{ id: 'a', title: 'x', priority: 1 }, { id: 'b', title: 'x', duration: 90 }, { id: 'c', title: 'x', cat: 'sport' }, { id: 'd', title: 'x', sub: [{ id: 's', t: 'шаг', d: false }] }, { id: 'e', title: 'x', repeat: { every: 1, unit: 'day' } }]) {
    taskForm(t); assert.match(MODAL.innerHTML, /<details[^>]*id="m-more"[^>]*open/, JSON.stringify(t));
  }
  taskForm({ id: 'z', title: 'x', priority: 2, duration: 30, cat: 'other', sub: [] });
  assert.doesNotMatch(MODAL.innerHTML, /<details[^>]*id="m-more"[^>]*open/);
});

/* ---------- 11. «Убрать» только в «Настройках» ---------- */
test('11. на рабочих экранах нет «Убрать» и крестиков; в «Настройках» функции — сворачиваемые группы', () => {
  const c = since(fresh(), -3);
  c.schedule.push(sched('Дело', '09:00', '10:00')); c.priorities.push('Главное'); c.rules.push('Правило');
  c.goals.push({ id: 'g', title: 'Цель', horizon: 'month', priority: 2, due: '', cat: 'other', steps: [] });
  for (const [name, view] of Object.entries({ home: V.viewHome, schedule: V.viewSchedule, tasks: V.viewTasks, habits: V.viewHabits, goals: V.viewGoals, calendar: V.viewCalendar, stats: V.viewStats })) {
    assert.doesNotMatch(view(), /data-a="feat-off"/, name + ': нет «Убрать»');
  }
  const s = SEC.viewSettings();
  assert.match(s, /data-c="feat-sw"/, 'отключение функций осталось в «Настройках»');
  const groups = (s.match(/<details class="feat-g/g) || []).length;
  assert.ok(groups >= 3, 'группы функций сворачиваются: ' + groups);
});

/* ---------- 12. Три состояния отметки ---------- */
test('12. у пропущенного дела подпись «пропущено»; у отметки понятная подпись состояния', () => {
  const c = fresh(); c.schedule.push(sched('Бег', '09:00', '10:00'));
  const it = S_.dayItems(T)[0];
  assert.match(V.itemRow(T, it), /aria-label="Не отмечено/);
  dayLog(T, true).s[it.id] = 1; assert.match(V.itemRow(T, it), /aria-label="Сделано/);
  dayLog(T, true).s[it.id] = 2;
  const h = V.itemRow(T, it);
  assert.match(h, /<span class="tag skip">пропущено<\/span>/);
  assert.match(h, /aria-label="Пропущено/);
});
test('12. подсказка о трёх состояниях — при первом использовании, один раз', () => {
  const c = fresh(); c.schedule.push(sched('Бег', '09:00', '10:00'));
  const el = { dataset: { d: T, v: 's_Бег', k: 'sched' } };
  assert.equal(c.profile.tips.includes('marks'), false);
  ACTIONS['tog-item'](el);
  assert.equal(ST.lastTip, ST.MARKS_TIP, 'показана подсказка');
  assert.ok(c.profile.tips.includes('marks'));
  ST.clearLastTip(); ACTIONS['tog-item'](el);
  assert.equal(ST.lastTip, '', 'второй раз не показывается');
});

/* ---------- 13. День отдыха или болезни ---------- */
test('13. день отдыха: не входит в проценты, не обрывает и не увеличивает серию', () => {
  const c = since(fresh(), -5); c.settings.season = { start: dayKey(-5), end: dayKey(30) };
  c.schedule.push(sched('Бег', '00:00', '00:01'));
  for (const n of [-3, -2, 0]) dayLog(dayKey(n), true).s['s_Бег'] = 1;
  S_.setDayOff(dayKey(-1), 'rest');
  const q = S_.dayProgress(dayKey(-1));
  assert.equal(q.total, 0); assert.equal(q.off, 'rest');
  assert.equal(S_.streak(), 3, 'серия 3: день отдыха не оборвал её и не добавил');
  assert.equal(P.season().best, 3);
  S_.setDayOff(dayKey(-1), '');
  assert.deepEqual([S_.streak(), S_.streakInfo().ice.length], [3, 1], 'без дня отдыха серию держит заморозка');
  S_.setDayOff(dayKey(-1), 'rest'); assert.equal(S_.streakInfo().ice.length, 0, 'день отдыха заморозку не тратит');
});
test('13. день болезни: привычки не обязательны, напоминания молчат, кроме «Важное»', () => {
  const c = since(fresh(), -1);
  c.habits.push({ id: 'h1', title: 'Зарядка', days: [0, 1, 2, 3, 4, 5, 6], cat: 'other', remindAt: '08:00' });
  c.events.push({ id: 'e1', title: 'Обычное', cat: 'other', type: 'activity', date: dayKey(1), start: '10:00', end: '', note: '', remind: [0], important: false });
  c.events.push({ id: 'e2', title: 'Срочное', cat: 'other', type: 'activity', date: dayKey(1), start: '11:00', end: '', note: '', remind: [0], important: true });
  const from = +parseKey(dayKey(1)), to = from + 864e5 - 1;
  assert.ok(remindersBetween(from, to).some(r => r.itemId === 'e1'));
  S_.setDayOff(dayKey(1), 'sick');
  assert.equal(S_.habitDue(c.habits[0], dayKey(1)), false);
  const R = remindersBetween(from, to).map(r => r.itemId);
  assert.deepEqual(R, ['e2'], 'остаётся только важное: ' + R.join(','));
});
test('13. день отдыха ставится с главной и из календаря и виден в календаре; сохраняется в копии', () => {
  const c = since(fresh(), -3); c.profile.tips = ['start']; // во время старта план дня не показывается
  assert.match(V.viewHome(), /data-a="day-off"/);
  assert.match(V.dayModal(T), /data-a="day-off"/);
  ACTIONS['day-off']({ dataset: { d: T, v: 'sick' } });
  assert.equal(S_.dayOff(T), 'sick');
  assert.match(V.viewCalendar(), new RegExp(`class="md[^"]*\\boff\\b[^"]*"[^>]*data-d="${T}"`));
  assert.match(V.viewHome(), /болезни/);
  const n = normalize(JSON.parse(JSON.stringify(c))); assert.equal(n.log[T].off, 'sick');
  ACTIONS['day-off']({ dataset: { d: T, v: '' } }); assert.equal(S_.dayOff(T), '');
});
test('13. в день отдыха push-сервер тоже не получает обычные напоминания, только «Важное»', async () => {
  const { pushPayload } = await import('../js/push.js');
  const c = since(fresh(), -1);
  c.events.push({ id: 'e1', title: 'Обычное', cat: 'other', type: 'activity', date: dayKey(1), start: '10:00', end: '', note: '', remind: [0], important: false });
  c.events.push({ id: 'e2', title: 'Срочное', cat: 'other', type: 'activity', date: dayKey(1), start: '11:00', end: '', note: '', remind: [0], important: true });
  const now = +parseKey(dayKey(0)) + 12 * 36e5, ids = () => JSON.stringify(pushPayload(now));
  assert.match(ids(), /e1/);
  S_.setDayOff(dayKey(1), 'rest');
  assert.doesNotMatch(ids(), /e1/); assert.match(ids(), /e2/);
});
