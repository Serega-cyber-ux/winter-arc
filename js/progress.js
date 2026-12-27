// Фокус и прогресс — только расчёты, без интерфейса: прогресс целей, время фокуса, дневник и связи,
// трекеры, еженедельный обзор, сезон «Winter Arc» и значки. Интерфейс — в progressui.js.
import { S, dayLog, DEFAULT_TRACKERS } from './store.js';
import { key, parseKey, addDays, today, pct, isKey } from './util.js';
import { dayProgress, dayHabits, habitDue, goodDay, seasonInfo, dayOff, avgOf } from './schedule.js';
import { isOn } from './features.js';

const T = () => key(today());
const range = (from, to) => { const out = []; for (let d = parseKey(from); key(d) <= to; d = addDays(d, 1)) out.push(key(d)); return out; };

/* ---------- прогресс цели ----------
   Единицы прогресса — шаги цели и привязанные к ней задачи (если включена «Прогресс целей из задач»).
   Задача с тем же названием, что и шаг, — это одна единица (выполнена, если отмечено хоть одно), поэтому
   ничего не считается дважды. Повторяющиеся задачи не считаются: у них нет конца.
   Ручной процент используется, только когда единиц нет; если единицы есть, ползунок не показывается. */
const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\d]+/gu, ' ').trim();
export function goalUnits(g) {
  const units = (g.steps || []).map(s => ({ title: s.t, done: !!s.d, kind: 'step' }));
  if (isOn('goalauto') && isOn('tasks')) S.cfg.tasks.filter(t => t.goalId === g.id && !t.repeat).forEach(t => {
    const same = units.find(u => u.kind === 'step' && norm(u.title) === norm(t.title));
    if (same) { same.done = same.done || t.done; same.kind = 'both'; } else units.push({ title: t.title, done: t.done, kind: 'task' });
  });
  return units;
}
export function goalProgress(g) {
  const u = goalUnits(g);
  return u.length ? pct(u.filter(x => x.done).length, u.length) : g.progress;
}
// Когда по цели что-то происходило в последний раз (шаг, ползунок, привязанная задача).
export function goalTouched(g) {
  const t = S.cfg.tasks.filter(x => x.goalId === g.id && x.doneAt).map(x => x.doneAt);
  return Math.max(g.touched || 0, ...t, 0);
}

/* ---------- фокус ---------- */
// Секунды фокуса по дням: log[k].fz = { id задачи: секунды }.
export function focusSeconds(from, to, taskId = '') {
  let s = 0; range(from, to).forEach(k => { const f = (S.cfg.log[k] || {}).fz; if (f) Object.keys(f).forEach(id => { if (!taskId || id === taskId) s += f[id]; }); });
  return s;
}
// Раскладывает отрезок [a, b] (мс) по дням и записывает в log и в задачу.
export function addFocus(taskId, a, b) {
  const t = S.cfg.tasks.find(x => x.id === taskId);
  let cur = a, total = 0;
  while (cur < b) {
    const d = new Date(cur), next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), end = Math.min(b, next);
    const sec = Math.round((end - cur) / 1000);
    if (sec > 0) { const lg = dayLog(key(d), true); lg.fz = lg.fz || {}; lg.fz[taskId] = (lg.fz[taskId] || 0) + sec; total += sec; }
    cur = end;
  }
  if (t) t.spent = (t.spent || 0) + total;
  return total;
}
// Задачи с фокусом за период: «планировал 30 мин, ушло 50».
export function focusByTask(from, to) {
  const m = {};
  range(from, to).forEach(k => { const f = (S.cfg.log[k] || {}).fz; if (f) Object.keys(f).forEach(id => { m[id] = (m[id] || 0) + f[id]; }); });
  return Object.keys(m).map(id => { const t = S.cfg.tasks.find(x => x.id === id); return { id, title: t ? t.title : 'Удалённая задача', plan: t ? t.duration : 0, spent: m[id], total: t ? t.spent || 0 : m[id], done: t ? t.done : false }; }).sort((a, b) => b.spent - a.spent);
}

/* ---------- дневник и связи ---------- */
export const JOURNAL = [['mood', 'Настроение'], ['energy', 'Энергия'], ['sleepQ', 'Качество сна']];
export const journal = k => (S.cfg.log[k] || {}).j || null;
const MIN_DAYS = 14, MIN_GROUP = 5;
// Связи между дневником и выполнением. Только прошедшие дни, где было что отмечать.
// Показывается, когда данных достаточно: всего не меньше 14 дней и в каждой группе не меньше 5.
export function correlations(n = 90) {
  const days = [];
  for (let i = 1; i <= n; i++) { const k = key(addDays(today(), -i)), j = journal(k), q = dayProgress(k); if (j && q.total) days.push({ k, j, p: q.p }); }
  const avg = L => L.reduce((s, x) => s + x.p, 0) / L.length;
  const tests = [
    { id: 'sleepH', a: 'со сном меньше 7 часов', b: 'со сном от 7 часов', lo: d => d.j.sleepH > 0 && d.j.sleepH < 7, hi: d => d.j.sleepH >= 7 },
    { id: 'sleepQ', a: 'с плохим сном (1–2)', b: 'с хорошим сном (4–5)', lo: d => d.j.sleepQ && d.j.sleepQ <= 2, hi: d => d.j.sleepQ >= 4 },
    { id: 'energy', a: 'с низкой энергией (1–2)', b: 'с высокой энергией (4–5)', lo: d => d.j.energy && d.j.energy <= 2, hi: d => d.j.energy >= 4 },
    { id: 'mood', a: 'с плохим настроением (1–2)', b: 'с хорошим настроением (4–5)', lo: d => d.j.mood && d.j.mood <= 2, hi: d => d.j.mood >= 4 }
  ];
  const out = tests.map(t => {
    const lo = days.filter(t.lo), hi = days.filter(t.hi), used = lo.length + hi.length;
    if (used < MIN_DAYS || lo.length < MIN_GROUP || hi.length < MIN_GROUP) return { ...t, ok: false, used, lo: lo.length, hi: hi.length };
    const a = avg(lo), b = avg(hi), rel = b ? Math.round((1 - a / b) * 100) : 0;
    return { ...t, ok: true, used, lo: lo.length, hi: hi.length, pa: Math.round(a * 100), pb: Math.round(b * 100), rel };
  });
  return { days: days.length, list: out, need: MIN_DAYS };
}

/* ---------- трекеры ---------- */
export { DEFAULT_TRACKERS };
// Кнопки «+» под трекером: доли цели, округлённые до удобного числа. Не показываются для веса и роста
// (там записывают показание, а не прибавляют) и там, где лучше меньше.
export function trackerSteps(t) {
  if (t.body || t.dir !== 'up') return [];
  if (!t.goal || t.goal <= 0) return [10, 20];
  const nice = x => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 2.5, 5, 10].map(n => n * p).reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a); };
  const a = nice(t.goal / 8); return [a, a * 2].map(x => +x.toFixed(6));
}
export const tval = (k, id) => { const t = (S.cfg.log[k] || {}).t; return t && typeof t[id] === 'number' ? t[id] : null; };
// Значения трекера за n дней (null — не записано).
export function series(id, n = 30) { const out = []; for (let i = n - 1; i >= 0; i--) { const k = key(addDays(today(), -i)); out.push({ k, v: tval(k, id) }); } return out; }
export function lastValue(id) { for (let i = 0; i < 3650; i++) { const k = key(addDays(today(), -i)), v = tval(k, id); if (v !== null) return { k, v }; } return null; }

/* ---------- еженедельный обзор ---------- */
// Неделя обзора — 7 дней, заканчивая сегодняшним. Ключ недели — её первый день.
export const reviewWeek = (now = today()) => ({ from: key(addDays(now, -6)), to: key(now) });
export function reviewDue(now = new Date()) {
  const r = S.cfg.review || {}, t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (now.getDay() !== r.day) return false;
  const [h, m] = (r.time || '19:00').split(':').map(Number);
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m && r.last !== key(t0);
}
export function reviewData(now = today()) {
  const { from, to } = reviewWeek(now), c = S.cfg, D = range(from, to);
  const prev = range(key(addDays(parseKey(from), -7)), key(addDays(parseKey(from), -1)));
  const q = D.map(k => dayProgress(k)).filter(x => x.total), done = q.reduce((s, x) => s + x.done, 0), tot = q.reduce((s, x) => s + x.total, 0);
  const a = +parseKey(from), b = +addDays(parseKey(to), 1);
  const tasks = isOn('tasks') ? c.tasks.filter(t => t.done && t.doneAt >= a && t.doneAt < b) : [];
  const rate = (hb, L) => { const due = L.filter(k => habitDue(hb, k)); return due.length ? { r: pct(due.filter(k => dayLog(k).h[hb.id]).length, due.length), n: due.length } : null; };
  const habits = isOn('habits') ? c.habits.map(hb => ({ hb, now: rate(hb, D), was: rate(hb, prev) })).filter(x => x.now && x.now.n >= 3 && (x.now.r < 60 || (x.was && x.was.n >= 3 && x.was.r - x.now.r >= 20))) : []; // меньше 3 дней данных — рано делать выводы
  const stalled = isOn('goals') ? c.goals.filter(g => goalProgress(g) < 100 && Date.now() - goalTouched(g) > 7 * 864e5) : [];
  return { from, to, p: avgOf(q).p, done, tot, tasks, habits, stalled, focus: isOn('focus') ? focusSeconds(from, to) : 0 };
}

/* ---------- сезон «Winter Arc» ---------- */
export const STAGES = ['Основа', 'Разгон', 'Финиш'];
export function season() {
  const s = S.cfg.settings.season, days = range(s.start, s.end), t = T(), past = days.filter(k => k < t);
  const len = days.length, part = Math.ceil(len / 3);
  const q = {}; days.forEach(k => { if (k <= t) q[k] = dayProgress(k); });
  const avg = L => avgOf(L.map(k => q[k])).p;
  const stages = STAGES.map((name, i) => {
    const L = days.slice(i * part, (i + 1) * part);
    if (!L.length) return null;
    const st = L[L.length - 1] < t ? 'done' : L[0] <= t ? 'now' : 'next';
    return { name, from: L[0], to: L[L.length - 1], st, p: avg(L.filter(k => k <= t)), passed: st === 'done' && (avg(L) || 0) >= 60 };
  }).filter(Boolean);
  // Лучшая серия дней от 60% в сезоне и идеальные дни (100%).
  let run = 0, best = 0, perfect = 0;
  days.filter(k => k <= t).forEach(k => { const x = q[k]; if (dayOff(k)) return; if (goodDay(k)) { run++; best = Math.max(best, run); } else if (k < t) run = 0; if (x && x.total && x.p >= 1) perfect++; });
  const a = +parseKey(s.start), b = +addDays(parseKey(s.end), 1);
  const tasks = S.cfg.tasks.filter(x => x.done && x.doneAt >= a && x.doneAt < b).length;
  const focus = focusSeconds(s.start, s.end < t ? s.end : t);
  const jdays = days.filter(k => journal(k)).length;
  return { start: s.start, end: s.end, len, passed: past.length, left: seasonInfo().left /* как на главной */, over: s.end < t, p: avg(days.filter(k => k <= t)), stages, best, perfect, tasks, focus, jdays };
}
// Лучшая неделя сезона: семь дней подряд от его начала с самым высоким средним (не меньше трёх дней с делами).
export function bestWeek(si = season()) {
  const days = range(si.start, si.end); let best = null;
  for (let i = 0; i < days.length; i += 7) {
    const L = days.slice(i, i + 7), Q = L.map(k => dayProgress(k)); if (Q.filter(q => q.total).length < 3) continue;
    const p = avgOf(Q).p; if (p && (!best || p > best.p)) best = { from: L[0], to: L[L.length - 1], p };
  }
  return best;
}
// Значки: за серии, идеальные дни, выполненные задачи, часы фокуса, записи дневника.
export function badges(si = season()) {
  const L = [], kept = new Set();
  // Полученный значок не отбирается: он записан в дне получения (log[день].bg) и действует для сезона с этим днём.
  Object.keys(S.cfg.log).forEach(k => { const b = S.cfg.log[k].bg; if (b && k >= si.start && k <= si.end) Object.keys(b).forEach(id => kept.add(id)); });
  const add = (id, name, need, have, on = true) => { if (on) L.push({ id, name, need, have, got: have >= need || kept.has(id), kept: kept.has(id) }); };
  [3, 7, 14, 30, 60, 90].forEach(n => add('streak' + n, `Серия ${n} ${n === 3 ? 'дня' : 'дней'}`, n, si.best));
  [1, 10, 30].forEach(n => add('perfect' + n, n === 1 ? 'Первый идеальный день' : `${n} идеальных дней`, n, si.perfect));
  [10, 50, 100].forEach(n => add('tasks' + n, `${n} задач`, n, si.tasks, isOn('tasks')));
  [1, 10, 50].forEach(n => add('focus' + n, `${n} ч фокуса`, n, Math.floor(si.focus / 3600), isOn('focus')));
  [7, 30].forEach(n => add('journal' + n, `Дневник: ${n} дней`, n, si.jdays, isOn('journal')));
  return L;
}
// Записать полученные значки. Вызывается при запуске, в начале нового дня и перед действиями, которые убирают
// выполненное из данных. Возвращает true, если записано новое.
export function keepBadges() {
  const si = season(), t = T(), k = t > si.end ? si.end : t;
  if (k < si.start) return false;
  const L = badges(si).filter(b => b.got && !b.kept); if (!L.length) return false;
  const lg = dayLog(k, true); lg.bg = lg.bg || {}; L.forEach(b => { lg.bg[b.id] = 1; });
  return true;
}
export { isKey };
