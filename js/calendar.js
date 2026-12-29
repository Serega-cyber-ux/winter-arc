// Экспорт в календарь телефона: файл .ics (iCalendar, RFC 5545) с регулярными делами, разовыми делами
// и запланированными задачами. Напоминания становятся будильниками календаря (VALARM),
// поэтому срабатывают на телефоне даже при закрытом приложении.
// Время записывается «плавающим» (без часового пояса): календарь показывает его в местном времени устройства.
import { key, parseKey, today, addDays, mins, pad, normRemind } from './util.js';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const text = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const dDate = k => k.replace(/-/g, '');
const dTime = (k, t) => dDate(k) + 'T' + t.replace(':', '').padStart(4, '0') + '00';
const utcStamp = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';

// День и время через n минут после (k, t): учитывает переход через полночь.
export function shift(k, t, n) {
  const d = parseKey(k), x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins(t) + n);
  return [key(x), pad(x.getHours()) + ':' + pad(x.getMinutes())];
}

// Длинные строки переносятся по 75 байт (UTF-8): кириллица занимает 2 байта на букву.
export function fold(line) {
  const enc = new TextEncoder(); let out = '', cur = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length, lim = out ? 74 : 75; // у строки-продолжения первый байт — пробел
    if (n + b > lim) { out += (out ? '\r\n ' : '') + cur; cur = ''; n = 0; }
    cur += ch; n += b;
  }
  return out ? out + '\r\n ' + cur : cur;
}

// Одно или несколько напоминаний календаря (VALARM) — по одному на каждое «за сколько минут».
function alarm(m, title) {
  return (normRemind(m) || []).flatMap(n => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + text(title), 'TRIGGER:' + (n ? '-PT' + n + 'M' : 'PT0M'), 'END:VALARM']);
}
function timed(k, start, end, durMin) {
  if (!start) { const [k2] = shift(k, '00:00', 1440); return ['DTSTART;VALUE=DATE:' + dDate(k), 'DTEND;VALUE=DATE:' + dDate(k2)]; }
  let n = durMin;
  if (n == null) n = end ? (mins(end) - mins(start) + 1440) % 1440 || 30 : 30; // конец раньше начала — через полночь
  const [k2, t2] = shift(k, start, n);
  return ['DTSTART:' + dTime(k, start), 'DTEND:' + dTime(k2, t2)];
}

// cfg — конфигурация, opts.only — только дела с напоминаниями, opts.now — для тестов.
export function buildICS(cfg, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date(), t0 = opts.now ? key(new Date(opts.now)) : key(today());
  const only = !!opts.only, stamp = utcStamp(now), catName = id => (cfg.categories.find(c => c.id === id) || {}).name || '';
  const want = x => !only || (normRemind(x.remind) !== null && (x.start || (x.plan && x.plan.start)));
  const ev = [];
  const push = (uid, title, when, extra, remind) => ev.push(['BEGIN:VEVENT', 'UID:' + uid + '@winter-arc', 'DTSTAMP:' + stamp, 'SUMMARY:' + text(title), ...when, ...extra, ...alarm(remind, title), 'END:VEVENT']);
  let n = 0;
  // opts.feat — какие функции включены: убранные разделы в файл не попадают.
  const F = opts.feat || {}, off = id => F[id] === false;

  // Дни отпуска, в которые дело убрано.
  const cut = x => (cfg.trips || []).filter(t => t.off.includes(x.id)).flatMap(t => { const L = []; for (let d = parseKey(t.from); key(d) <= t.to; d = addDays(d, 1)) if (x.days.includes(d.getDay())) L.push(key(d)); return L; });
  if (!off('schedule')) cfg.schedule.forEach(x => {
    if (!want(x) || !x.days.length) return;
    // первое повторение — не раньше сегодняшнего дня и даты «действует с»
    let d = parseKey(x.from && x.from > t0 ? x.from : t0), first = '';
    for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (x.days.includes(d.getDay())) { first = key(d); break; }
    if (!first || (x.until && first > x.until)) return;
    const rule = 'RRULE:FREQ=WEEKLY;BYDAY=' + [...x.days].sort().map(w => BYDAY[w]).join(',') + (x.until ? ';UNTIL=' + dDate(x.until) + 'T235959' : '');
    // Дни, когда дело не стоит (день заменили шаблоном), — исключения повторения.
    const ex = [...new Set([...(x.skip || []), ...cut(x)])].filter(k => k >= first).map(k => x.start ? 'EXDATE:' + dTime(k, x.start) : 'EXDATE;VALUE=DATE:' + dDate(k));
    push(x.id, x.title, timed(first, x.start, x.end), [rule, ...ex, ...(x.note ? ['DESCRIPTION:' + text(x.note)] : []), ...(catName(x.cat) ? ['CATEGORIES:' + text(catName(x.cat))] : [])], x.start ? x.remind : null); n++;
  });
  if (!off('schedule')) cfg.events.forEach(x => {
    if (!want(x) || x.date < t0) return;
    push(x.id, x.title, timed(x.date, x.start, x.end), [...(x.note ? ['DESCRIPTION:' + text(x.note)] : []), ...(catName(x.cat) ? ['CATEGORIES:' + text(catName(x.cat))] : [])], x.start ? x.remind : null); n++;
  });
  if (!off('tasks')) cfg.tasks.forEach(x => {
    if (x.done || !x.plan || !x.plan.date || x.plan.date < t0 || !want(x)) return;
    push(x.id, x.title, timed(x.plan.date, x.plan.start, '', x.plan.start ? x.duration : null), ['DESCRIPTION:' + text('Задача WINTER ARC')], x.plan.start ? x.remind : null); n++;
  });
  // Привычки с временем напоминания — короткое повторяющееся событие со звонком в начале.
  if (!off('habits')) (cfg.habits || []).forEach(h => {
    if (!h.remindAt || !h.days.length) return;
    // На паузе: событие начнётся после неё, а без даты возврата — не попадёт вовсе.
    const ps = (h.ps || []).find(p => t0 >= p.from && (!p.to || t0 <= p.to)); if (ps && !ps.to) return;
    let d = ps ? addDays(parseKey(ps.to), 1) : parseKey(t0), first = '';
    for (let i = 0; i < 7; i++, d = addDays(d, 1)) if (h.days.includes(d.getDay())) { first = key(d); break; }
    push('habit-' + h.id, 'Пора: ' + h.title, timed(first, h.remindAt, '', 15), ['RRULE:FREQ=WEEKLY;BYDAY=' + [...h.days].sort().map(w => BYDAY[w]).join(','), ...cut(h).filter(k => k >= first).map(k => 'EXDATE:' + dTime(k, h.remindAt)), 'DESCRIPTION:' + text('Привычка WINTER ARC')], [0]); n++;
  });

  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WINTER ARC//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + text('WINTER ARC'), ...ev.flat(), 'END:VCALENDAR'];
  return { text: lines.map(fold).join('\r\n') + '\r\n', count: n };
}
