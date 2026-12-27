// Быстрый ввод без формы: сохранить разобранную строку сразу, если в ней нечего уточнять.
import { uid, key, parseKey, addDays, today, mins } from './util.js';
import { S } from './store.js';
import { conflict } from './schedule.js';
import { clash } from './tomorrow.js';
import { firstOnOrAfter } from './recur.js';
import { isOn } from './features.js';

// Во что превратится разобранная строка (q — результат parseQuick). null — некуда сохранять.
function build(q) {
  let kind = q.kind; const T = key(today());
  if ((kind === 'event' || kind === 'sched') && !isOn('schedule')) kind = 'task';
  if (kind === 'task' && !isOn('tasks')) { if (!isOn('schedule') || !q.start) return null; kind = 'event'; }
  const id = uid(kind === 'task' ? 't' : kind === 'event' ? 'e' : 's'), base = { id, title: q.title, cat: q.cat, remind: q.remind, important: q.important };
  if (kind === 'task') {
    const rep = isOn('recur') ? q.repeat : null, plan = q.start || (q.date && !q.due) ? { date: q.date || T, start: q.start } : null;
    return { kind, list: 'tasks', x: { ...base, priority: q.priority, duration: q.duration || 30, due: q.due || (rep && !plan ? firstOnOrAfter(rep, T) : ''), goalId: '', plan, done: false, doneAt: 0, repeat: rep, next: '', sub: [], spent: 0 } };
  }
  if (kind === 'event') return { kind, list: 'events', x: { ...base, type: q.type, date: q.date || T, start: q.start, end: q.end, note: '' } };
  return { kind, list: 'schedule', x: { ...base, type: q.type, days: q.days, start: q.start, end: q.end, note: '', from: '', until: '', skip: [] } };
}
export function addQuick(q) { const r = build(q); if (!r) return null; S.cfg[r.list].push(r.x); return { kind: r.kind, id: r.x.id, x: r.x }; }

// Что в строке осталось непонятным или спорным: причина для человека или '' — можно сохранять сразу.
export function doubt(q, now = new Date()) {
  const T = key(today()), b = build(q);
  if (!q.title || !/\p{L}{2}/u.test(q.title)) return 'Не понял название.';
  if (q.title.length > 120) return 'Название слишком длинное.';
  if (q.unsure) return q.unsure;
  if (!b || b.kind !== q.kind) return 'Выберите, как сохранить.';
  if (q.repeat && !isOn('recur')) return 'Повтор задач выключен.';
  const date = q.kind === 'event' ? b.x.date : q.kind === 'task' ? (b.x.plan ? b.x.plan.date : q.date) : '';
  if (date) {
    if (key(parseKey(date)) !== date) return 'Такой даты нет.';
    if (date < T) return 'Эта дата уже прошла.';
    if (q.start && date === T && mins(q.start) <= now.getHours() * 60 + now.getMinutes()) return 'Это время уже прошло.';
  }
  if (q.remind) {
    if (!isOn('notify')) return 'Напоминания выключены.';
    if (!q.start) return 'Для напоминания нужно время.';
    if (date) { const at = parseKey(date); at.setMinutes(mins(q.start)); if (q.remind.some(m => at - m * 6e4 <= now)) return 'Для напоминания уже не хватает времени.'; }
  }
  if (q.start) {
    if (q.kind === 'task') { const st = S.cfg.settings, s = mins(q.start); if (s < mins(st.dayStart) || s + b.x.duration > mins(st.dayEnd)) return `Время вне вашего дня (${st.dayStart}–${st.dayEnd}).`; const c = conflict(date, q.start, b.x.duration, b.x.id); if (c) return `Близко по времени: «${c.title}» (${c.start}${c.end ? '–' + c.end : ''}).`; }
    else for (let i = 0, d = date ? parseKey(date) : today(); i < (date ? 1 : 7); i++, d = addDays(d, 1)) { if (!date && !q.days.includes(d.getDay())) continue; const c = clash(key(d), b.x, q.kind); if (c) return `Время уже занимает ${c}.`; }
  }
  return '';
}
