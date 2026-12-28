// Напоминания: какие напоминания и когда должны сработать, и что в них написано. Только расчёты, без DOM —
// звук, системные уведомления и окно будильника находятся в alarm.js, отправка на сервер — в push.js.
// Виды напоминаний:
//   sched / event / task — дело расписания, разовое дело, задача: поле remind — список «за сколько минут до начала»;
//   habit   — привычка в своё время (habit.remindAt) в дни привычки;
//   due     — срок задачи (settings.notify.dueTime): в день срока и, если включено, накануне;
//   morning — утренняя сводка дня, evening — вечерний итог;
//   rescue  — вечером, если до засчитанного дня не хватает одной отметки (settings.notify.rescue).
// Тихие часы (settings.notify.quietFrom–quietTo) глушат всё, кроме важных дел и сводок.
import { dayItems, itemState, counts, dayHabits, dayOff, dayProgress, judge, riskDay, tripOn, flexOn, weekState, pausedOn } from './schedule.js';
import { isOn } from './features.js';
import { S, cat, dayLog, PRIORITY } from './store.js';
import { key, parseKey, addDays, mins, normRemind } from './util.js';
export { normRemind };

export const REMIND_OPTS = [[0, 'В момент начала'], [5, 'За 5 минут'], [10, 'За 10 минут'], [15, 'За 15 минут'], [30, 'За 30 минут'], [60, 'За 1 час'], [120, 'За 2 часа'], [1440, 'За сутки']];
const one = m => m === 0 ? 'в начале' : m >= 1440 ? 'за сутки' : m >= 60 ? `за ${m / 60} ч` : `за ${m} мин`;
// Подпись напоминаний: «за 10 мин» или «за 1 ч, за 10 мин, в начале».
export const remindLabel = v => { const a = normRemind(v); return a ? a.map(one).join(', ') : ''; };
// Сколько ещё показывать напоминание, если вкладка «спала» в момент срабатывания или страницу перезагрузили.
export const GRACE = 2 * 3600e3;

// Момент времени дня (мс). Через конструктор Date, чтобы переход на летнее время не сдвигал часы.
export function startAt(k, start) { const d = parseKey(k); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins(start)).getTime(); }
// Какие напоминания для разового дела уже нельзя выбрать: их время прошло. Например, до начала 10 минут —
// «за 30 минут» и «за 1 час» уже в прошлом. over — само дело уже началось или прошло.
export function pastReminders(k, start, now = Date.now()) {
  const s = startAt(k, start);
  return { left: Math.ceil((s - now) / 6e4), over: s < now, past: REMIND_OPTS.map(o => o[0]).filter(m => s - m * 6e4 < now) };
}
export const plural = (n, a, b, c) => { const m = n % 100, l = n % 10; return n + ' ' + (m > 10 && m < 20 ? c : l === 1 ? a : l >= 2 && l <= 4 ? b : c); };
const nf = () => (S.cfg && S.cfg.settings.notify) || {};

// Попадает ли момент в тихие часы (интервал может идти через полночь: 23:00–07:00).
export function inQuiet(ts, from = nf().quietFrom, to = nf().quietTo) {
  if (!from || !to || from === to) return false;
  const d = new Date(ts), m = d.getHours() * 60 + d.getMinutes(), a = mins(from), b = mins(to);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

// Сводка дня для утреннего и вечернего уведомлений.
export function daySummary(k) {
  const L = dayItems(k).filter(it => counts(it) && itemState(k, it) !== 2), timed = L.filter(it => it.start);
  const done = L.filter(it => it.kind === 'task' ? it.ref.done : itemState(k, it) === 1).length;
  const due = isOn('tasks') ? S.cfg.tasks.filter(t => !t.done && t.due === k).length : 0;
  const habits = dayHabits(k), hDone = habits.filter(h => dayLog(k).h[h.id]).length;
  return { total: L.length, done, first: timed[0] ? { title: timed[0].title, start: timed[0].start } : null, due, habits: habits.length, hDone };
}

// Все напоминания, которые срабатывают в промежутке [from, to] (мс).
// Выполненные и пропущенные пункты, выполненные задачи и привычки не напоминают.
// Убранная функция «Напоминания» — ничего не звенит; убранные привычки и задачи не напоминают.
// Какое ежедневное уведомление выбрано. В старых данных выбора нет: берём включённое, вечернее — первым.
export const dailyOf = n => n.daily !== undefined ? (n[n.daily] ? n.daily : '') : ['evening', 'morning', 'rescue'].find(f => n[f]) || '';
export function remindersBetween(from, to) {
  if (!isOn('notify')) return [];
  const out = [], f = new Date(from), t = new Date(to), n = nf();
  let d = new Date(f.getFullYear(), f.getMonth(), f.getDate());
  const last = addDays(new Date(t.getFullYear(), t.getMonth(), t.getDate()), 2); // «за сутки» и «накануне срока» — для следующих дней
  // В день отдыха или болезни напоминания молчат — кроме «Важное».
  const add = r => { if (!r.important && (dayOff(r.k) || dayOff(key(new Date(r.at))))) return; if (r.at >= from && r.at <= to && (r.important || r.kind === 'morning' || r.kind === 'evening' || r.kind === 'review' || r.kind === 'rescue' || r.kind === 'risk' || !inQuiet(r.at))) out.push(r); };
  const daily = dailyOf(n), risk = daily ? riskDay() : '';
  for (; d <= last; d = addDays(d, 1)) {
    const k = key(d), L = dayItems(k);
    L.forEach((it, i) => {
      const list = normRemind(it.ref && it.ref.remind);
      if (!list || !it.start) return;
      if (it.kind === 'task' ? it.ref.done : itemState(k, it) !== 0) return;
      const st = startAt(k, it.start), nx = L.slice(i + 1).find(x => x.start && x.start > it.start);
      // В id входят время и интервал: если дело перенесли, напоминание сработает заново для нового времени.
      list.forEach(m => add({ id: `${it.kind}:${it.id}@${k}T${it.start}-${m}`, kind: it.kind, itemId: it.id, k, title: it.title, start: it.start, end: it.end || '', remind: m, startTs: st, at: st - m * 60e3, important: !!it.ref.important, cat: cat(it.cat).name, next: nx ? { title: nx.title, start: nx.start } : null }));
    });
    const w = d.getDay();
    if (isOn('habits')) S.cfg.habits.forEach(h => {
      if (!h.remindAt || !h.days.includes(w) || dayLog(k).h[h.id] || pausedOn(h, k)) return;
      if (flexOn(h, k)) { const s = weekState(h, k); if (s.done >= s.need) return; } // норма недели уже набрана
      const st = startAt(k, h.remindAt);
      add({ id: `habit:${h.id}@${k}T${h.remindAt}`, kind: 'habit', itemId: h.id, k, title: h.title, start: h.remindAt, end: '', remind: 0, startTs: st, at: st, important: !!h.important, cat: cat(h.cat).name });
    });
    if (n.dueTime && isOn('tasks')) S.cfg.tasks.forEach(tk => {
      if (tk.done || !tk.due) return;
      [[0, tk.due], ...(n.dueBefore ? [[1, key(addDays(parseKey(tk.due), -1))]] : [])].forEach(([b, day]) => {
        if (day !== k) return;
        const st = startAt(k, n.dueTime);
        add({ id: `due:${tk.id}@${tk.due}-${b}`, kind: 'due', itemId: tk.id, k, title: tk.title, start: n.dueTime, end: '', remind: 0, startTs: st, at: st, important: !!tk.important || tk.priority === 1, cat: cat(tk.cat).name, before: b, priority: tk.priority });
      });
    });
    // Своё уведомление приложения — одно в день: предупреждение о серии важнее обзора недели, а он — ежедневного.
    const one = daily && k === risk ? 'risk' : isOn('review') && S.cfg.review && w === S.cfg.review.day && S.cfg.review.last !== k ? 'review' : daily;
    if (one === 'risk') { const st = startAt(k, n[daily]); add({ id: `evening@${k}-risk`, kind: 'risk', itemId: '', k, title: 'Серия под угрозой', start: n[daily], end: '', remind: 0, startTs: st, at: st }); }
    if (one === 'morning') { const st = startAt(k, n.morning); add({ id: `morning@${k}`, kind: 'morning', itemId: '', k, title: 'План на сегодня', start: n.morning, end: '', remind: 0, startTs: st, at: st, sum: daySummary(k) }); }
    // Еженедельный обзор — в свой день и время, если ещё не пройден.
    const rv = S.cfg.review;
    if (one === 'review') { const st = startAt(k, rv.time); add({ id: `review@${k}`, kind: 'review', itemId: '', k, title: 'Обзор недели', start: rv.time, end: '', remind: 0, startTs: st, at: st }); }
    // id начинается с evening@: сервер и service worker обходятся с ним как со сводкой — без «Выполнено», по нажатию открывается день.
    if (one === 'rescue') { const q = dayProgress(k), j = judge(k); if (!q.off && q.total && !j.met && j.left === 1) { const st = startAt(k, n.rescue); add({ id: `evening@${k}-rescue`, kind: 'rescue', itemId: '', k, title: 'Почти получилось', start: n.rescue, end: '', remind: 0, startTs: st, at: st }); } }
    if (one === 'evening') { const st = startAt(k, n.evening); add({ id: `evening@${k}`, kind: 'evening', itemId: '', k, title: 'Итог дня', start: n.evening, end: '', remind: 0, startTs: st, at: st, sum: daySummary(k) }); }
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

/* ---------- текст уведомления ---------- */
const durTxt = m => m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '') : m + ' мин';
const PREFIX = { habit: 'Пора: ', due: 'Срок задачи: ', test: '', morning: '', evening: '', review: '', rescue: '', risk: '' };
export const reminderTitle = r => (r.kind in PREFIX ? PREFIX[r.kind] : '🔔 ') + r.title;
// Через сколько начнётся — полными словами для заголовка: «Через 10 минут», «Через 1 час», «Через 1 ч 30 мин».
const durLong = m => m < 60 ? plural(m, 'минуту', 'минуты', 'минут') : m % 60 ? durTxt(m) : plural(m / 60, 'час', 'часа', 'часов');
const TIMED = { sched: 1, event: 1, task: 1 };
// Заголовок уведомления: когда начнётся и какое дело — «Через 10 минут: Тренировка». У каждого времени напоминания
// (за 30, за 10 минут, в момент начала) свой. Привычки, сроки и сводки — как раньше (reminderTitle).
export function reminderHead(r, now = r.at) {
  if (!TIMED[r.kind] || !r.startTs) return reminderTitle(r);
  const left = Math.round((r.startTs - now) / 60e3);
  const when = left >= 1440 ? 'Завтра в ' + r.start : left > 0 ? 'Через ' + durLong(left) : left === 0 ? 'Сейчас' : `Началось ${durTxt(-left)} назад`;
  return when + ': ' + r.title;
}
// now — момент показа: в окне приложения «через сколько» считается от текущего времени, в push — от момента отправки.
// short — для уведомления с заголовком reminderHead: «через сколько» уже в заголовке и не повторяется.
export function reminderBody(r, now = r.at, short = false) {
  if (r.kind === 'test') return 'Так будет выглядеть и звучать напоминание.';
  const s = r.sum;
  if (r.kind === 'morning') {
    if (!s) return '';
    const parts = [s.total ? `Сегодня ${plural(s.total, 'дело', 'дела', 'дел')}` + (s.first ? `, первое в ${s.first.start} — ${s.first.title}` : '') : 'На сегодня дел нет — хороший момент спланировать день'];
    if (s.due) parts.push(`срок сегодня у ${plural(s.due, 'задачи', 'задач', 'задач')}`);
    if (s.habits) parts.push(`привычек: ${s.habits}`);
    return parts.join(' · ');
  }
  if (r.kind === 'evening') {
    if (!s) return '';
    const parts = [s.total ? `Сделано ${s.done} из ${s.total}` : 'Сегодня не было запланированных дел'];
    if (s.habits) parts.push(`привычки ${s.hDone} из ${s.habits}`);
    return parts.join(' · ') + '. Отметьте, что успели.';
  }
  if (r.kind === 'review') return 'Пять минут: что получилось за неделю, что проседает, план на следующую.';
  if (r.kind === 'risk') return (r.k && tripOn(key(addDays(parseKey(r.k), -1))) ? 'Перед отпуском был пропуск. ' : 'Вчера пропуск. ') + 'Сделайте минимум сегодня, иначе серия сгорит.';
  if (r.kind === 'rescue') return 'Осталась одна отметка, и день засчитан.';
  if (r.kind === 'habit') return [r.start, r.cat, 'привычка — отметьте после выполнения'].filter(Boolean).join(' · ');
  if (r.kind === 'due') return [r.before ? 'Срок завтра' : 'Срок сегодня', r.cat, r.priority ? PRIORITY[r.priority].toLowerCase() + ' приоритет' : ''].filter(Boolean).join(' · ');
  const left = Math.round((r.startTs - now) / 60e3);
  const when = left >= 1440 ? 'завтра' : left > 0 ? 'через ' + durTxt(left) : left === 0 ? 'начинается сейчас' : `началось ${durTxt(-left)} назад`;
  return [r.start + (r.end ? '–' + r.end : ''), r.cat, short ? '' : when, r.next ? `дальше: ${r.next.title} ${r.next.start}` : ''].filter(Boolean).join(' · ');
}

// Что можно отметить выполненным прямо из уведомления.
export const canDone = r => ['sched', 'event', 'task', 'habit', 'due'].includes(r.kind);
// Разбор id напоминания: вид, id пункта и день.
export function parseRid(id) {
  const m = /^(sched|event|task|habit|due):(.+)@(\d{4}-\d{2}-\d{2})/.exec(String(id || ''));
  return m ? { kind: m[1], itemId: m[2], k: m[3] } : null;
}

/* ---------- вид уведомления (push и системное уведомление открытого приложения) ----------
   Заголовок — само дело с эмодзи: iPhone показывает в заголовке одну строку, и «Через 5 минут: …» съедало название.
   Текст: 1) когда и категория, 2) что дальше, 3) серия и прогресс дня — повод открыть приложение и отметить.
   Первую строку и эмодзи service worker (sw.js, freshen) пересчитывает в момент показа — у повторов и отложенных. */
const EMO = left => left > 0 ? '⏰' : left === 0 ? '🔥' : '⚠️';
const leftOf = (r, now) => Math.round((r.startTs - now) / 60e3);
export function pushTitle(r, now = r.at) {
  if (TIMED[r.kind] && r.startTs) return EMO(leftOf(r, now)) + ' ' + r.title;
  if (r.kind === 'habit') return '💪 ' + reminderTitle(r);
  if (r.kind === 'due') return '📌 ' + reminderTitle(r);
  return reminderTitle(r);
}
export function whenLine(left, start, end, cat) {
  const w = left >= 1440 ? `Завтра в ${start}` : left > 0 ? `Через ${durLong(left)}, в ${start}` : left === 0 ? 'Пора! Начинается сейчас' : `Идёт уже ${durTxt(-left)}`;
  return [w, left <= 0 && end ? 'до ' + end : '', cat].filter(Boolean).join(' · ');
}
// P — прогресс на момент отправки: { streak, done, total, k } (k — день, к которому относится done/total).
export function progressLine(r, P) {
  if (!P) return '';
  const s = [P.streak >= 2 ? '🔥 Серия ' + plural(P.streak, 'день', 'дня', 'дней') : '', r.k === P.k && P.total ? `сегодня ${P.done} из ${P.total}` : ''].filter(Boolean).join(' · ');
  return s && s[0].toUpperCase() + s.slice(1);
}
export function pushText(r, now = r.at, P = null) {
  if (!TIMED[r.kind] || !r.startTs) return [reminderBody(r, now, true), r.kind === 'habit' ? progressLine(r, P) : ''].filter(Boolean).join('\n');
  const nx = r.next ? 'Дальше: ' + r.next.title + (r.next.title.includes(r.next.start) ? '' : ' в ' + r.next.start) : '';
  return [whenLine(leftOf(r, now), r.start, r.end, r.cat), nx, progressLine(r, P)].filter(Boolean).join('\n');
}
