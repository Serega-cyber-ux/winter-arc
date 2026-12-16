// Повторяющиеся задачи: правило повтора, следующая дата, подпись, разбор из текста
// и создание следующего экземпляра, когда задачу отмечают выполненной.
// Правило (task.repeat):
//   { k: 'day' }                  — каждый день
//   { k: 'week', days: [1, 4] }   — по дням недели (0 — воскресенье)
//   { k: 'every', n: 3 }          — каждые n дней
//   { k: 'month', d: 31 }         — каждое d-е число; если такого числа в месяце нет — последний день месяца
import { key, parseKey, addDays, today, uid, isKey, WD_SHORT, WD_ORDER, plural, normRepeat } from './util.js';
import { S } from './store.js';
import { isOn } from './features.js';

export { normRepeat };

// d-е число месяца (y, m); если в месяце меньше дней — последний день.
const monthDay = (y, m, d) => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
// Следующая дата по правилу строго после дня k.
export function nextDate(rep, k) {
  rep = normRepeat(rep); if (!rep || !isKey(k)) return '';
  const d = parseKey(k);
  if (rep.k === 'day') return key(addDays(d, 1));
  if (rep.k === 'every') return key(addDays(d, rep.n));
  if (rep.k === 'week') { for (let i = 1; i <= 7; i++) { const x = addDays(d, i); if (rep.days.includes(x.getDay())) return key(x); } return ''; }
  if (rep.k === 'month') {
    const same = monthDay(d.getFullYear(), d.getMonth(), rep.d);
    return key(same > d ? same : monthDay(d.getFullYear(), d.getMonth() + 1, rep.d));
  }
  return '';
}
// Ближайшая дата по правилу, не раньше дня min (сам min подходит, если совпадает с правилом).
// «Каждый день» и «каждые N дней» без даты начинаются с самого min.
export function firstOnOrAfter(rep, min) {
  rep = normRepeat(rep); if (!rep) return '';
  return rep.k === 'day' || rep.k === 'every' ? min : nextDate(rep, key(addDays(parseKey(min), -1)));
}

export function repeatText(rep) {
  rep = normRepeat(rep); if (!rep) return '';
  if (rep.k === 'day') return 'каждый день';
  if (rep.k === 'every') return `каждые ${rep.n} ${plural(rep.n, 'день', 'дня', 'дней')}`;
  if (rep.k === 'week') { const s = [...rep.days].sort((a, b) => WD_ORDER.indexOf(a) - WD_ORDER.indexOf(b)); return s.join() === '1,2,3,4,5' ? 'по будням' : s.join() === '6,0' ? 'по выходным' : s.length === 7 ? 'каждый день' : 'каждый ' + s.map(x => WD_SHORT[x].toLowerCase()).join(', '); }
  if (rep.k === 'month') return `каждое ${rep.d}-е число` + (rep.d > 28 ? ' (или последний день месяца)' : '');
  return '';
}

/* ---------- разбор из текста: «каждый понедельник», «каждые 3 дня», «1-го числа» ---------- */
// Дни недели — только целыми словами: полное название с окончанием («среду», «по средам») или сокращение
// («ср», «ср.»). Буквы «вс», «чт», «сб», «ср» в начале обычных слов («встреча», «чтение», «сбор», «средство»)
// днём недели не считаются. Общий список для повторов и быстрого ввода.
const MASC = '(?:а|у|ом|е|и|ам|ами|ах)?', FEM = '(?:а|у|е|ы|ой|ам|ами|ах)';
export const WD_WORDS = [[1, `понедельник${MASC}`, 'пн'], [2, `вторник${MASC}`, 'вт'], [3, `сред${FEM}`, 'ср'], [4, `четверг${MASC}`, 'чт'],
  [5, `пятниц${FEM}`, 'пт'], [6, `суббот${FEM}`, 'сб'], [0, '(?:воскресенье|воскресень(?:я|ю|ем|ям|ями|ях))', 'вс']];
// Регулярное выражение одного дня: слово целиком, без букв сразу за ним.
export const dayRe = ([, full, ab]) => `(?:${full}|${ab}\\.?)(?![\\p{L}])`;
const WD = WD_WORDS;
const WD_RE = WD.map(dayRe).join('|');
const wdOf = w => { const x = WD.find(d => new RegExp('^(?:' + dayRe(d) + ')', 'iu').test(w)); return x ? x[0] : -1; };
const NUMW = { 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'десять': 10 };
// Возвращает { rep, strip } или null. strip — текст без найденного повтора.
export function parseRepeat(s) {
  const t = String(s || '');
  let m = /(?<![\p{L}])(каждый день|ежедневно|каждодневно)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: { k: 'day' }, strip: t.replace(m[0], ' ') };
  m = /(?<![\p{L}])каждые\s+(\d{1,3}|два|две|три|четыре|пять|шесть|семь|десять)\s+(?:дн[ея]й|дня|день|сут[а-я]*)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: normRepeat({ k: 'every', n: NUMW[m[1].toLowerCase()] || +m[1] }), strip: t.replace(m[0], ' ') };
  m = /(?<![\p{L}])(?:каждую\s+неделю|еженедельно)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: { k: 'week', days: [] }, strip: t.replace(m[0], ' '), weekly: true };
  m = new RegExp(`(?<![\\p{L}])(?:кажд(?:ый|ую|ое|ые)|по)\\s+((?:(?:${WD_RE})(?:\\s*(?:,|и)\\s*)?)+)`, 'iu').exec(t);
  if (m) {
    const days = [...m[1].matchAll(new RegExp(`(?<![\\p{L}])(?:${WD_RE})`, 'giu'))].map(x => wdOf(x[0])).filter(d => d >= 0);
    if (days.length) return { rep: { k: 'week', days: [...new Set(days)] }, strip: t.replace(m[0], ' ') };
  }
  m = /(?<![\p{L}])(?:по будням|в будни)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: { k: 'week', days: [1, 2, 3, 4, 5] }, strip: t.replace(m[0], ' ') };
  m = /(?<![\p{L}])(?:по выходным)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: { k: 'week', days: [6, 0] }, strip: t.replace(m[0], ' ') };
  m = /(?<![\p{L}\d])(?:каждое\s+|кажд[а-я]*\s+месяц[а-я]*\s+)?(\d{1,2})(?:-?(?:го|е|ое))?\s+числ[а-я]*(?:\s+кажд[а-я]*\s+месяц[а-я]*)?(?![\p{L}])/iu.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 31) return { rep: { k: 'month', d: +m[1] }, strip: t.replace(m[0], ' ') };
  m = /(?<![\p{L}])(?:каждый\s+месяц|ежемесячно)(?![\p{L}])/iu.exec(t);
  if (m) return { rep: { k: 'month', d: 0 }, strip: t.replace(m[0], ' '), monthly: true };
  return null;
}

/* ---------- выполнение повторяющейся задачи ---------- */
// Отметить задачу выполненной или снять отметку. У повторяющейся задачи при выполнении появляется
// следующий экземпляр с новой датой (подзадачи — снова не отмечены). Если отметку сняли, а следующий
// экземпляр ещё не выполнен, он убирается, чтобы не было двойников.
export function setTaskDone(t, done) {
  const c = S.cfg;
  t.done = !!done; t.doneAt = done ? (t.doneAt || Date.now()) : 0;
  if (!done) {
    if (t.next) { const n = c.tasks.find(x => x.id === t.next); if (n && !n.done) c.tasks = c.tasks.filter(x => x !== n); t.next = ''; }
    return null;
  }
  if (!t.repeat || !isOn('recur') || t.next) return null;
  const anchor = t.due || (t.plan && t.plan.date) || key(today());
  let nd = nextDate(t.repeat, anchor), guard = 0;
  while (nd && nd < key(today()) && guard++ < 1000) nd = nextDate(t.repeat, nd);
  if (!nd) return null;
  const shift = (k0) => { const diff = Math.round((parseKey(nd) - parseKey(anchor)) / 864e5); return key(addDays(parseKey(k0), diff)); };
  const n = {
    ...JSON.parse(JSON.stringify(t)), id: uid('t'), done: false, doneAt: 0, next: '',
    due: t.due ? nd : '', plan: t.plan ? { date: t.due ? shift(t.plan.date) : nd, start: t.plan.start } : null,
    sub: (t.sub || []).map(x => ({ ...x, id: uid('st'), d: false })), focus: 0
  };
  if (!n.due && !n.plan) n.due = nd;
  c.tasks.push(n); t.next = n.id;
  return n;
}
