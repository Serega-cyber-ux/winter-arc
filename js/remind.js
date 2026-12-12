// Напоминания: какие напоминания и когда должны сработать. Только расчёты, без DOM —
// звук, системные уведомления и окно будильника находятся в alarm.js.
// Напоминание задаётся у дела расписания, разового дела или задачи полем remind:
// за сколько минут до начала напомнить (0 — в момент начала), null — без напоминания.
import { dayItems, itemState } from './schedule.js';
import { key, parseKey, addDays, mins, normRemind } from './util.js';
export { normRemind };

export const REMIND_OPTS = [[0, 'В момент начала'], [5, 'За 5 минут'], [10, 'За 10 минут'], [15, 'За 15 минут'], [30, 'За 30 минут'], [60, 'За 1 час'], [120, 'За 2 часа'], [1440, 'За сутки']];
export const remindLabel = m => m === 0 ? 'в начале' : m >= 1440 ? 'за сутки' : m >= 60 ? `за ${m / 60} ч` : `за ${m} мин`;
// Сколько ещё показывать напоминание, если вкладка «спала» в момент срабатывания или страницу перезагрузили.
export const GRACE = 2 * 3600e3;

// Момент начала пункта (мс). Через конструктор Date, чтобы переход на летнее время не сдвигал часы.
export function startAt(k, start) { const d = parseKey(k); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins(start)).getTime(); }

// Все напоминания, которые срабатывают в промежутке [from, to] (мс).
// Выполненные и пропущенные пункты и выполненные задачи не напоминают.
export function remindersBetween(from, to) {
  const out = [], f = new Date(from), t = new Date(to);
  let d = new Date(f.getFullYear(), f.getMonth(), f.getDate());
  const last = addDays(new Date(t.getFullYear(), t.getMonth(), t.getDate()), 1); // напоминание «за сутки» — для дела следующего дня
  for (; d <= last; d = addDays(d, 1)) {
    const k = key(d);
    dayItems(k).forEach(it => {
      const m = normRemind(it.ref && it.ref.remind);
      if (m === null || !it.start) return;
      if (it.kind === 'task' ? it.ref.done : itemState(k, it) !== 0) return;
      const st = startAt(k, it.start), at = st - m * 60e3;
      // В id входят время и интервал: если дело перенесли, напоминание сработает заново для нового времени.
      if (at >= from && at <= to) out.push({ id: `${it.kind}:${it.id}@${k}T${it.start}-${m}`, kind: it.kind, itemId: it.id, k, title: it.title, start: it.start, end: it.end || '', remind: m, startTs: st, at });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Что должно звенеть в момент now. state = { fired: { id: когда выключено }, snooze: [напоминание с новым at] }.
export function dueReminders(now, state) {
  const snoozed = id => state.snooze.some(s => s.id === id);
  const res = remindersBetween(now - GRACE, now).filter(r => !state.fired[r.id] && !snoozed(r.id));
  state.snooze.filter(s => s.at <= now).forEach(s => res.push(s));
  return res;
}
