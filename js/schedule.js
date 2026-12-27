// Расписание: что стоит на конкретный день, занятые и свободные промежутки, нагрузка,
// и планировщик задач, который не ставит ничего поверх занятого времени и не забивает весь свободный день.
import { S, dayLog } from './store.js';
import { key, parseKey, addDays, today, mins, hhmm } from './util.js';
import { isOn } from './features.js';

/* ---------- история: прошлые дни не меняются задним числом ----------
   Прошедший день считается по тем регулярным делам и привычкам, которые стояли в нём тогда.
   Когда день проходит, его состав записывается в log[k].f (снимок), и дальше прогресс, серия и статистика
   этого дня берутся из снимка. Новая, изменённая или удалённая привычка или регулярное дело
   меняют только сегодняшний и будущие дни. Разовые дела и задачи привязаны к дате сами и снимков не требуют.
   Старые данные без снимков: при первом запуске после обновления прошлые дни фиксируются такими,
   какими приложение показывает их сейчас, — проценты и серии после обновления не прыгают. */
const EMPTY = { s: [], h: [] };
function liveSched(k) {
  const w = parseKey(k).getDay();
  // skip — дни, когда регулярное дело не стоит (например, день заменили шаблоном).
  return S.cfg.schedule.filter(x => x.days.includes(w) && !(x.from && k < x.from) && !(x.until && k > x.until) && !(x.skip && x.skip.includes(k)));
}
const liveHabits = k => { const w = parseKey(k).getDay(); return S.cfg.habits.filter(h => h.days.includes(w)); };
// Снимок дня k по текущим определениям; null — если в дне нет ни регулярных дел, ни привычек.
export function snapshotDay(k) {
  const s = liveSched(k).map(x => [x.id, x.title, x.cat, x.type, x.start, x.end]), h = liveHabits(k).map(x => [x.id, x.title, x.cat]);
  return s.length || h.length ? { s, h } : null;
}
// День до начала пользования (hist.start): данных нет — регулярных дел и привычек в нём нет,
// в процентах, сериях, статистике, обзоре и сезоне он не участвует.
export const beforeStart = k => { const s = S.cfg && S.cfg.hist && S.cfg.hist.start; return !!s && k < s; };
// Снимок прошлого дня или null, если день считается по текущим данным (сегодня, будущее, очень старые дни).
export function frozen(k) {
  const h = S.cfg && S.cfg.hist;
  if (!h || !h.to || k > h.to || (h.from && k < h.from)) return null;
  const d = S.cfg.log[k]; return (d && d.f) || EMPTY;
}
// Зафиксировать все прошедшие дни, которые ещё не зафиксированы. Возвращает true, если что-то записано.
export function freezePast(now = today()) {
  const c = S.cfg; if (!c) return false;
  const h = c.hist || (c.hist = { from: '', to: '' }), y = key(addDays(now, -1));
  if (h.to && h.to >= y) return false;
  let start;
  if (h.to) start = key(addDays(parseKey(h.to), 1));
  else {
    // С первого дня пользования; дни раньше него не фиксируются — в них «нет данных».
    const first = h.start || [Object.keys(c.log).sort()[0], c.settings.season.start].filter(Boolean).sort()[0] || y;
    const lim = key(addDays(now, -730));
    start = first < lim ? lim : first > y ? y : first;
    h.from = start;
  }
  for (let d = parseKey(start); key(d) <= y; d = addDays(d, 1)) {
    const k = key(d), f = snapshotDay(k);
    if (f) dayLog(k, true).f = f;
  }
  h.to = y;
  return true;
}

// Все пункты дня: регулярные + разовые + задачи, запланированные на этот день.
// Убранные функции («Расписание», «Задачи») в день не попадают. Прошлые дни — по снимку.
export function dayItems(k) {
  const c = S.cfg, L = [], fz = frozen(k);
  if (isOn('schedule')) {
    if (beforeStart(k)) { /* до начала пользования регулярных дел нет */ }
    // Прошедший день: состав, время и тип — из снимка (проценты не меняются задним числом), а название
    // и категория — текущие: переименованное дело называется одинаково во всех днях (как привычки).
    else if (fz) fz.s.forEach(([id, title, ct, type, start, end]) => { const x = c.schedule.find(y => y.id === id); L.push({ kind: 'sched', id, ref: x || { id, title }, title: x ? x.title : title, cat: x ? x.cat : ct, type, start, end, past: true }); });
    else liveSched(k).forEach(x => L.push({ kind: 'sched', id: x.id, ref: x, title: x.title, cat: x.cat, type: x.type, start: x.start, end: x.end }));
    c.events.forEach(x => { if (x.date === k) L.push({ kind: 'event', id: x.id, ref: x, title: x.title, cat: x.cat, type: x.type, start: x.start, end: x.end }); });
  }
  if (isOn('tasks')) c.tasks.forEach(t => { if (t.plan && t.plan.date === k) L.push({ kind: 'task', id: t.id, ref: t, title: t.title, cat: t.cat, type: 'activity', start: t.plan.start, end: t.plan.start ? hhmm((mins(t.plan.start) + t.duration) % 1440) : '' }); });
  return L.sort((a, b) => (mins(a.start) - mins(b.start)) || a.title.localeCompare(b.title));
}
// Привычки дня: прошлые дни — по снимку (удалённая привычка остаётся в своих днях), остальные — по текущим.
export function dayHabits(k) {
  if (!isOn('habits') || beforeStart(k)) return [];
  const fz = frozen(k);
  if (!fz) return liveHabits(k);
  return fz.h.map(([id, title, ct]) => S.cfg.habits.find(x => x.id === id) || { id, title, cat: ct, days: [], remindAt: '', past: true });
}
// Стояла ли привычка в этот день.
// День отдыха или болезни: 'rest' | 'sick' | ''.
export const dayOff = k => { const o = (S.cfg.log[k] && S.cfg.log[k].off) || ''; return o === 'none' ? '' : o; };
// Есть ли в дне хоть одна запись: отметка, заметка, дневник, трекер, фокус, выполненная задача, отдых или болезнь.
export const doneDays = () => new Set(S.cfg.tasks.filter(t => t.done && +t.doneAt > 0).map(t => key(new Date(+t.doneAt))));
export function hasMark(k, done = null) {
  const d = S.cfg.log[k];
  if (d && (Object.keys(d.s || {}).length || Object.keys(d.h || {}).length || d.note || d.j || d.t || d.fz || dayOff(k))) return true;
  return (done || doneDays()).has(k);
}
// «Не вёл записи» (off: 'none'): день без данных — не входит в проценты, серию прерывает. Любая отметка в этом дне
// (хоть с другого устройства) возвращает его в расчёт.
export const noData = k => !!(S.cfg.log[k] && S.cfg.log[k].off === 'none') && !hasMark(k);
export function setDayOff(k, v) { if (v === 'rest' || v === 'sick' || v === 'none') dayLog(k, true).off = v; else if (S.cfg.log[k]) delete S.cfg.log[k].off; }
export const habitDue = (hb, k) => { if (beforeStart(k) || dayOff(k) || noData(k)) return false; const fz = frozen(k); return fz ? fz.h.some(a => a[0] === hb.id) : hb.days.includes(parseKey(k).getDay()); };

/* ---------- перенос не поднимает процент дня ----------
   Если невыполненную задачу или разовое дело убрали с сегодняшнего или прошлого дня (перенос на завтра,
   «в свободные окна», «Снять с плана», смена даты в форме), оно остаётся в итоге того дня как перенесённое
   и невыполненное: log[день].mv[id]. Если дело вернули на тот же день (в том числе «Отменить»), запись
   убирается, и оно снова считается один раз как обычное. Перенос между будущими днями ничего не записывает. */
let prevMoves = null, prevCfg = null;
const moveState = c => {
  const m = new Map();
  c.tasks.forEach(t => { if (!t.done) m.set(t.id, { d: t.plan ? t.plan.date : '', k: 'task', t: t.title, c: t.cat, a: true }); });
  c.events.forEach(e => m.set(e.id, { d: e.date, k: 'event', t: e.title, c: e.cat, a: e.type === 'activity' }));
  return m;
};
export function trackMoves(now = today()) {
  const c = S.cfg; if (!c) return;
  const cur = moveState(c), T = key(now);
  if (prevMoves && prevCfg === c) cur.forEach((x, id) => {
    const p = prevMoves.get(id); if (!p || p.d === x.d) return;
    if (p.d && p.d <= T && p.a && !beforeStart(p.d)) { const lg = dayLog(p.d, true); (lg.mv = lg.mv || {})[id] = { k: x.k, t: String(x.t).slice(0, 160), c: x.c }; }
    const back = x.d && c.log[x.d] && c.log[x.d].mv;
    if (back && back[id]) { delete back[id]; if (!Object.keys(back).length) delete c.log[x.d].mv; }
  });
  prevMoves = cur; prevCfg = c;
}
S.beforeSave = () => trackMoves();
// Перенесённые с дня k дела (их нет в плане дня, но они входят в его итог невыполненными).
export function movedFrom(k) {
  const mv = (S.cfg.log[k] || {}).mv; if (!mv) return [];
  const here = new Set(dayItems(k).map(it => it.id));
  return Object.keys(mv).filter(id => !here.has(id) && (mv[id].k === 'task' ? isOn('tasks') : isOn('schedule'))).map(id => ({ id, ...mv[id] }));
}

// Статус пункта: 1 — выполнено, 2 — пропущено, 0 — в плане.
export function itemState(k, it) {
  if (it.kind === 'task') return it.ref.done ? 1 : 0;
  return dayLog(k).s[it.id] || 0;
}
// Считаются в прогрессе только занятия (занятость и отдых — нет).
export const counts = it => it.type === 'activity';

export function dayProgress(k) {
  if (beforeStart(k)) return { done: 0, total: 0, p: 0, hasMarks: false, nodata: true };
  if (noData(k)) return { done: 0, total: 0, p: 0, hasMarks: false, nodata: true };
  const off = dayOff(k); if (off) return { done: 0, total: 0, p: 0, hasMarks: false, off };
  const L = dayItems(k).filter(counts), c = S.cfg;
  const H = dayHabits(k), lg = dayLog(k);
  // Задача без даты считается в дне, когда её выполнили, — один раз; невыполненные без даты процент не снижают.
  const U = isOn('tasks') ? c.tasks.filter(t => !t.plan && t.done && +t.doneAt > 0 && key(new Date(+t.doneAt)) === k).length : 0;
  const done = L.filter(it => itemState(k, it) === 1).length + H.filter(h => lg.h[h.id]).length + U;
  const total = L.length + H.length + movedFrom(k).length + U;
  return { done, total, p: total ? done / total : 0, hasMarks: !!(c.log[k] && (Object.keys(c.log[k].s).length || Object.keys(c.log[k].h).length)) };
}

// Отрезок пункта в минутах от начала его дня. Если конец раньше начала (сон 23:00–07:00),
// дело идёт через полночь: конец переносится на следующие сутки (> 1440).
export function itemRange(it) {
  const s = mins(it.start), e0 = it.end ? mins(it.end) : s + 30;
  return [s, e0 < s ? e0 + 1440 : e0];
}
// Все отрезки, занимающие день k: пункты самого дня (обрезанные полуночью)
// и «хвосты» дел предыдущего дня, которые перешли через полночь.
export function timedSpans(k, ignoreId = '') {
  const out = [];
  dayItems(k).forEach(it => { if (!it.start || it.id === ignoreId) return; const [s, e] = itemRange(it); out.push({ it, s, e: Math.min(e, 1440) }); });
  const pk = key(addDays(parseKey(k), -1)), prev = dayItems(pk);
  // Вчера — до начала пользования: в статистике регулярных дел нет, но ночной сон, начавшийся вчера, время после полуночи занимает.
  if (beforeStart(pk) && isOn('schedule')) liveSched(pk).forEach(x => prev.push({ kind: 'sched', id: x.id, ref: x, title: x.title, cat: x.cat, type: x.type, start: x.start, end: x.end }));
  prev.forEach(it => { if (!it.start || it.id === ignoreId) return; const [s, e] = itemRange(it); if (e > 1440) out.push({ it, s: 0, e: e - 1440 }); });
  return out.sort((a, b) => a.s - b.s);
}

// Занятые промежутки в минутах (с запасом между делами).
export function busyRanges(k, ignoreTaskId = '') {
  const buf = S.cfg.settings.bufferMin;
  return timedSpans(k, ignoreTaskId).map(({ s, e }) => [s - buf, Math.max(e, s + 15) + buf]).sort((a, b) => a[0] - b[0]);
}
// Свободные окна внутри рабочего дня пользователя.
export function freeSlots(k, ignoreTaskId = '') {
  const st = S.cfg.settings, a = mins(st.dayStart), b = mins(st.dayEnd), out = [];
  let cur = a;
  busyRanges(k, ignoreTaskId).forEach(([s, e]) => { if (s > cur) out.push([cur, Math.min(s, b)]); cur = Math.max(cur, e); });
  if (cur < b) out.push([cur, b]);
  return out.filter(([s, e]) => e - s >= 15);
}
// Нагрузка дня: часы, занятые расписанием и задачами (включая ночные дела, перешедшие с прошлого дня).
export function dayLoad(k) {
  let m = 0; timedSpans(k).forEach(({ it, s, e }) => { if (it.end && it.type !== 'rest') m += Math.max(0, e - s); });
  const hours = m / 60, free = freeSlots(k).reduce((s, [a, b]) => s + (b - a), 0) / 60;
  return { hours, free, over: hours >= S.cfg.settings.overloadHours || free < 1 };
}
export const taskHours = k => S.cfg.tasks.filter(t => t.plan && t.plan.date === k).reduce((s, t) => s + t.duration, 0) / 60;

// Проверка ручного назначения задачи: не пересекается ли с занятым временем с учётом запаса между делами —
// по тем же правилам, что и автопланировщик.
export function conflict(k, start, duration, taskId) {
  const buf = S.cfg.settings.bufferMin, s = mins(start), e = s + duration;
  const hit = timedSpans(k, taskId).find(x => s < Math.max(x.e, x.s + 15) + buf && e > x.s - buf);
  return hit ? hit.it : null;
}

// Планировщик: раскладывает незапланированные задачи по свободным окнам.
// Правила: не трогает занятое время, пропускает перегруженные дни, держит запас между делами,
// не ставит больше заданного лимита часов задач в день, не планирует после срока. Срок уже прошёл — ставит в ближайшее окно (late), а не молчит.
// opts.only — разложить только эти задачи (их текущий план не учитывается), opts.from — с какого дня (0 — сегодня).
export function autoPlan(horizon = 14, opts = {}) {
  const c = S.cfg, st = c.settings, t0 = addDays(today(), opts.from || 0), res = [], skipped = [];
  const only = opts.only ? new Set(opts.only) : null;
  const todo = c.tasks.filter(t => !t.done && (only ? only.has(t.id) : !t.plan)).sort((a, b) => (a.priority - b.priority) || ((a.due || '9999') < (b.due || '9999') ? -1 : 1));
  const extra = {}; // уже распределённые в этом прогоне
  const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
  todo.forEach(t => {
    let placed = null, why = 'нет свободного окна нужной длины'; const late = !!t.due && t.due < key(t0);
    for (let i = 0; i < horizon && !placed; i++) {
      const k = key(addDays(t0, i));
      if (t.due && k > t.due && !late) { why = 'не помещается до срока'; break; }
      if (dayLoad(k).over) { why = 'дни до срока перегружены'; continue; }
      const used = taskHours(k) + (extra[k] || []).reduce((s, x) => s + x.duration, 0) / 60;
      if (used + t.duration / 60 > st.maxTaskHours) { why = 'достигнут дневной лимит задач'; continue; }
      let slots = freeSlots(k);
      (extra[k] || []).forEach(x => { const a = mins(x.start) - st.bufferMin, b = mins(x.start) + x.duration + st.bufferMin; slots = slots.flatMap(([s, e]) => (b <= s || a >= e) ? [[s, e]] : [[s, a], [b, e]]).filter(([s, e]) => e - s >= 15); });
      for (const [s0, e] of slots) {
        const s = i === 0 && !opts.from ? Math.max(s0, Math.ceil((nowM + 15) / 15) * 15) : Math.ceil(s0 / 5) * 5;
        if (e - s >= t.duration) { placed = { date: k, start: hhmm(s) }; break; }
      }
      if (placed) (extra[k] = extra[k] || []).push({ start: placed.start, duration: t.duration });
    }
    if (placed) res.push({ task: t, plan: placed, late }); else skipped.push({ task: t, why });
  });
  return { res, skipped };
}

// Процент за период — один расчёт для «Статистики», «Сезона», этапов и обзора недели: среднее по дням.
// Дни отдыха и болезни, дни без данных и дни, где нечего отмечать, в среднее не входят. p — null, если таких дней нет.
export const AVG_NAME = 'Среднее по дням';
export const AVG_NOTE = 'Среднее по дням: у каждого дня свой процент, складываем их и делим на число дней. Дни отдыха, болезни и дни без данных не входят.';
export function avgOf(list) {
  const L = list.filter(q => q && q.total);
  return { p: L.length ? Math.round(L.reduce((s, q) => s + q.p, 0) / L.length * 100) : null, days: L.length };
}

export function seasonInfo() {
  const s = S.cfg.settings.season, a = parseKey(s.start), b = parseKey(s.end), t = today();
  const total = Math.round((b - a) / 864e5) + 1, pass = Math.max(0, Math.min(total, Math.round((t - a) / 864e5) + 1));
  return { a, b, total, pass, left: Math.max(0, total - pass), p: total > 0 ? pass / total : 0 };
}

// Хороший день — выполнено от 60% того, что было отмечать. Один расчёт для главной, «Статистики» и «Сезона».
export const goodDay = k => { const q = dayProgress(k); return q.total > 0 && q.p >= .6; };
// Заморозки: два слабых дня в календарном месяце серию не обрывают (и не прибавляют). Ставятся сами, по порядку дней.
// Обрывает серию третий слабый день месяца, третий подряд и «не вёл записи». Отдых и болезнь заморозок не тратят.
export const ICE = 2;
// Пройти дни по порядку: n — серия к концу, best — лучшая, ice — замороженные дни текущей серии, used — потрачено по месяцам.
// Последний день t ещё идёт: если он пока слабый, это не пропуск.
export function runOf(from, to, t = key(today())) {
  const r = { n: 0, best: 0, ice: [], used: {} }; let row = 0;
  for (let d = parseKey(from), k = key(d); k <= to; d = addDays(d, 1), k = key(d)) {
    if (dayOff(k)) continue;
    if (goodDay(k)) { r.n++; row = 0; r.best = Math.max(r.best, r.n); continue; }
    if (k >= t || !r.n) continue;
    const m = k.slice(0, 7);
    if (!noData(k) && !beforeStart(k) && row < ICE && (r.used[m] || 0) < ICE) { r.used[m] = (r.used[m] || 0) + 1; row++; r.ice.push(k); } else { r.n = 0; row = 0; r.ice = []; }
  }
  return r;
}
// Серия хороших дней до сегодня. Сегодня входит в серию, если уже хороший; если ещё нет — серия не обрывается.
export function streakInfo(end = today()) {
  const h = S.cfg.hist && S.cfg.hist.start, far = key(addDays(end, -400)), T = key(end), r = runOf(h && h > far ? h : far, T, T);
  return { n: r.n, ice: r.ice, left: Math.max(0, ICE - (r.used[T.slice(0, 7)] || 0)) };
}
export const streak = (end = today()) => streakInfo(end).n;
// Ближайшее дело дня после nowMin, которое ещё не выполнено и не отмечено «пропущено».
export function nextItem(k, nowMin) {
  return dayItems(k).find(it => it.start && mins(it.start) > nowMin && itemState(k, it) === 0) || null;
}
