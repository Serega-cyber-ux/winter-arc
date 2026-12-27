// Быстрый ввод одной строкой: «завтра 19:00 тренировка, напомни за 10 мин».
// Разбор целиком на устройстве, без ИИ и интернета: время, дата и дни недели — функциями parse.js,
// повтор — recur.js. Результат показывается в обычной форме задачи или дела, где его можно поправить.
import { key, parseKey, addDays, today, pad } from './util.js';
import { findTime, findDate, guessCat, guessType, priorityOf, durationOf, tidy } from './parse.js';
import { parseRepeat, WD_WORDS, dayRe } from './recur.js';

const W = '(?<![\\p{L}])', E = '(?![\\p{L}])';
// Дни недели — только целыми словами (см. WD_WORDS в recur.js): «встреча», «чтение», «сбор» — не дни.
const WD = WD_WORDS.map(d => [d[0], dayRe(d)]);
const DAY_ANY = WD.map(d => d[1]).join('|');
const NUMW = { 'один': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'десять': 10, 'пятнадцать': 15, 'двадцать': 20, 'тридцать': 30, 'сорок': 40 };

/* ---------- время словами: приводится к «ЧЧ:ММ» до остального разбора ---------- */
const HW = ['', 'час|один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать'];
const hourOf = w => /^\d/.test(w) ? +w : HW.findIndex(x => x && new RegExp(`^(?:${x})$`, 'i').test(w));
const hm = (h, m) => pad(h) + ':' + pad(m);
// «в 7 вечера», «в три часа дня», «с 9 утра до 6 вечера», «в 12 ночи». Без «утра / дня / вечера» слова не трогаем: «в три часа» — неясно.
function partOfDay(s) {
  return s.replace(new RegExp(`${W}(в|во|к|с|со|до)\\s+(\\d{1,2}|${HW.slice(1).join('|')})(?::(\\d{2}))?(?:\\s+(?:час(?:а|ов|ам)?|ч\\.?))?\\s+(утра|дня|вечера|ночи)${E}`, 'giu'), (x, p, w, mm, part) => {
    let h = hourOf(w), t = part.toLowerCase(); if (h < 1 || h > 23 || +(mm || 0) > 59) return x;
    if (h === 12) h = t === 'дня' ? 12 : 0;
    else if (h < 12 && (t === 'вечера' || (t === 'дня' && h < 9) || (t === 'ночи' && h > 8))) h += 12;
    return `${p} ${hm(h, +(mm || 0))}`;
  });
}
// «через 2 часа», «через час», «через полчаса», «через 15 минут» — время от сейчас. Дни и недели — в findRelDate.
function fromNow(s, now) {
  const m = new RegExp(`${W}через\\s+(?:(полчаса)|(полтора)\\s+часа|(\\d{1,3}|${Object.keys(NUMW).join('|')})?\\s*(час[а-я]*|ч|минут[а-я]*|мин))${E}\\.?`, 'iu').exec(s); if (!m) return null;
  const n = m[3] ? NUMW[m[3].toLowerCase()] || +m[3] : 1, d = new Date(now); d.setMinutes(d.getMinutes() + (m[1] ? 30 : m[2] ? 90 : /^ч/i.test(m[4]) ? 60 * n : n), 0, 0);
  return { date: key(d), strip: s.replace(m[0], ` ${hm(d.getHours(), d.getMinutes())} `) };
}
// «йога 19-20» в конце строки. Только вечерние часы и не больше 4 часов: «подтягивания 8-10», «главы 19-20» — не время.
function hourSpan(s) {
  const m = /(\p{L}+)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*$/u.exec(s); if (!m) return s;
  const a = +m[2], b = +m[3]; if (a < 13 || b <= a || b > 24 || b - a > 4 || /^(глав|стр|урок|упражн|пункт|раздел|задани|номер|задач|параграф|тест|част|том|сери|вопрос|№)/i.test(m[1])) return s;
  return s.slice(0, m.index) + `${m[1]} ${hm(a, 0)}-${hm(b % 24, 0)} `;
}
// Несколько дней недели со временем — это каждую неделю: «пн ср пт 7:00 бег», «в пн, ср и пт», «пн-пт».
function dayList(s) {
  if (!/\d{1,2}:\d{2}/.test(s)) return null;
  const one = `(?:(?:в|во)\\s+)?(?:${DAY_ANY})`, m = new RegExp(`${W}${one}(?:\\s*[-–—]\\s*(?:${DAY_ANY})|(?:\\s*,\\s*(?:и\\s+)?|\\s+и\\s+|\\s+)${one})+`, 'iu').exec(s); if (!m) return null;
  const L = [...m[0].matchAll(new RegExp(`${W}(?:${DAY_ANY})`, 'giu'))].map(x => WD.find(d => new RegExp(`^(?:${d[1]})`, 'iu').test(x[0]))[0]);
  const days = /[-–—]/.test(m[0]) && L.length === 2 ? [] : [...new Set(L)];
  if (!days.length) for (let d = L[0], i = 0; i < 7; i++, d = (d + 1) % 7) { days.push(d); if (d === L[1]) break; }
  return days.length > 1 ? { rep: { k: 'week', days }, strip: s.replace(m[0], ' '), two: days.length === 2 } : null;
}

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
  if (!out.length && /(^|\s)за\s/.test(part)) return null;
  // «напомни выпить таблетку в 21:30»: срока «за …» нет — само дело и есть напоминание, звенит в его время.
  if (!out.length || !(/(^|\s)за\s|момент начала|вовремя|в начале|в срок|сразу/.test(part) || /^\s*(\d|полчаса)/.test(part))) {
    const lead = new RegExp(`[,;]?\\s*${W}(напомн[а-я]*|напоминани[а-я]*)${E}(?:\\s+(?:мне|нам)${E})?(?:[,\\s]*пожалуйста${E})?[,:]?`, 'iu').exec(s);
    return { remind: [], self: true, strip: s.replace(lead[0], ' ') };
  }
  return { remind: out.filter(n => n >= 0 && n <= 1440), strip: s.replace(m[0], ' ') };
}
// Относительные даты: сегодня, завтра, послезавтра, через N дней, через неделю, в пятницу, к пятнице.
function findRelDate(s, base) {
  let m = new RegExp(`${W}(сегодня|завтра|послезавтра)${E}`, 'iu').exec(s);
  if (m) return { date: key(addDays(base, { 'сегодня': 0, 'завтра': 1, 'послезавтра': 2 }[m[1].toLowerCase()])), strip: s.replace(m[0], ' ') };
  m = new RegExp(`${W}через\\s+(\\d{1,3}|один|два|две|три|четыре|пять|шесть|семь|десять)?\\s*(дн[ея]й|дня|день|недел[юиь]|месяц[а-я]*)${E}`, 'iu').exec(s);
  if (m) { const n = m[1] ? (NUMW[m[1].toLowerCase()] || +m[1]) : 1, u = m[2].toLowerCase(); const d = /^нед/.test(u) ? addDays(base, 7 * n) : /^мес/.test(u) ? new Date(base.getFullYear(), base.getMonth() + n, base.getDate()) : addDays(base, n); return { date: key(d), strip: s.replace(m[0], ' ') }; }
  for (const [n, re] of WD) {
    m = new RegExp(`${W}(?:в|во|к|до)\\s+(?:${re})`, 'iu').exec(s);
    if (m) { let d = base; for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (d.getDay() === n) break; return { date: key(d), strip: s.replace(m[0], ' '), byWeekday: true }; }
  }
  // День недели без предлога: «пн 19:00 тренировка», «пятница отчёт» — ближайший такой день.
  for (const [n, re] of WD) {
    m = new RegExp(`${W}(?:${re})`, 'iu').exec(s);
    // «среда» без предлога и без времени — скорее слово («среда обитания»), а не день недели.
    if (m && n === 3 && /^среда$/i.test(m[0].trim()) && !/\d{1,2}:\d{2}/.test(s)) m = null;
    if (m) { let d = base; for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (d.getDay() === n) break; return { date: key(d), strip: s.replace(m[0], ' '), byWeekday: true }; }
  }
  return null;
}

// Что осталось в строке после разбора и похоже на время, день или напоминание, которое мы не поняли.
const MON = 'январ[а-я]*|феврал[а-я]*|март[аеу]?|апрел[а-я]*|ма[йяе]|июн[а-я]*|июл[а-я]*|август[а-я]*|сентябр[а-я]*|октябр[а-я]*|ноябр[а-я]*|декабр[а-я]*';
const HOURW = 'час|два|три|четыре|пять|шесть|семь|восемь|девять|десять|одиннадцать|двенадцать|полдень|полночь|обед';
const LEFT = [
  [new RegExp(`\\d{1,2}[:.]\\d{2}(?!\\d)|\\d\\s*[-–—]\\s*\\d|${W}(?:в|во|к|с|до|после|около|на)\\s+(?:\\d{1,2}(?![\\d%])|(?:${HOURW})${E})|${W}(?:утром|вечером|дн[её]м|ночью|по\\s+(?:утрам|вечерам|ночам)|после\\s+обеда|час[а-я]{0,2}|полчаса|минут[а-я]*|мин)${E}`, 'iu'), 'Не до конца понял время.'],
  [new RegExp(`${W}(?:сегодня|завтра|послезавтра|вчера|через|спустя|позже|попозже|потом|выходн[а-я]*|недел[а-я]*|месяц[а-я]*|следующ[а-я]*|числа|${MON})${E}|${W}(?:${DAY_ANY})`, 'iu'), 'Не до конца понял день.'],
  [new RegExp(`${W}(?:кажд[а-я]*|ежедневн[а-я]*|еженедельн[а-я]*|ежемесячн[а-я]*|раз\\s+в|будн[а-я]*)${E}`, 'iu'), 'Не до конца понял повтор.'],
  [new RegExp(`${W}(?:напомн[а-я]*|напоминани[а-я]*)${E}`, 'iu'), 'Не понял, когда напомнить.']
];
function leftover(s) { const hit = LEFT.find(([re]) => re.test(s)); return hit ? hit[1] : ''; }

// Что получилось из строки. unsure — что не удалось понять (тогда откроется форма). kind — 'task' (задача), 'event' (разовое дело), 'sched' (регулярное дело).
export function parseQuick(text, now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  // «14.30» — время, если это не может быть датой (минуты больше 12): «встреча 14.30» → 14:30.
  s = s.replace(/(?<![\d.:])(\d{1,2})\.(\d{2})(?![\d.])/g, (x, h, mm) => (+h < 24 && +mm < 60 && (+mm > 12 || +h > 31)) ? `${h}:${mm}` : x);
  const q = { kind: '', title: '', date: '', due: '', start: '', end: '', remind: null, repeat: null, days: [], duration: 0, priority: 2, important: false, cat: 'other', type: 'activity', found: [] };
  const explicitTask = new RegExp(`${W}(задач[а-я]*|todo)${E}\\s*:?`, 'iu');
  const isTask = explicitTask.test(s) || new RegExp(`${W}(сделать|купить|оплатить|заплатить|отправить|написать|подготовить|закончить|сдать|дедлайн|срок)${E}`, 'iu').test(s);
  s = s.replace(explicitTask, ' ');
  s = hourSpan(partOfDay(s));
  const soon = fromNow(s, now); if (soon) s = soon.strip;
  const rem = findRemind(s); if (rem) { q.remind = rem.self ? [0] : rem.remind.length ? rem.remind : null; s = rem.strip; q.found.push('напоминание'); }
  const rep = parseRepeat(s) || dayList(s); if (rep) { s = rep.strip; q.found.push('повтор'); }
  // «до пятницы», «к 20 декабря» — срок задачи, а не время дела.
  // Срок — только «до/к» перед датой или днём недели; «до 19:30» — это конец времени, «до встречи» — слова.
  const dueWord = new RegExp(`${W}(?:до|к)\\s+(?:${DAY_ANY}|(?:завтра|послезавтра)${E}|\\d{1,2}(?:\\.\\d{1,2}(?![\\d:])|\\s+(?:январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)))|${W}(?:срок|дедлайн)${E}`, 'iu').test(s);
  const rel = findRelDate(s, base); if (rel) { q.date = rel.date; s = rel.strip; }
  if (!q.date) { const d = findDate(s); if (d) { q.date = d.date; s = d.strip; } }
  if (soon) q.date = q.date || soon.date;
  // Предлог перед временем («в 18:00», «к 9:00») к названию не относится.
  s = s.replace(new RegExp(`${W}(?:в|во|к)\\s+(?=\\d{1,2}:\\d{2})`, 'iu'), ' ');
  const tm = findTime(s); if (tm) { q.start = tm.start; q.end = tm.end; s = tm.strip.replace(new RegExp(`${W}(?:с|со)(?=\\s{2,}|\\s*$)`, 'iu'), ' '); }
  // Длительность словами: «на час», «на полчаса», «на полтора часа», «на два часа».
  const wd = new RegExp(`${W}на\\s+(полчаса|полтора\\s+часа|час|(один|одну|два|две|три|четыре|пять)\\s+час[а-я]*)${E}`, 'iu').exec(s);
  if (wd) { const w = wd[1].toLowerCase(); q.duration = w === 'полчаса' ? 30 : /^полтора/.test(w) ? 90 : w === 'час' ? 60 : 60 * NUMW[wd[2].toLowerCase()]; s = s.replace(wd[0], ' '); }
  const dur = q.duration ? 0 : durationOf(s); if (dur >= 5 && dur <= 600) { q.duration = dur; s = s.replace(/\(?\s*(?:на\s+)?\d+(?:[.,]\d+)?\s*(ч|час[а-я]*|h|hours?|мин[а-я]*|min|m)(?![\p{L}])\.?\)?/iu, ' '); }
  // Дело со временем начала и длительностью, но без конца: конец = начало + длительность.
  if (q.start && !q.end && q.duration) { const e = (+q.start.slice(0, 2) * 60 + +q.start.slice(3) + q.duration) % 1440; q.end = pad(Math.floor(e / 60)) + ':' + pad(e % 60); }
  q.priority = priorityOf(s); q.important = /важн|срочн|!!/i.test(s);
  q.unsure = leftover(s) || (rel && rel.byWeekday && q.date === key(base) ? 'Сегодня как раз этот день недели — проверьте дату.' : '');
  if (rep && rep.two) q.unsure = q.unsure || 'Каждую неделю по этим дням? Проверьте.';
  if (q.date && !soon && q.start === '00:00' && /12\s+ночи|двенадцать\s+ночи/i.test(text)) q.unsure = q.unsure || '12 ночи — начало суток: проверьте, тот ли день.';
  // Просили напомнить, а время не названо или не понято — нельзя молча сохранить без напоминания.
  if (rem && !q.start) { q.remind = null; q.unsure = q.unsure || 'Не понял, когда напомнить.'; }
  q.title = tidy(s.replace(new RegExp(`${W}(?:в|во|на|к|до|с)\\s*$`, 'iu'), ' ')).replace(/^\p{Ll}/u, c => c.toUpperCase());
  q.cat = guessCat(q.title); q.type = guessType(q.title);

  // Повтор: «каждую неделю» — в день даты (или сегодня), «каждый месяц» — в число даты.
  if (rep) {
    const ref = q.date ? parseKey(q.date) : base;
    if ((rep.weekly || rep.monthly) && !q.date) q.unsure = q.unsure || 'День повтора не назван — проверьте.';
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
    const late = m <= now.getHours() * 60 + now.getMinutes();
    q.date = key(addDays(base, late ? 1 : 0));
    if (late) q.unsure = q.unsure || 'Сегодня это время уже прошло — предлагаю завтра.';
  }
  // День без времени — план на этот день. Срок — только когда его назвали: «до пятницы», «срок завтра» (и у повторов: от него считается следующий раз).
  if (q.kind === 'task' && q.date && (dueWord || (q.repeat && !q.start))) { q.due = q.date; }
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
