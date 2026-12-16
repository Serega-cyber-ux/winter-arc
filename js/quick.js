// Быстрый ввод одной строкой: «завтра 19:00 тренировка, напомни за 10 мин».
// Разбор целиком на устройстве, без ИИ и интернета: время, дата и дни недели — функциями parse.js,
// повтор — recur.js. Результат показывается в обычной форме задачи или дела, где его можно поправить.
import { key, parseKey, addDays, today, pad } from './util.js';
import { findTime, findDate, guessCat, guessType, priorityOf, durationOf, tidy } from './parse.js';
import { parseRepeat } from './recur.js';

const W = '(?<![\\p{L}])', E = '(?![\\p{L}])';
const WD = [[1, 'понедельник|пн'], [2, 'вторник|вт'], [3, 'сред|ср'], [4, 'четверг|чт'], [5, 'пятниц|пт'], [6, 'суббот|сб'], [0, 'воскресень|вс']];
const NUMW = { 'один': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'десять': 10, 'пятнадцать': 15, 'двадцать': 20, 'тридцать': 30, 'сорок': 40 };

// Напоминания: «напомни за 10 мин», «напомнить за час и за 5 минут», «напомни в момент начала».
function findRemind(s) {
  const m = new RegExp(`[,;]?\\s*${W}(?:напомн[а-я]*|напоминани[а-я]*)${E}([^,;]*)`, 'iu').exec(s);
  if (!m) return null;
  const part = m[1].toLowerCase(), out = [];
  if (/момент начала|вовремя|в начале|в срок|сразу/.test(part)) out.push(0);
  for (const r of part.matchAll(/(\d{1,4}|один|одну|два|две|три|четыре|пять|десять|пятнадцать|двадцать|тридцать|сорок)?\s*(минут[а-я]*|мин|м(?![\p{L}])|час[а-я]*|ч(?![\p{L}])|сутки|суток|день|дня|полчаса)/giu)) {
    const n = r[1] ? (NUMW[r[1]] || +r[1]) : 1, u = r[2];
    if (/полчаса/.test(u)) out.push(30);
    else if (/^(сут|день|дня)/.test(u)) out.push(1440 * n);
    else if (/^ч|^час/.test(u)) out.push(60 * n);
    else out.push(n);
  }
  if (!out.length && /за/.test(part)) return null;
  return { remind: out.filter(n => n >= 0 && n <= 1440), strip: s.replace(m[0], ' ') };
}
// Относительные даты: сегодня, завтра, послезавтра, через N дней, через неделю, в пятницу, к пятнице.
function findRelDate(s, base) {
  let m = new RegExp(`${W}(сегодня|завтра|послезавтра)${E}`, 'iu').exec(s);
  if (m) return { date: key(addDays(base, { 'сегодня': 0, 'завтра': 1, 'послезавтра': 2 }[m[1].toLowerCase()])), strip: s.replace(m[0], ' ') };
  m = new RegExp(`${W}через\\s+(\\d{1,3}|один|два|две|три|четыре|пять|шесть|семь|десять)?\\s*(дн[ея]й|дня|день|недел[юиь]|месяц[а-я]*)${E}`, 'iu').exec(s);
  if (m) { const n = m[1] ? (NUMW[m[1].toLowerCase()] || +m[1]) : 1, u = m[2].toLowerCase(); const d = /^нед/.test(u) ? addDays(base, 7 * n) : /^мес/.test(u) ? new Date(base.getFullYear(), base.getMonth() + n, base.getDate()) : addDays(base, n); return { date: key(d), strip: s.replace(m[0], ' ') }; }
  for (const [n, re] of WD) {
    m = new RegExp(`${W}(?:в|во|к|до)\\s+(?:${re})[а-я]*${E}`, 'iu').exec(s);
    if (m) { let d = base; for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (d.getDay() === n) break; return { date: key(d), strip: s.replace(m[0], ' '), byWeekday: true }; }
  }
  // День недели без предлога: «пн 19:00 тренировка», «пятница отчёт» — ближайший такой день.
  for (const [n, re] of WD) {
    m = new RegExp(`${W}(?:${re})[а-я]*\\.?${E}`, 'iu').exec(s);
    if (m) { let d = base; for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (d.getDay() === n) break; return { date: key(d), strip: s.replace(m[0], ' '), byWeekday: true }; }
  }
  return null;
}

// Что получилось из строки. kind — 'task' (задача), 'event' (разовое дело), 'sched' (регулярное дело).
export function parseQuick(text, now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  const q = { kind: '', title: '', date: '', due: '', start: '', end: '', remind: null, repeat: null, days: [], duration: 0, priority: 2, important: false, cat: 'other', type: 'activity', found: [] };
  const explicitTask = new RegExp(`${W}(задач[а-я]*|todo)${E}\\s*:?`, 'iu');
  const isTask = explicitTask.test(s) || new RegExp(`${W}(сделать|купить|оплатить|заплатить|отправить|написать|подготовить|закончить|сдать|дедлайн|срок)${E}`, 'iu').test(s);
  s = s.replace(explicitTask, ' ');
  const rem = findRemind(s); if (rem) { q.remind = rem.remind.length ? rem.remind : null; s = rem.strip; q.found.push('напоминание'); }
  const rep = parseRepeat(s); if (rep) { s = rep.strip; q.found.push('повтор'); }
  // «до пятницы», «к 20 декабря» — срок задачи, а не время дела.
  const dueWord = new RegExp(`${W}(?:до|к)\\s+(?=\\d|понед|вторн|сред|четв|пятн|субб|воскр|пн|вт|ср|чт|пт|сб|вс|завтра|послезавтра)`, 'iu').test(s);
  const rel = findRelDate(s, base); if (rel) { q.date = rel.date; s = rel.strip; }
  if (!q.date) { const d = findDate(s); if (d) { q.date = d.date; s = d.strip; } }
  const tm = findTime(s); if (tm) { q.start = tm.start; q.end = tm.end; s = tm.strip; }
  const dur = durationOf(s); if (dur >= 5 && dur <= 600) { q.duration = dur; s = s.replace(/\(?\s*(?:на\s+)?\d+(?:[.,]\d+)?\s*(ч|час[а-я]*|h|hours?|мин[а-я]*|min|m)(?![\p{L}])\.?\)?/iu, ' '); }
  q.priority = priorityOf(s); q.important = /важн|срочн|!!/i.test(s);
  q.title = tidy(s.replace(new RegExp(`${W}(?:в|во|на|к|до|с)\\s*$`, 'iu'), ' ')).replace(/^\p{Ll}/u, c => c.toUpperCase());
  q.cat = guessCat(q.title); q.type = guessType(q.title);

  // Повтор: «каждую неделю» — в день даты (или сегодня), «каждый месяц» — в число даты.
  if (rep) {
    const ref = q.date ? parseKey(q.date) : base;
    if (rep.weekly) rep.rep.days = [ref.getDay()];
    if (rep.monthly) rep.rep.d = ref.getDate();
    q.repeat = rep.rep;
  }
  // Вид: регулярное дело — повтор по дням недели со временем; задача — слово «задача», глагол дела без времени,
  // «до/к» дате или повтор по числам; разовое дело — есть время. Без времени — задача.
  if (q.repeat && q.repeat.k === 'week' && q.start && !isTask) { q.kind = 'sched'; q.days = q.repeat.days; q.repeat = null; }
  else if (q.repeat && q.repeat.k === 'day' && q.start && !isTask) { q.kind = 'sched'; q.days = [0, 1, 2, 3, 4, 5, 6]; q.repeat = null; }
  else if (q.repeat || isTask || dueWord || !q.start) q.kind = 'task';
  else q.kind = 'event';
  if (q.kind === 'event' && !q.date) {
    // Время без даты: сегодня, а если оно уже прошло — завтра.
    const m = +q.start.slice(0, 2) * 60 + +q.start.slice(3);
    q.date = key(addDays(base, m <= now.getHours() * 60 + now.getMinutes() ? 1 : 0));
  }
  if (q.kind === 'task' && q.date && (dueWord || !q.start)) { q.due = q.date; }
  return q;
}

// Подпись того, что распознано, для заметки над формой.
export function quickSummary(q) {
  const parts = [];
  if (q.date) parts.push(new Date(parseKey(q.date)).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' }));
  if (q.days.length) parts.push('по дням недели');
  if (q.start) parts.push(q.start + (q.end ? '–' + q.end : ''));
  if (q.remind) parts.push('напомнить ' + q.remind.map(m => m === 0 ? 'в начале' : m >= 60 && m % 60 === 0 ? 'за ' + m / 60 + ' ч' : 'за ' + m + ' мин').join(', '));
  if (q.duration) parts.push(q.duration + ' мин');
  return parts;
}
export { pad };
