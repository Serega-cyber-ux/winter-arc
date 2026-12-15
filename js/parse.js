// Персонализация: чтение файлов (TXT, MD, CSV, JSON, ICS, DOCX, PDF) и извлечение из текста
// расписания, целей, привычек, задач, приоритетов, правил дня и описания стиля.
// Разбор — по явным правилам (дни недели, время, заголовки разделов). Чего нет в файле, мы не придумываем:
// всё найденное показывается в предпросмотре, где пользователь исправляет и подтверждает.
import { readFileText, readFileBuffer, isKey, isTime, key, pad, today, uid, mins } from './util.js';
import { readBackup } from './store.js';
import { analyzeStyle } from './themes.js';

/* ---------- чтение файлов ---------- */
export async function readAnyFile(file) {
  const name = file.name || 'файл', ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'docx') return { name, kind: 'DOCX', text: await docxText(await readFileBuffer(file)) };
  if (ext === 'pdf') return { name, kind: 'PDF', text: await pdfText(await readFileBuffer(file)) };
  if (['doc', 'xls', 'xlsx', 'ppt', 'pptx', 'pages', 'odt'].includes(ext)) throw new Error(`«${name}»: этот формат не читается напрямую. Сохраните файл как DOCX, PDF или TXT.`);
  const text = await readFileText(file);
  if (ext === 'ics' || /BEGIN:VCALENDAR/i.test(text)) return { name, kind: 'Календарь .ics', text };
  if (ext === 'json' || /^\s*[{[]/.test(text)) return { name, kind: 'JSON', text };
  if (ext === 'csv') return { name, kind: 'CSV', text: text.split(/\r?\n/).map(l => l.split(/[;,\t]/).map(x => x.replace(/^"|"$/g, '').trim()).filter(Boolean).join(' ')).join('\n') };
  return { name, kind: ext === 'md' ? 'Markdown' : 'Текст', text };
}

// DOCX — это zip-архив; читаем word/document.xml встроенным распаковщиком браузера.
async function docxText(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('DOCX повреждён.');
  let p = v.getUint32(eocd + 16, true); const n = v.getUint16(eocd + 10, true); const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const fname = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    if (fname === 'word/document.xml') {
      const lnl = v.getUint16(off + 26, true), lel = v.getUint16(off + 28, true), data = u8.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
      let xml;
      if (method === 0) xml = dec.decode(data);
      else if (method === 8 && 'DecompressionStream' in window) xml = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      else throw new Error('Браузер не умеет распаковывать DOCX. Сохраните файл как TXT или PDF.');
      return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br[^>]*\/>/g, '\n').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('В DOCX не найден текст документа.');
}

// PDF — через pdf.js 4.10.38, который лежит в самом репозитории (vendor/pdfjs): без внешних CDN,
// загружается только при первом PDF и затем доступен офлайн.
async function pdfText(buf) {
  let lib;
  try { lib = await import('../vendor/pdfjs/pdf.min.mjs'); }
  catch (e) { throw new Error('Не удалось загрузить модуль чтения PDF. Обновите страницу или сохраните файл как TXT.'); }
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await lib.getDocument({ data: new Uint8Array(buf) }).promise; let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const tc = await (await doc.getPage(i)).getTextContent(); let line = '';
    tc.items.forEach(it => { line += it.str; if (it.hasEOL) { out += line + '\n'; line = ''; } else line += ' '; });
    out += line + '\n';
  }
  if (!out.trim()) throw new Error('В PDF нет текста (возможно, это скан). Сохраните его как текст или опишите расписание в TXT.');
  return out;
}

/* ---------- словари ---------- */
const L = '\\p{L}';
const DAYDEF = [[1, 'понедельник[а-я]*|пн|пон|понеділ[а-я]*|mon(?:day)?'], [2, 'вторник[а-я]*|вт|вівтор[а-я]*|tue(?:sday)?'], [3, 'сред[а-я]*|ср|серед[а-я]*|wed(?:nesday)?'], [4, 'четверг[а-я]*|чт|четвер[а-я]*|thu(?:rsday)?'], [5, 'пятниц[а-я]*|пт|пʼятниц[а-я]*|п\'ятниц[а-я]*|fri(?:day)?'], [6, 'суббот[а-я]*|сб|субот[а-я]*|sat(?:urday)?'], [0, 'воскресень[а-я]*|вс|вскр|неділ[а-я]*|нд|sun(?:day)?']];
const DAY_ALT = DAYDEF.map(d => d[1]).join('|');
const dayOf = w => { for (const [n, re] of DAYDEF) if (new RegExp('^(?:' + re + ')$', 'iu').test(w)) return n; return -1; };
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

const CAT_RULES = [
  ['personal', /семь|друз|свидан|звонок|мам[аеу]|пап[аеу]|хобби|уход за|косметолог|маникюр/],
  ['work', /работ|офис|смен[аы]|совещ|встреч|проект|клиент|созвон|team|робот/],
  ['study', /уч[её]б|пар[аы](?![а-яё])|лекци|курс|урок|экзамен|школ|универ|институт|колледж|английск|язык|python|программир|домашк|навчан/],
  ['sport', /спорт|трениров|зал(?![а-яё])|зале(?![а-яё])|бег(?![а-яё])|пробежк|йог|плаван|бассейн|футбол|баскет|карате|бокс|танц|фитнес|растяжк|велосип|зарядк/],
  ['health', /врач|стомат|лекар|здоров|витамин|таблет|массаж|терапевт|анализ|клиник|офтальм|лікар/],
  ['growth', /чтени|книг|медитац|саморазв|дневник|планирован|рефлекс|разбор недел|обучени/],
  ['home', /уборк|стирк|готовк|приготов|продукт|быт|по дому/],
  ['rest', /отдых|сон(?![а-яё])|отбой|спать|прогулк|кино|сериал|игр[ыа]|релакс/]
];
const BUSY = /работ|офис|смен[аы]|уч[её]б|пар[аы](?![а-яё])|лекци|школ|универ|институт|колледж|занят|совещ|дорог[аи]|поездк|team|робот/;
const REST = /отдых|сон(?![а-яё])|отбой|спать|обед|ужин|завтрак|прогулк|перерыв|релакс/;
export function guessCat(t) { const s = String(t).toLowerCase(); for (const [c, re] of CAT_RULES) if (re.test(s)) return c; return 'other'; }
export function guessType(t) { const s = String(t).toLowerCase(); return BUSY.test(s) ? 'busy' : REST.test(s) ? 'rest' : 'activity'; }

const SECTIONS = [
  ['style', /^(?:мой |желаемый |предпочитаемый )?(?:стиль|оформлен|дизайн|тема|внешний вид|візуал|style|theme|design)/],
  ['goals', /^(?:мои |личные |главные )?(?:цел[иья]|ціл|goals?|мечт)/],
  ['habits', /^(?:мои )?(?:привычк|звичк|habits?|ритуал)/],
  ['priorities', /^(?:мои |главные )?(?:приоритет|пріоритет|priorit|фокус)/],
  ['rules', /^(?:мои )?(?:правил|принцип|распорядок|rules?|организаци)/],
  ['tasks', /^(?:мои |текущие )?(?:задачи|задания|дела|справи|to-?do|tasks?|список дел)/],
  ['notes', /^(?:дополнительн|инструкц|примечан|заметк|notes?|інструкц|важно)/],
  ['schedule', /^(?:моё |мое |недельное |рабочее )?(?:расписан|розклад|schedule|график|неделя|тиждень)/]
];

/* ---------- распознавание дней, времени, дат ---------- */
function findDays(s) {
  const low = s.toLowerCase(); const set = new Set(); let strip = s;
  const all = /(каждый день|ежедневно|щодня|every ?day|daily|всю неделю|без выходных)/iu;
  if (all.test(low)) { ORDER.forEach(d => set.add(d)); strip = strip.replace(all, ' '); }
  const wk = /(по будн[а-я]*|в будни|будни|будн[іи]|weekdays)/iu;
  if (wk.test(low)) { [1, 2, 3, 4, 5].forEach(d => set.add(d)); strip = strip.replace(wk, ' '); }
  const we = /(по выходн[а-я]*|в выходные|выходные|вихідн[а-я]*|weekends?)/iu;
  if (we.test(low)) { [6, 0].forEach(d => set.add(d)); strip = strip.replace(we, ' '); }
  const rng = new RegExp(`(?<![${L}])(?:с\\s+|з\\s+)?(${DAY_ALT})\\.?\\s*(?:[-–—]|по|до)\\s*(${DAY_ALT})\\.?(?![${L}])`, 'giu');
  strip = strip.replace(rng, (m, a, b) => { let i = ORDER.indexOf(dayOf(a)), j = ORDER.indexOf(dayOf(b)); if (i < 0 || j < 0) return m; for (let k = 0; k < 7; k++) { set.add(ORDER[(i + k) % 7]); if ((i + k) % 7 === j) break; } return ' '; });
  const one = new RegExp(`(?<![${L}])(${DAY_ALT})\\.?(?![${L}])`, 'giu');
  strip = strip.replace(one, (m, a) => { const d = dayOf(a); if (d < 0) return m; set.add(d); return ' '; });
  return { days: [...set], strip };
}
const okT = (h, m) => +h < 24 && +m < 60;
function findTime(s) {
  let r = /(?<!\d)(\d{1,2})[:.](\d{2})\s*(?:[-–—]|до|to)\s*(\d{1,2})[:.](\d{2})(?!\d)/i.exec(s);
  if (r && okT(r[1], r[2]) && okT(r[3], r[4])) return { start: pad(+r[1]) + ':' + r[2], end: pad(+r[3]) + ':' + r[4], strip: s.replace(r[0], ' ') };
  r = new RegExp(`(?<![${L}])(?:с|з|from)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(?:до|по|to)\\s*(\\d{1,2})(?::(\\d{2}))?(?!\\d)`, 'iu').exec(s);
  if (r && okT(r[1], r[2] || 0) && okT(r[3], r[4] || 0)) return { start: pad(+r[1]) + ':' + (r[2] || '00'), end: pad(+r[3]) + ':' + (r[4] || '00'), strip: s.replace(r[0], ' ') };
  r = /(?<![\d.])(\d{1,2}):(\d{2})(?![\d])/.exec(s);
  if (r && okT(r[1], r[2])) return { start: pad(+r[1]) + ':' + r[2], end: '', strip: s.replace(r[0], ' ') };
  r = new RegExp(`(?<![${L}\\d])в\\s+(\\d{1,2})(?:\\s*(утра|дня|вечера|ночи|ч|час))(?![${L}])`, 'iu').exec(s);
  if (r) { let h = +r[1]; if (/дня|вечера/.test(r[2]) && h < 12) h += 12; if (h < 24) return { start: pad(h) + ':00', end: '', strip: s.replace(r[0], ' ') }; }
  return null;
}
function nearestYear(m, d) { const t = today(); let y = t.getFullYear(); const dt = new Date(y, m, d); if ((t - dt) / 864e5 > 45) y++; return y; }
function findDate(s) {
  let r = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(s);
  if (r) return { date: `${r[1]}-${r[2]}-${r[3]}`, strip: s.replace(r[0], ' ') };
  r = /(?<![\d:])(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?![\d:])/.exec(s);
  if (r && +r[1] >= 1 && +r[1] <= 31 && +r[2] >= 1 && +r[2] <= 12) { const y = r[3] ? (r[3].length === 2 ? 2000 + +r[3] : +r[3]) : nearestYear(+r[2] - 1, +r[1]); return { date: `${y}-${pad(+r[2])}-${pad(+r[1])}`, strip: s.replace(r[0], ' ') }; }
  r = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${MONTHS.join('|')})[а-я]*(?:\\s+(\\d{4}))?`, 'iu').exec(s);
  if (r) { const m = MONTHS.findIndex(x => new RegExp('^' + x, 'i').test(r[2])); const y = r[3] ? +r[3] : nearestYear(m, +r[1]); return { date: `${y}-${pad(m + 1)}-${pad(+r[1])}`, strip: s.replace(r[0], ' ') }; }
  return null;
}
const cleanTitle = s => s.replace(/^\s*(?:[-*•–—·▪●○◦>]+|\d{1,2}[.)]|\[[ xх]?\])\s*/iu, '').replace(/\s*[—–:|,;]\s*$/u, '').replace(/^[\s—–:|,;-]+/u, '').replace(/\s{2,}/g, ' ').trim();
const bullet = s => cleanTitle(s);
function priorityOf(s) { const l = s.toLowerCase(); return /высок|важн|главн|срочн|критич|!!/.test(l) ? 1 : /низк|не срочн|по возможност|если будет время/.test(l) ? 3 : 2; }
const DUR = /\(?\s*(\d+(?:[.,]\d+)?)\s*(ч|час[а-я]*|h|hours?|мин[а-я]*|min|m)(?![\p{L}])\.?\)?/iu;
function durationOf(s) { const r = DUR.exec(s); if (!r) return 0; const n = parseFloat(r[1].replace(',', '.')); return /^(ч|час|h)/i.test(r[2]) ? Math.round(n * 60) : Math.round(n); }
// Убирает из названия служебные пометки: приоритет, «до»/«к» перед вырезанной датой.
const tidy = s => cleanTitle(s.replace(/\(\s*(?:высок[а-я]*|средн[а-я]*|низк[а-я]*|важно|срочно)[^)]*\)/giu, ' ').replace(/(?<![\p{L}])(?:важно|срочно|высокий приоритет|низкий приоритет)(?![\p{L}])/giu, ' ').replace(/(?<![\p{L}])(?:до|к)\s*(?=$|[(,;])/giu, ' ').replace(/\(\s*\)/g, ' '));

/* ---------- черновик конфигурации ---------- */
export function emptyDraft() { return { sources: [], schedule: [], goals: [], habits: [], tasks: [], priorities: [], rules: [], notes: '', style: { text: '', preset: '', overrides: {}, found: [] }, settings: {}, name: '', categories: [], log: {}, unknown: [] }; }

// Разбор обычного текста по строкам.
export function parseText(text, d = emptyDraft()) {
  let section = 'auto', ctxDays = [], inlineSec = false;
  const lines = String(text).replace(/\r/g, '').split('\n');
  for (let raw of lines) {
    let line = raw.replace(/\t/g, ' ').trim();
    if (!line) { if (inlineSec) { section = 'auto'; inlineSec = false; } continue; }
    const head = line.replace(/^#+\s*/, '').replace(/[*_]/g, '').trim(), low = head.toLowerCase();
    // заголовок раздела (с возможным текстом после двоеточия)
    const sec = SECTIONS.find(([, re]) => re.test(low));
    if (sec && head.length < 70 && !findTime(head)) {
      section = sec[0]; ctxDays = [];
      const after = head.includes(':') ? head.slice(head.indexOf(':') + 1).trim() : '';
      inlineSec = !!after; if (!after) continue; line = after;
    }
    const nm = /^(?:имя|меня зовут|мо[её] имя|name)\s*[:—-]?\s*([\p{L}-]{2,30})/iu.exec(head);
    if (nm) { d.name = nm[1]; continue; }
    if (section === 'style') { d.style.text += (d.style.text ? '\n' : '') + bullet(line); continue; }
    if (section === 'notes') { d.notes += (d.notes ? '\n' : '') + bullet(line); continue; }
    if (section === 'priorities') { const t = bullet(line); if (t) d.priorities.push({ text: t, include: true }); continue; }
    if (section === 'rules') { const t = bullet(line); if (t) { d.rules.push({ text: t, include: true }); ruleLimits(t, d); } continue; }
    if (section === 'goals') { const t0 = bullet(line); if (!t0) continue; const dt = findDate(t0); const low2 = t0.toLowerCase(); d.goals.push({ title: tidy(dt ? dt.strip : t0), horizon: /недел/.test(low2) ? 'week' : /сезон|год|зим|лет/.test(low2) ? 'season' : 'month', priority: priorityOf(t0), due: dt ? dt.date : '', cat: guessCat(t0), include: true }); continue; }
    if (section === 'tasks') { const t0 = bullet(line); if (!t0) continue; const dt = findDate(t0); let t = dt ? dt.strip : t0; const du = durationOf(t); t = t.replace(new RegExp(DUR.source, 'giu'), ' '); d.tasks.push({ title: tidy(t), priority: priorityOf(t0), due: dt ? dt.date : '', duration: du || 30, cat: guessCat(t0), include: true }); continue; }
    if (section === 'habits') { const t0 = bullet(line); if (!t0) continue; const f = findDays(t0); const tm = findTime(f.strip); const title = cleanTitle((tm ? tm.strip : f.strip)); if (tm) { d.schedule.push(schedItem(title, f.days.length ? f.days : [0, 1, 2, 3, 4, 5, 6], tm, '')); continue; } d.habits.push({ title, days: f.days.length ? f.days : [0, 1, 2, 3, 4, 5, 6], cat: guessCat(title), include: true }); continue; }
    // расписание (раздел «расписание» или любой текст без раздела)
    const f = findDays(line), tm = findTime(f.strip);
    if (!tm) {
      if (f.days.length && cleanTitle(f.strip).length < 3) { ctxDays = f.days; continue; } // строка-заголовок дня
      const dt0 = findDate(line);
      if (dt0 && cleanTitle(dt0.strip).length < 3) { ctxDays = []; d._ctxDate = dt0.date; continue; }
      if (section === 'schedule' && f.days.length) { const t = cleanTitle(f.strip); if (t) d.schedule.push(schedItem(t, f.days, { start: '', end: '' }, '')); continue; }
      if (/^цель\s*[:—-]/i.test(head)) { d.goals.push({ title: cleanTitle(head.replace(/^цель\s*[:—-]/i, '')), horizon: 'month', priority: 2, due: '', cat: 'other', include: true }); continue; }
      if (/^(стиль|оформление|тема)\s*[:—-]/i.test(head)) { d.style.text += (d.style.text ? '\n' : '') + head.replace(/^[^:—-]+[:—-]/, '').trim(); continue; }
      d.unknown.push(line); continue;
    }
    let rest = tm.strip, date = '';
    const dt = findDate(rest); if (dt) { date = dt.date; rest = dt.strip; }
    let days = f.days.length ? f.days : ctxDays;
    if (!date && !days.length && d._ctxDate) date = d._ctxDate;
    const title = cleanTitle(rest);
    if (!title) { d.unknown.push(line); continue; }
    d.schedule.push(schedItem(title, date ? [] : days, tm, date));
  }
  delete d._ctxDate;
  return d;
}
function schedItem(title, days, tm, date) {
  const it = { title, days: [...new Set(days)], start: tm.start || '', end: tm.end || '', date: date || '', type: guessType(title), cat: guessCat(title), include: true, warn: '' };
  if (!it.date && !it.days.length) it.warn = 'не указан день — выберите';
  if (it.start && it.end && mins(it.end) === mins(it.start)) it.warn = 'конец совпадает с началом — проверьте';
  else if (it.start && it.end && mins(it.end) < mins(it.start)) it.warn = 'через полночь — проверьте, что так и задумано';
  return it;
}
// Временные ограничения из правил дня.
function ruleLimits(t, d) {
  const s = t.toLowerCase(); let r;
  if ((r = /(?:не (?:планир|став)[а-я]*|ничего не|отбой|заканчивать)[^\d]*(?:после|позже|в)\s*(\d{1,2})[:.](\d{2})/.exec(s)) && okT(r[1], r[2])) d.settings.dayEnd = pad(+r[1]) + ':' + r[2];
  if ((r = /(?:не раньше|начинать|день начина[а-я]*|подъ[её]м)[^\d]*(\d{1,2})[:.](\d{2})/.exec(s)) && okT(r[1], r[2])) d.settings.dayStart = pad(+r[1]) + ':' + r[2];
  if ((r = /(?:не больше|максимум|не более)\s*(\d{1,2})\s*(?:ч|час)[а-я]*[^.]*задач|задач[^.]*(?:не больше|максимум|не более)\s*(\d{1,2})\s*(?:ч|час)/.exec(s))) d.settings.maxTaskHours = +(r[1] || r[2]);
  if ((r = /(?:перерыв|запас|буфер)[а-я]*[^\d]*(\d{1,3})\s*мин/.exec(s))) d.settings.bufferMin = +r[1];
  if ((r = /перегруж[а-я]*[^\d]*(\d{1,2})\s*(?:ч|час)/.exec(s))) d.settings.overloadHours = +r[1];
}

/* ---------- календарь .ics ---------- */
function icsDate(v) { const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/.exec(v || ''); if (!m) return null; if (!m[4]) return { d: new Date(+m[1], +m[2] - 1, +m[3]), allday: true }; return { d: m[6] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), allday: false }; }
export function parseICS(txt, d = emptyDraft()) {
  const lines = txt.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), ev = [], BD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }; let c = null;
  const un = v => String(v || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim(), hm = x => pad(x.getHours()) + ':' + pad(x.getMinutes());
  lines.forEach(l => { if (/^BEGIN:VEVENT/i.test(l)) { c = {}; return; } if (/^END:VEVENT/i.test(l)) { if (c && c.DTSTART && !/CANCELLED/i.test(c.STATUS || '')) ev.push(c); c = null; return; } if (!c) return; const i = l.indexOf(':'); if (i < 0) return; const n = l.slice(0, i).split(';')[0].toUpperCase(); if (!(n in c)) c[n] = l.slice(i + 1); });
  ev.forEach(e => {
    const a = icsDate(e.DTSTART); if (!a) return; const b = e.DTEND ? icsDate(e.DTEND) : null, t = un(e.SUMMARY) || 'Без названия';
    const tm = { start: a.allday ? '' : hm(a.d), end: a.allday || !b || b.allday ? '' : hm(b.d) };
    const rr = e.RRULE || '', fq = /FREQ=(\w+)/.exec(rr);
    if (fq && (fq[1] === 'WEEKLY' || fq[1] === 'DAILY')) {
      const bd = /BYDAY=([^;]+)/.exec(rr), u = /UNTIL=(\d{8})/.exec(rr);
      const days = fq[1] === 'DAILY' ? [0, 1, 2, 3, 4, 5, 6] : bd ? bd[1].split(',').map(x => BD[x.replace(/[^A-Z]/g, '')]).filter(x => x != null) : [a.d.getDay()];
      const it = schedItem(t, days, tm, ''); it.from = key(a.d); if (u) { const ud = icsDate(u[1]); it.until = key(ud.d); } it.note = un(e.LOCATION); d.schedule.push(it);
    } else { const it = schedItem(t, [], tm, key(a.d)); it.note = un(e.LOCATION); d.schedule.push(it); }
  });
  return d;
}

/* ---------- JSON: копия «Мій план», копия старого Winter Arc, произвольный JSON ---------- */
const OLD_CAT = { D: 'Дисциплина', E: 'Образование', F: 'Финансы', T: 'TikTok', P: 'Физическая форма', A: 'Внешность', S: 'Социум', W: 'Работа', C: 'Свои привычки', H: 'Здоровье', O: 'Другое', M: 'Личное', N: 'Танцы' };
const PLANNER_CAT = { dance: 'sport', work: 'work', health: 'health', beauty: 'personal', me: 'personal', other: 'other' };
function catByName(name, d) {
  const n = String(name || '').trim(); if (!n) return 'other';
  const g = guessCat(n); if (g !== 'other') return g;
  let c = d.categories.find(x => x.name.toLowerCase() === n.toLowerCase());
  if (!c) { const pal = ['#E8C35A', '#5CC8E8', '#B98CF5', '#F08A5D', '#5ED6A6', '#F2637E', '#7C9CF5']; c = { id: 'x_' + uid(''), name: n.slice(0, 30), color: pal[d.categories.length % pal.length] }; d.categories.push(c); }
  return c.id;
}
const unpadKey = k => { const p = String(k).split('-'); return p.length === 3 ? `${p[0]}-${pad(+p[1])}-${pad(+p[2])}` : null; };

export function parseJSON(o, d = emptyDraft()) {
  if (o && Array.isArray(o.ev)) { // «Мій план»
    const names = {}; (o.cats || []).forEach(c => { if (c && c.id) names[c.id] = c.n; });
    o.ev.forEach(e => {
      if (!e || !e.t) return;
      const cat = PLANNER_CAT[e.cat] || catByName(names[e.cat] || '', d);
      const it = schedItem(String(e.t), e.rep ? e.days || [] : [], { start: e.s || '', end: e.f || '' }, e.rep ? '' : e.date || '');
      it.id = String(e.id || uid('s')); it.cat = cat; it.type = e.cnt === false ? 'busy' : it.type === 'busy' ? 'activity' : it.type; if (e.rep) { it.from = e.from || ''; it.until = e.until || ''; } it.note = e.note || '';
      d.schedule.push(it);
    });
    Object.keys(o.st || {}).forEach(k => { const i = k.lastIndexOf('@'), id = k.slice(0, i), dk = k.slice(i + 1), v = o.st[k]; if (isKey(dk) && (v === 1 || v === 2)) ((d.log[dk] = d.log[dk] || { s: {}, h: {} }).s[id] = v); });
    d.sources[d.sources.length - 1] && (d.sources[d.sources.length - 1].kind = 'Копия «Мій план»');
    return d;
  }
  if (o && o.days && typeof o.days === 'object' && ('custom' in o || 'pri' in o || 'goals' in o || 'work' in o || 'sched' in o)) { // старый Winter Arc
    const src = d.sources[d.sources.length - 1]; if (src) src.kind = 'Копия Winter Arc (старая версия)';
    const ids = {}, ocats = o.cats || {};
    const cname = c => OLD_CAT[c] || ocats[c] || 'Другое';
    if (o.sched && typeof o.sched === 'object') {
      const G = {};
      for (let w = 0; w < 7; w++) (o.sched[w] || []).forEach(x => {
        if (!Array.isArray(x) || !x[2]) return; const tm = String(x[0] || '').split('–'); const gk = x[1] + '|' + x[0] + '|' + x[2];
        let g = G[gk]; if (!g) { g = G[gk] = schedItem(String(x[2]), [], { start: tm[0] || '', end: tm[1] || '' }, ''); g.id = 'wa_' + String(x[1]).replace(/[^\w-]/g, '_') + '_' + Object.keys(G).length; g.cat = catByName(cname(x[3]), d); g.type = x[4] === 'f' ? 'busy' : x[4] === 'o' ? 'activity' : g.type === 'busy' ? 'activity' : g.type; g.from = x[5] || ''; g.until = x[6] || ''; d.schedule.push(g); }
        g.days.push(w); g.warn = ''; ids[x[1] + '|' + w] = g.id;
      });
      Object.keys(o.once || {}).forEach(k => { const K = unpadKey(k); (o.once[k] || []).forEach(x => { if (!Array.isArray(x) || !K) return; const tm = String(x[0] || '').split('–'); const it = schedItem(String(x[2]), [], { start: tm[0] || '', end: tm[1] || '' }, K); it.id = 'wa_o_' + uid(''); it.cat = catByName(cname(x[3]), d); if (x[4] === 'f') it.type = 'busy'; d.schedule.push(it); ids[x[1] + '@' + K] = it.id; }); });
    } else if (src) src.note = 'В этой копии нет расписания: в старой версии оно было встроено в само приложение. Загрузите расписание отдельным файлом.';
    if (o.work && Array.isArray(o.work.on) && o.work.on.length && o.work.from && o.work.to && !o.sched) { const it = schedItem('Работа', o.work.on, { start: o.work.from, end: o.work.to }, ''); it.id = 'wa_job'; it.type = 'busy'; it.cat = 'work'; d.schedule.push(it); }
    (o.custom || []).forEach(c => { if (c && c.t) { const id = 'wa_c_' + String(c.id).replace(/[^\w-]/g, '_'); d.habits.push({ id, title: String(c.t), days: [0, 1, 2, 3, 4, 5, 6], cat: guessCat(c.t), include: true }); ids['c_' + c.id] = id; } });
    const H = { 10: 'month', 11: 'month', 0: 'month', 1: 'month' };
    Object.keys(o.goals || {}).forEach(m => (o.goals[m] || []).forEach(g => { if (g && g.t) d.goals.push({ title: String(g.t), horizon: H[m] || 'month', priority: 2, due: '', cat: guessCat(g.t), progress: g.d ? 100 : 0, include: true }); }));
    Object.keys(o.pri || {}).forEach(k => { const K = unpadKey(k); (o.pri[k] || []).forEach(x => { if (x && x.t && K) d.tasks.push({ title: String(x.t), priority: 1, due: K, duration: 30, cat: 'other', plan: { date: K, start: '' }, done: x.d === 1, include: true }); }); });
    Object.keys(o.days || {}).forEach(k => { const K = unpadKey(k); if (!K) return; const w = new Date(K + 'T12:00').getDay(), src2 = o.days[k] || {};
      Object.keys(src2).forEach(i => { const v = src2[i]; const id = ids[i + '@' + K] || ids[i + '|' + w] || ids[i]; if (!id || (v !== 1 && v !== 2)) return; const lg = (d.log[K] = d.log[K] || { s: {}, h: {} }); if (id.startsWith('wa_c_')) { if (v === 1) lg.h[id] = 1; } else lg.s[id] = v; }); });
    return d;
  }
  // произвольный JSON: ищем знакомые ключи, остальное разбираем как текст
  const pick = (...names) => { for (const n of names) for (const k of Object.keys(o || {})) if (k.toLowerCase() === n) return o[k]; return undefined; };
  const asText = v => Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : x && (x.title || x.name || x.t || x.text) ? [x.day || x.days || '', x.time || x.start || '', x.end ? '–' + x.end : '', x.title || x.name || x.t || x.text].join(' ') : '').join('\n') : typeof v === 'string' ? v : '';
  const map = [['расписание', ['schedule', 'расписание', 'розклад', 'events']], ['цели', ['goals', 'цели']], ['привычки', ['habits', 'привычки']], ['приоритеты', ['priorities', 'приоритеты']], ['правила', ['rules', 'правила']], ['задачи', ['tasks', 'задачи', 'todo']], ['стиль', ['style', 'theme', 'стиль', 'оформление']], ['заметки', ['notes', 'instructions', 'заметки', 'инструкции']]];
  let txt = ''; let hit = false;
  map.forEach(([h, keys]) => { const v = pick(...keys); if (v !== undefined) { hit = true; txt += h + ':\n' + (typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).map(([a, b]) => a + ' ' + (typeof b === 'string' ? b : JSON.stringify(b))).join('\n') : asText(v)) + '\n'; } });
  if (!hit) { const all = []; (function walk(v) { if (typeof v === 'string') all.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(o); txt = all.join('\n'); }
  return parseText(txt, d);
}

/* ---------- общий вход: несколько файлов + вставленный текст ---------- */
export async function analyze(files, pastedText, styleText) {
  const d = emptyDraft(), errors = [], texts = [];
  for (const f of files) {
    try {
      const r = await readAnyFile(f);
      const src = { name: r.name, kind: r.kind, chars: r.text.length, note: '' }; d.sources.push(src);
      if (r.kind === 'Календарь .ics') { parseICS(r.text, d); continue; }
      if (r.kind === 'JSON') {
        let o; try { o = JSON.parse(r.text); } catch (e) { throw new Error(`«${r.name}»: JSON повреждён.`); }
        const bk = readBackup(r.text); if (bk) { d.backup = bk; src.kind = 'Резервная копия WINTER ARC'; continue; }
        parseJSON(o, d); texts.push(r.text.slice(0, 20000)); continue;
      }
      parseText(r.text, d); texts.push(r.text);
    } catch (e) { errors.push(e.message || String(e)); }
  }
  if (pastedText && pastedText.trim()) { d.sources.push({ name: 'Вставленный текст', kind: 'Текст', chars: pastedText.length, note: '' }); parseText(pastedText, d); texts.push(pastedText); }
  if (styleText && styleText.trim()) d.style.text += (d.style.text ? '\n' : '') + styleText.trim();
  if (d.style.text) Object.assign(d.style, analyzeStyle(d.style.text));
  d.rawText = texts.join('\n\n---\n\n');
  return { draft: d, errors };
}

export const isEmptyDraft = d => !(d.schedule.length || d.goals.length || d.habits.length || d.tasks.length || d.priorities.length || d.rules.length || d.notes || d.style.text || d.name || Object.keys(d.settings).length || Object.keys(d.log).length);
export { findDays, findTime, findDate, priorityOf, durationOf, tidy };
