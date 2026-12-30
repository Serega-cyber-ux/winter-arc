// Хранилище: конфигурации пользователя, версия формата, проверка, сохранение (localStorage + копия в IndexedDB),
// несколько конфигураций, резервные копии и восстановление. Все данные остаются только на устройстве.
import { uid, key, today, addDays, isKey, isTime, clone, normRemind, normRepeat } from './util.js';
import { sanitizeOverrides, FIRST_THEME } from './themes.js';

export const FORMAT = 'winter-arc';
export const BACKUP_FORMAT = 'winter-arc-backup';
export const VERSION = 1;
const ROOT = 'wa3:root', PFX = 'wa3:p:', UNDO = 'wa3:undo:', AIKEY = 'wa3:aikey';

// Базовые категории системы — нейтральные, без персональных данных.
export const BASE_CATS = [
  { id: 'work', name: 'Работа', color: '#7C9CF5' },
  { id: 'study', name: 'Учёба', color: '#5CC8E8' },
  { id: 'sport', name: 'Спорт', color: '#F08A5D' },
  { id: 'health', name: 'Здоровье', color: '#F2637E' },
  { id: 'growth', name: 'Саморазвитие', color: '#B98CF5' },
  { id: 'personal', name: 'Личное', color: '#5ED6A6' },
  { id: 'home', name: 'Быт', color: '#E8C35A' },
  { id: 'rest', name: 'Отдых', color: '#9AA5B1' },
  { id: 'other', name: 'Другое', color: '#C9B8DA' }
];
// Шаблоны дня по умолчанию. Пункт: [начало, конец, название, категория, тип].
const T = (start, end, title, cat, type = 'activity') => ({ title, cat, type, start, end, remind: null, important: false });
export const DEFAULT_TEMPLATES = [
  { id: 'tpl-work', name: 'Рабочий день', items: [T('07:00', '07:30', 'Зарядка', 'sport'), T('09:00', '13:00', 'Работа', 'work', 'busy'), T('13:00', '14:00', 'Обед', 'rest', 'rest'), T('14:00', '18:00', 'Работа', 'work', 'busy'), T('19:00', '20:00', 'Тренировка', 'sport'), T('22:00', '22:30', 'Чтение', 'growth')] },
  { id: 'tpl-off', name: 'Выходной', items: [T('09:00', '09:30', 'Зарядка', 'sport'), T('11:00', '13:00', 'Прогулка', 'personal'), T('15:00', '17:00', 'Свои дела', 'personal'), T('20:00', '20:30', 'План на неделю', 'growth')] },
  { id: 'tpl-vac', name: 'Отпуск', items: [T('09:00', '10:00', 'Утренняя прогулка', 'personal'), T('13:00', '14:00', 'Обед', 'rest', 'rest'), T('18:00', '19:00', 'Спорт', 'sport')] }
];
// Трекеры по умолчанию. Вес и рост показываются нейтрально — только числа и график.
export const DEFAULT_TRACKERS = [
  { id: 'weight', name: 'Вес', unit: 'кг', goal: null, dir: '', body: true, off: false },
  { id: 'height', name: 'Рост', unit: 'см', goal: null, dir: '', body: true, off: false },
  { id: 'water', name: 'Вода', unit: 'л', goal: 2, dir: 'up', body: false, off: false },
  { id: 'steps', name: 'Шаги', unit: 'шагов', goal: 8000, dir: 'up', body: false, off: false },
  { id: 'pushups', name: 'Отжимания', unit: 'раз', goal: null, dir: 'up', body: false, off: false }
];
export const TYPES = { activity: 'Отмечать', busy: 'Просто занято', rest: 'Отдых' };
export const HORIZONS = { week: 'На неделю', month: 'На месяц', season: 'На сезон' };
export const PRIORITY = { 1: 'Высокий', 2: 'Средний', 3: 'Низкий' };

// Настройки уведомлений. Пустое время — функция выключена.
export const NOTIFY = {
  defaultRemind: [],          // напоминания, которые сами ставятся в новые дела и задачи
  morning: '', evening: '',   // утренняя сводка и вечерний итог
  rescue: '',                 // «осталась одна отметка, и день засчитан» — время или пусто
  dueTime: '', dueBefore: true, // напоминания о сроках задач: время; ещё и за день до срока
  quietFrom: '', quietTo: '', // тихие часы: напоминания не приходят, кроме важных дел
  badge: true,                // число на иконке: сколько осталось сегодня — js/badge.js
  alarmSum: true,             // утренняя сводка, итог дня и обзор недели — ещё и будильником iPhone
  repeatTimes: 0, repeatEvery: 5, // повтор push-уведомления, пока не отреагируете
  tone: 'classic', volume: .8 // мелодия и громкость сигнала в открытом приложении
};
export const TONES = { classic: 'Классический', chime: 'Колокольчики', digital: 'Цифровой', soft: 'Мягкий', rise: 'Нарастающий', bell: 'Колокол', retro: 'Ретро-игра', marimba: 'Маримба' };
// Первый день пользования: самый ранний из дня создания конфигурации, дня с реальными отметками
// (дела, привычки, заметка, дневник, трекеры, фокус) и дня выполнения задачи. Дни раньше него — «нет данных»:
// они не считаются проваленными. Нужен для старых данных и резервных копий, где этого поля ещё нет.
export function useStart(c) {
  const real = d => d && (Object.keys(d.s || {}).length || Object.keys(d.h || {}).length || d.note || d.j || d.t || d.fz || (d.off && d.off !== 'none'));
  const L = [key(new Date(+c.meta.created || Date.now()))];
  const marks = Object.keys(c.log || {}).filter(k => real(c.log[k])).sort(); if (marks[0]) L.push(marks[0]);
  (c.tasks || []).forEach(t => { if (t.done && +t.doneAt > 0) L.push(key(new Date(+t.doneAt))); });
  return L.sort()[0];
}
export function emptyConfig(name = 'Мой профиль') {
  const t = today();
  return {
    format: FORMAT, version: VERSION,
    meta: { id: uid('c'), name, created: Date.now(), updated: Date.now(), lastBackup: 0 },
    profile: { name: '', tips: [] },
    theme: { preset: 'cinematic', overrides: {}, description: '' },
    settings: {
      dayStart: '07:00', dayEnd: '23:00', maxTaskHours: 3, bufferMin: 15, overloadHours: 10, alarmSound: true,
      notify: clone(NOTIFY),
      season: { start: key(t), end: key(addDays(t, 89)) }
    },
    categories: clone(BASE_CATS),
    dirs: [],                 // направления года: { id, title, goal, why, measure, mine, state, created, closed } — js/dirs.js
    months: [],               // итоги месяца: { id: 'ГГГГ-ММ', a, change, done, skip, f } — js/month.js
    trips: [],                // отпуск без части дел: { id, from, to, off, start } — js/trip.js
    audits: [],               // аудит времени: { id, date, items, give } — js/audit.js
    future: null,             // я через год: { a, made, hab } — js/year.js
    srv: null,                // адрес вашего сервера: не потеряется вместе с подключением — js/push.js
    letters: [],              // письма себе: { id, made, open, text, say, read, s } — js/year.js
    gone: [],                 // сделанное, которого уже нет в списках: { id, dir, day } — js/totals.js
    run: null,                // серия: { from: с какого дня новые правила, n: накоплено до него, ack } — js/schedule.js
    schedule: [], events: [], goals: [], habits: [], tasks: [],
    priorities: [], rules: [], notes: '',
    templates: clone(DEFAULT_TEMPLATES), // шаблоны дня
    tplUndo: null,            // последнее применение шаблона — чтобы его можно было отменить
    trackers: DEFAULT_TRACKERS.map(t => ({ ...t, off: true })), // свои трекеры чисел; значения — в log[k].t
    focus: { run: null, brk: null, work: 25, rest: 5 }, // таймер фокуса: идёт сейчас (с какого момента), перерыв, длины
    review: { day: 0, time: '19:00', last: '' },          // еженедельный обзор: день недели, время, когда был последний
    features: {},             // выключенные функции: { id: false }; всё, чего здесь нет, включено
    hist: { from: '', to: '', start: key(t) }, // start — первый день пользования; прошлые дни с from по to зафиксированы (log[k].f) — см. schedule.js
    log: {}
  };
}

/* ---------- проверка и приведение к текущей версии ---------- */
const arr = v => (Array.isArray(v) ? v : []);
const str = (v, n = 200) => String(v ?? '').slice(0, n);
const days = v => [...new Set(arr(v).map(Number).filter(d => d >= 0 && d <= 6))];
// Число в пределах [lo, hi]; 0 — допустимое значение, а не «пусто». Пустое или нечисловое — значение по умолчанию.
const tm = v => isTime(v) ? String(v).padStart(5, '0') : '';
function normNotify(n) {
  n = n && typeof n === 'object' ? n : {};
  return {
    defaultRemind: normRemind(n.defaultRemind) || [],
    morning: tm(n.morning), evening: tm(n.evening), rescue: tm(n.rescue), dueTime: tm(n.dueTime), dueBefore: n.dueBefore !== false,
    quietFrom: tm(n.quietFrom), quietTo: tm(n.quietTo), alarmSum: n.alarmSum !== false, badge: n.badge !== false,
    repeatTimes: num(n.repeatTimes, 0, 0, 5) | 0, repeatEvery: [2, 5, 10, 15].includes(+n.repeatEvery) ? +n.repeatEvery : 5,
    // Какое одно уведомление приходит каждый день. Поля нет в старых данных — тогда выбирает remind.js dailyOf.
    ...(['morning', 'evening', 'rescue', ''].includes(n.daily) ? { daily: n.daily } : {}),
    tone: TONES[n.tone] ? n.tone : 'classic', volume: num(n.volume, .8, .05, 1)
  };
}
const num = (v, def, lo, hi) => { const n = v === '' || v === null || v === undefined || typeof v === 'boolean' ? NaN : +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };

// Снимок дня (log[k].f): какие регулярные дела и привычки стояли в этот день — чтобы прошлые проценты и серии
// не менялись, когда привычку или регулярное дело добавляют, меняют или удаляют.
// s: [id, название, категория, тип, начало, конец], h: [id, название, категория].
function normFrozen(f) {
  if (!f || typeof f !== 'object') return null;
  const s = arr(f.s).filter(a => Array.isArray(a) && a[0]).slice(0, 200).map(a => [str(a[0], 60), str(a[1], 120), str(a[2], 40) || 'other', TYPES[a[3]] ? a[3] : 'activity', isTime(a[4]) ? a[4] : '', isTime(a[5]) ? a[5] : '']);
  const h = arr(f.h).filter(a => Array.isArray(a) && a[0]).slice(0, 200).map(a => [str(a[0], 60), str(a[1], 120), str(a[2], 40) || 'other']);
  return { s, h };
}

export function normalize(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Файл не похож на профиль WINTER ARC.');
  if (raw.format !== FORMAT) throw new Error('Это не профиль WINTER ARC.');
  const v = Number(raw.version) || 0;
  if (v > VERSION) throw new Error('Профиль создан в более новой версии приложения (' + v + '). Обновите страницу и попробуйте снова.');
  const c = emptyConfig();
  const m = raw.meta || {};
  c.meta = { id: str(m.id, 40) || c.meta.id, name: str(m.name, 60) || 'Конфигурация', created: +m.created || Date.now(), updated: +m.updated || Date.now(), lastBackup: +m.lastBackup || 0 };
  c.profile.name = str(raw.profile && raw.profile.name, 60);
  // Показанные подсказки и пройденный старт: ['start', 'marks'].
  c.profile.tips = arr(raw.profile && raw.profile.tips).map(x => str(x, 20)).filter(Boolean).slice(0, 30);
  // Старт: на каком шаге остановились; режим нового пользователя; показанные подсказки о функциях { id: { d: день, a: ответ } }.
  const pr = raw.profile || {};
  if (+pr.step > 0) c.profile.step = Math.min(9, Math.round(+pr.step) || 0);
  if (pr.mode === 'simple' || pr.mode === 'all') c.profile.mode = pr.mode;
  if (pr.hints && typeof pr.hints === 'object') { const h = {}; Object.keys(pr.hints).slice(0, 20).forEach(k => { const x = pr.hints[k]; if (/^[a-z0-9-]{1,40}$/.test(k) && x && isKey(x.d)) h[k] = { d: x.d, a: x.a ? 1 : 0 }; }); c.profile.hints = h; }
  // Знакомство с функциями (js/discover.js): кнопки на главной, что пробовали, какие подсказки не показывать и когда показали.
  const ds = pr.disc;
  if (ds && typeof ds === 'object') {
    const ids = a => [...new Set(arr(a).filter(x => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x)))].slice(0, 40), sn = {};
    Object.keys(ds.seen && typeof ds.seen === 'object' ? ds.seen : {}).slice(0, 40).forEach(k => { if (/^[a-z0-9-]{1,40}$/.test(k) && isKey(ds.seen[k])) sn[k] = ds.seen[k]; });
    c.profile.disc = { ...(Array.isArray(ds.pins) ? { pins: ids(ds.pins) } : {}), tried: ids(ds.tried), no: ids(ds.no), seen: sn };
  }
  // Перерыв, о котором уже спросили при возвращении (js/comeback.js).
  const bk = raw.profile && raw.profile.back;
  if (bk && typeof bk === 'object') c.profile.back = { from: isKey(bk.from) ? bk.from : '', to: isKey(bk.to) ? bk.to : '', choice: ['rest', 'sick', 'none', 'keep', 'mark'].includes(bk.choice) ? bk.choice : '', open: !!bk.open && isKey(bk.from) && isKey(bk.to), at: isKey(bk.at) ? bk.at : '', prev: isKey(bk.prev) ? bk.prev : '', skip: arr(bk.skip).map(x => str(x, 60)).filter(Boolean).slice(-200) };
  const th = raw.theme || {};
  c.theme = { preset: str(th.preset, 30) || 'cinematic', overrides: sanitizeOverrides(th.overrides), description: str(th.description, 2000) };
  const s = raw.settings || {};
  c.settings = {
    dayStart: isTime(s.dayStart) ? s.dayStart : c.settings.dayStart,
    dayEnd: isTime(s.dayEnd) ? s.dayEnd : c.settings.dayEnd,
    maxTaskHours: num(s.maxTaskHours, c.settings.maxTaskHours, 0, 16),
    bufferMin: num(s.bufferMin, c.settings.bufferMin, 0, 120),
    overloadHours: num(s.overloadHours, c.settings.overloadHours, 1, 24),
    alarmSound: s.alarmSound !== false,
    notify: normNotify(s.notify),
    season: { start: isKey(s.season && s.season.start) ? s.season.start : c.settings.season.start, end: isKey(s.season && s.season.end) ? s.season.end : c.settings.season.end }
  };
  const cats = arr(raw.categories).filter(x => x && x.id && x.name).map(x => ({ id: str(x.id, 40), name: str(x.name, 40), color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#9AA5B1' }));
  c.categories = cats.length ? cats : c.categories;
  // Связь с направлением и минимальная версия: пустые поля не записываются — старые записи не меняются.
  const link = x => (x.dir ? { dir: str(x.dir, 60) } : {}), least = x => (str(x.min, 120).trim() ? { min: str(x.min, 120).trim() } : {});
  c.dirs = arr(raw.dirs).filter(x => x && x.title).slice(0, 60).map(x => ({ id: str(x.id, 60) || uid('d'), title: str(x.title, 60), goal: str(x.goal, 300), why: str(x.why, 500), measure: str(x.measure, 300), mine: ['yes', 'no'].includes(x.mine) ? x.mine : '', state: ['done', 'arch'].includes(x.state) ? x.state : 'active', created: isKey(x.created) ? x.created : key(today()), closed: isKey(x.closed) ? x.closed : '' }));
  const uniq = L => [...new Map(L.map(x => [x.id, x])).values()];
  c.months = uniq(arr(raw.months).filter(x => x && /^\d{4}-(0[1-9]|1[0-2])$/.test(x.id)).slice(0, 240).map(x => {
    const a = {}; ['real', 'skill', 'proj', 'solved', 'late'].forEach(q => { const t = str(x.a && x.a[q], 1000); if (t) a[q] = t; });
    const n = v => Math.max(0, Math.round(+v) || 0), f = x.f && typeof x.f === 'object' ? { met: n(x.f.met), days: n(x.f.days), p: x.f.p === null || x.f.p === undefined ? null : Math.min(100, n(x.f.p)), best: n(x.f.best), tasks: n(x.f.tasks) } : null;
    const chk = arr(x.chk).filter(y => y && isKey(y.d) && ['yes', 'part', 'no'].includes(y.v)).slice(0, 12).map(y => ({ d: y.d, v: y.v, ...(y.t ? { t: str(y.t, 200) } : {}) }));
    return { id: x.id, a, change: str(x.change, 200), done: isKey(x.done) ? x.done : '', ...(x.skip ? { skip: 1 } : {}), ...(f ? { f } : {}), ...(chk.length ? { chk } : {}), ...(x.hab ? { hab: str(x.hab, 60) } : {}) };
  }));
  c.audits = uniq(arr(raw.audits).filter(x => x && isKey(x.date)).slice(0, 400).map(x => ({ id: x.date, date: x.date, items: arr(x.items).filter(y => y && y.t && ['use', 'joy', 'habit'].includes(y.k)).slice(0, 40).map(y => ({ id: str(y.id, 60) || uid('u'), t: str(y.t, 60), min: num(y.min, 60, 1, 1440), k: y.k })), ...(x.give && x.give.dir ? { give: { dir: str(x.give.dir, 60), min: num(x.give.min, 10, 1, 1440) } } : {}) })).filter(x => x.items.length));
  const said = (x, L) => { const a = {}; L.forEach(q => { const t = str(x && x[q], 600); if (t) a[q] = t; }); return a; }, WHO = ['look', 'know', 'money', 'proj'];
  c.future = raw.future && typeof raw.future === 'object' ? { a: said(raw.future.a, [...WHO, 'do', 'time', 'hard']), made: isKey(raw.future.made) ? raw.future.made : '', hab: [...new Set(arr(raw.future.hab).map(x => str(x, 60)).filter(Boolean))].slice(0, 3) } : null;
  c.srv = typeof raw.srv === 'string' && /^https:\/\/[^\s"'<>]{3,200}$/i.test(raw.srv) ? raw.srv : null;
  c.letters = uniq(arr(raw.letters).filter(x => x && x.id && (x.text || x.say)).slice(0, 100).map(x => {
    const made = isKey(x.made) && isKey(x.open) ? x.made : '', s = x.s && typeof x.s === 'object' ? x.s : null;
    return { id: str(x.id, 60), made, open: made ? x.open : '', text: str(x.text, 5000), say: str(x.say, 1000), read: made && isKey(x.read) ? x.read : '',
      ...(s ? { s: { p: s.p === null || s.p === undefined ? null : num(s.p, null, 0, 100), a: said(s.a, WHO), dirs: arr(s.dirs).filter(d => d && d.t).slice(0, 3).map(d => ({ t: str(d.t, 60), goal: str(d.goal, 300) })) } } : {}) };
  }));
  c.gone = uniq(arr(raw.gone).filter(x => x && x.id && (x.dir || isKey(x.day))).slice(-5000).map(x => ({ id: str(x.id, 60), dir: str(x.dir, 60), ...(isKey(x.day) ? { day: x.day } : {}) })));
  c.run = raw.run && isKey(raw.run.from) ? { from: raw.run.from, n: Math.max(0, Math.round(+raw.run.n) || 0), ...(isKey(raw.run.ack) ? { ack: raw.run.ack } : {}) } : null;
  const item = x => ({ id: str(x.id, 60) || uid('s'), title: str(x.title, 120), cat: str(x.cat, 40) || 'other', type: TYPES[x.type] ? x.type : 'activity', start: isTime(x.start) ? x.start : '', end: isTime(x.end) ? x.end : '', note: str(x.note, 500), remind: normRemind(x.remind), important: !!x.important, ...link(x), ...least(x) });
  c.schedule = arr(raw.schedule).filter(x => x && x.title).map(x => ({ ...item(x), days: days(x.days), from: isKey(x.from) ? x.from : '', until: isKey(x.until) ? x.until : '', skip: [...new Set(arr(x.skip).filter(isKey))].sort().slice(-200), ...(x.trip ? { trip: str(x.trip, 60), ...(x.inst ? { inst: str(x.inst, 60) } : {}) } : {}) }));
  c.trips = uniq(arr(raw.trips).filter(x => x && x.id && isKey(x.from) && isKey(x.to) && x.to >= x.from).slice(-200).map(x => ({ id: str(x.id, 60), from: x.from, to: x.to, off: [...new Set(arr(x.off).map(y => str(y, 60)).filter(Boolean))].slice(0, 400), ...(isKey(x.start) && x.start < x.from ? { start: x.start } : {}) })));
  c.events = arr(raw.events).filter(x => x && x.title && isKey(x.date)).map(x => ({ ...item(x), date: x.date }));
  c.goals = arr(raw.goals).filter(x => x && x.title).map(x => ({ id: str(x.id, 60) || uid('g'), title: str(x.title, 160), cat: str(x.cat, 40) || 'other', horizon: HORIZONS[x.horizon] ? x.horizon : 'month', due: isKey(x.due) ? x.due : '', priority: [1, 2, 3].includes(+x.priority) ? +x.priority : 2, steps: arr(x.steps).filter(y => y && y.t).map(y => ({ id: str(y.id, 60) || uid('st'), t: str(y.t, 160), d: !!y.d })), progress: Math.max(0, Math.min(100, +x.progress || 0)), note: str(x.note, 500), touched: +x.touched || Date.now(), ...link(x) }));
  const pauses = x => { const L = arr(x.ps).filter(p => p && isKey(p.from) && (!p.to || (isKey(p.to) && p.to >= p.from))).slice(-50).map(p => ({ from: p.from, to: p.to || '' })); return L.length ? { ps: L } : {}; };
  c.habits = arr(raw.habits).filter(x => x && x.title).map(x => ({ id: str(x.id, 60) || uid('h'), title: str(x.title, 120), cat: str(x.cat, 40) || 'other', days: days(x.days).length ? days(x.days) : [0, 1, 2, 3, 4, 5, 6], remindAt: tm(x.remindAt), important: !!x.important, ...([1, 2, 3, 4, 5, 6].includes(+x.week) ? { week: +x.week, ...(isKey(x.since) ? { since: x.since } : {}) } : {}), ...pauses(x), ...link(x), ...least(x) }));
  c.tasks = arr(raw.tasks).filter(x => x && x.title).map(x => ({ id: str(x.id, 60) || uid('t'), title: str(x.title, 160), cat: str(x.cat, 40) || 'other', priority: [1, 2, 3].includes(+x.priority) ? +x.priority : 2, duration: Math.max(5, Math.min(600, +x.duration || 30)), due: isKey(x.due) ? x.due : '', goalId: str(x.goalId, 60), plan: x.plan && isKey(x.plan.date) ? { date: x.plan.date, start: isTime(x.plan.start) ? x.plan.start : '' } : null, done: !!x.done, doneAt: +x.doneAt || 0, remind: normRemind(x.remind), important: !!x.important,
    repeat: normRepeat(x.repeat), next: str(x.next, 60), spent: Math.max(0, Math.round(+x.spent || 0)), sub: arr(x.sub).filter(y => y && y.t).slice(0, 30).map(y => ({ id: str(y.id, 60) || uid('st'), t: str(y.t, 160), d: !!y.d })), ...link(x), ...(x.act === 'do' || x.act === 'prep' ? { act: x.act } : {}) }));
  // Шаблоны дня: в старых копиях их нет — тогда шаблоны по умолчанию. Пустой список — пользователь удалил все.
  const tplItem = y => ({ title: str(y.title, 120), cat: str(y.cat, 40) || 'other', type: TYPES[y.type] ? y.type : 'activity', start: isTime(y.start) ? tm(y.start) : '', end: isTime(y.end) ? tm(y.end) : '', remind: normRemind(y.remind), important: !!y.important });
  c.templates = Array.isArray(raw.templates) ? raw.templates.filter(x => x && x.name).slice(0, 30).map(x => ({ id: str(x.id, 60) || uid('tpl'), name: str(x.name, 60), items: arr(x.items).filter(y => y && y.title).slice(0, 40).map(tplItem) })) : clone(DEFAULT_TEMPLATES);
  const u = raw.tplUndo;
  c.tplUndo = u && isKey(u.date) ? { date: u.date, name: str(u.name, 60), added: arr(u.added).map(v => str(v, 60)), removed: arr(u.removed).filter(e => e && e.id && e.title).map(e => ({ ...item(e), date: u.date })), skipped: arr(u.skipped).map(v => str(v, 60)) } : null;
  c.priorities = arr(raw.priorities).map(x => str(x, 200)).filter(Boolean);
  c.rules = arr(raw.rules).map(x => str(x, 300)).filter(Boolean);
  c.notes = str(raw.notes, 5000);
  c.log = {};
  Object.keys(raw.log && typeof raw.log === 'object' ? raw.log : {}).forEach(k => {
    if (!isKey(k)) return; const d = raw.log[k] || {}; const o = { s: {}, h: {} };
    Object.keys(d.s || {}).forEach(i => { if (d.s[i] === 1 || d.s[i] === 2) o.s[i] = d.s[i]; });
    Object.keys(d.h || {}).forEach(i => { if (d.h[i] === 1) o.h[i] = 1; });
    if (d.note) o.note = str(d.note, 1000);
    // День отдыха или болезни: не входит в проценты и серию, напоминания молчат (кроме важных).
    if (d.off === 'rest' || d.off === 'sick' || d.off === 'none') o.off = d.off;
    if (d.tr && d.off === 'rest') o.tr = 1; // отпуск
    // Серия: ok — день засчитан в сам этот день; low — «Нет настроения»; m — что сделано минимальной версией.
    if (d.ok) o.ok = 1; if (d.low) o.low = 1;
    if (d.m && typeof d.m === 'object') { const m = {}; Object.keys(d.m).slice(0, 200).forEach(x => { if (d.m[x]) m[str(x, 60)] = 1; }); if (Object.keys(m).length) o.m = m; }
    const f = normFrozen(d.f); if (f) o.f = f;
    // Дневник: оценки 1–5 и часы сна.
    if (d.j && typeof d.j === 'object') { const j = {}; ['mood', 'energy', 'sleepQ'].forEach(x => { const v = Math.round(+d.j[x]); if (v >= 1 && v <= 5) j[x] = v; }); const h = +d.j.sleepH; if (h > 0 && h <= 24) j.sleepH = Math.round(h * 4) / 4; if (Object.keys(j).length) o.j = j; }
    // Трекеры: { id трекера: число }. Фокус: { id задачи: секунды }.
    if (d.t && typeof d.t === 'object') { const t = {}; Object.keys(d.t).slice(0, 100).forEach(x => { const v = +d.t[x]; if (d.t[x] !== null && d.t[x] !== '' && Number.isFinite(v) && Math.abs(v) < 1e9) t[str(x, 40)] = v; }); if (Object.keys(t).length) o.t = t; }
    // Перенесённые с этого дня дела: { id: { k: 'task'|'event', t: название, c: категория } }.
    if (d.mv && typeof d.mv === 'object') { const v = {}; Object.keys(d.mv).slice(0, 200).forEach(x => { const m = d.mv[x] || {}; if (m.k === 'task' || m.k === 'event') v[str(x, 60)] = { k: m.k, t: str(m.t, 160), c: str(m.c, 40) }; }); if (Object.keys(v).length) o.mv = v; }
    // Значки, полученные в этот день: { id: 1 }.
    if (d.bg && typeof d.bg === 'object') { const b = {}; Object.keys(d.bg).slice(0, 50).forEach(x => { if (/^[a-z]+\d+$/.test(x)) b[x] = 1; }); if (Object.keys(b).length) o.bg = b; }
    if (d.fz && typeof d.fz === 'object') { const z = {}; Object.keys(d.fz).slice(0, 200).forEach(x => { const v = Math.round(+d.fz[x]); if (v > 0 && v <= 86400) z[str(x, 60)] = v; }); if (Object.keys(z).length) o.fz = z; }
    c.log[k] = o;
  });
  // Трекеры: в старых копиях их нет — тогда трекеры по умолчанию.
  c.trackers = Array.isArray(raw.trackers) ? raw.trackers.filter(x => x && x.id && x.name).slice(0, 40).map(x => ({ id: str(x.id, 40), name: str(x.name, 40), unit: str(x.unit, 20), goal: x.goal === null || x.goal === '' || x.goal === undefined || !Number.isFinite(+x.goal) ? null : +x.goal, dir: ['up', 'down'].includes(x.dir) ? x.dir : '', body: !!x.body, off: !!x.off })) : clone(DEFAULT_TRACKERS);
  const fo = raw.focus || {}, run = fo.run, brk = fo.brk;
  c.focus = { run: run && run.task && +run.start > 0 ? { task: str(run.task, 60), start: +run.start, sig: Math.max(0, +run.sig | 0) } : null, brk: brk && +brk.start > 0 ? { start: +brk.start, len: num(brk.len, 5, 1, 60) } : null, work: num(fo.work, 25, 5, 120), rest: num(fo.rest, 5, 1, 60) };
  const rv = raw.review || {};
  c.review = { day: [0, 1, 2, 3, 4, 5, 6].includes(+rv.day) && rv.day !== '' && rv.day !== null ? +rv.day : 0, time: isTime(rv.time) ? tm(rv.time) : '19:00', last: isKey(rv.last) ? rv.last : '' };
  c.features = {};
  Object.keys(raw.features && typeof raw.features === 'object' ? raw.features : {}).forEach(k => { if (/^[a-z0-9-]{1,40}$/.test(k) && raw.features[k] === false) c.features[k] = false; });
  const hs = raw.hist || {};
  c.hist = { from: isKey(hs.from) ? hs.from : '', to: isKey(hs.to) ? hs.to : '', start: isKey(hs.start) ? hs.start : useStart(c) };
  c.version = VERSION;
  return c;
}

/* ---------- IndexedDB: вторая копия, если браузер очистит localStorage ---------- */
let dbp = null;
function idb() {
  if (!dbp) dbp = new Promise(res => {
    try { const r = indexedDB.open('winter_arc_pro', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); }
  });
  return dbp;
}
async function idbSet(k, v) { const d = await idb(); if (!d) return; try { const tx = d.transaction('kv', 'readwrite'); v === null ? tx.objectStore('kv').delete(k) : tx.objectStore('kv').put(v, k); } catch (e) {} }
async function idbAll() {
  const d = await idb(); if (!d) return {};
  return new Promise(res => { try { const out = {}; const st = d.transaction('kv').objectStore('kv'); const rq = st.openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; rq.onerror = () => res({}); } catch (e) { res({}); } });
}
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
function ssSet(k, v) { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); return true; } catch (e) { return false; } }

/* ---------- состояние ---------- */
export const S = { root: { active: '', list: [] }, cfg: null, storageOk: true, listeners: [] };
export const onChange = fn => S.listeners.push(fn);

// Функции записи возвращают успех; S.storageOk всегда отражает результат последнего сохранения целиком:
// если хоть одна запись в localStorage не удалась, флаг остаётся false до следующего полностью удачного сохранения.
function writeRoot() { const j = JSON.stringify(S.root); idbSet(ROOT, j); return lsSet(ROOT, j); }
function writeCfg(c) { const j = JSON.stringify(c); idbSet(PFX + c.meta.id, j); return lsSet(PFX + c.meta.id, j); }

export function save() {
  // Перед записью: учесть перенос дел с сегодняшнего и прошлых дней (см. schedule.js trackMoves).
  if (S.beforeSave) try { S.beforeSave(); } catch (e) { console.error(e); }
  const c = S.cfg; c.meta.updated = Date.now();
  const okCfg = writeCfg(c);
  const e = S.root.list.find(x => x.id === c.meta.id);
  if (e) { e.name = c.meta.name; e.updated = c.meta.updated; } else S.root.list.push({ id: c.meta.id, name: c.meta.name, updated: c.meta.updated });
  S.root.active = c.meta.id;
  S.storageOk = writeRoot() && okCfg;
  S.listeners.forEach(f => f('save'));
}

export function readCfg(id) { try { return normalize(JSON.parse(lsGet(PFX + id))); } catch (e) { return null; } }
export const allConfigs = () => S.root.list.map(x => (S.cfg && x.id === S.cfg.meta.id ? S.cfg : readCfg(x.id))).filter(Boolean);

/* ---------- синхронизация: запись пришедших данных и копии перед ней ---------- */
// Записать конфигурации, пришедшие с другого устройства (без события 'save' — это не правка на этом устройстве).
// Какая конфигурация открыта, устройство помнит само; если её удалили на другом устройстве — открывается первая.
export function syncApply(write, remove) {
  write.forEach(c => {
    writeCfg(c);
    const e = S.root.list.find(x => x.id === c.meta.id);
    if (e) { e.name = c.meta.name; e.updated = c.meta.updated; } else S.root.list.push({ id: c.meta.id, name: c.meta.name, updated: c.meta.updated });
  });
  remove.forEach(id => { lsSet(PFX + id, null); idbSet(PFX + id, null); S.root.list = S.root.list.filter(x => x.id !== id); });
  if (!S.root.list.length) { const c = emptyConfig(); writeCfg(c); S.root.list.push({ id: c.meta.id, name: c.meta.name, updated: c.meta.updated }); }
  if (!S.root.list.some(x => x.id === S.root.active)) S.root.active = S.root.list[0].id;
  S.cfg = readCfg(S.root.active) || S.cfg;
  S.storageOk = writeRoot() && S.storageOk;
  S.listeners.forEach(f => f('sync'));
}
// Автоматическая копия всех конфигураций перед синхронизацией (в IndexedDB, последние 5; список — в localStorage).
const SBAK = 'wa3:syncbaks', SBAK_PFX = 'wsb:';
export const syncBackups = () => { try { const a = JSON.parse(lsGet(SBAK)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
export function saveSyncBackup(reason) {
  const at = Date.now(), key = SBAK_PFX + at;
  const data = JSON.stringify({ format: BACKUP_FORMAT, version: VERSION, created: at, active: S.root.active, profiles: allConfigs() });
  idbSet(key, data);
  const list = [{ at, reason: String(reason).slice(0, 120), key, n: S.root.list.length }, ...syncBackups()];
  list.slice(5).forEach(x => idbSet(x.key, null));
  lsSet(SBAK, JSON.stringify(list.slice(0, 5)));
}
export async function readSyncBackup(key) { const d = await idb(); if (!d) return null; return new Promise(res => { try { const rq = d.transaction('kv').objectStore('kv').get(key); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => res(null); } catch (e) { res(null); } }); }

export async function boot() {
  try { S.storageOk = lsSet('wa3:t', '1') && lsGet('wa3:t') === '1'; lsSet('wa3:t', null); } catch (e) { S.storageOk = false; }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  // Если localStorage очищен, а копия в IndexedDB осталась — возвращаем всё оттуда.
  let restored = false;
  if (!lsGet(ROOT)) {
    const all = await idbAll();
    if (all[ROOT]) { Object.keys(all).forEach(k => { if (k.startsWith('wa3:')) lsSet(k, all[k]); }); restored = true; }
  }
  try { const r = JSON.parse(lsGet(ROOT)); if (r && Array.isArray(r.list)) S.root = r; } catch (e) {}
  S.root.list = S.root.list.filter(x => x && x.id && lsGet(PFX + x.id));
  S.cfg = (S.root.active && readCfg(S.root.active)) || (S.root.list[0] && readCfg(S.root.list[0].id)) || null;
  if (!S.cfg) { S.cfg = emptyConfig(); S.cfg.theme = { ...FIRST_THEME, overrides: { ...FIRST_THEME.overrides }, description: '' }; save(); }
  else S.root.active = S.cfg.meta.id;
  return { restored };
}

/* ---------- несколько конфигураций ---------- */
export function switchTo(id) { const c = readCfg(id); if (!c) throw new Error('Конфигурация не найдена.'); S.cfg = c; S.root.active = id; S.storageOk = writeRoot(); S.listeners.forEach(f => f('switch')); }
export function createConfig(name, from = null) {
  const c = from ? normalize(clone(from)) : emptyConfig(name);
  c.meta.id = uid('c'); c.meta.name = name; c.meta.created = Date.now(); c.meta.lastBackup = 0;
  S.cfg = c; save(); S.listeners.forEach(f => f('switch'));
  return c;
}
export function deleteConfig(id) {
  lsSet(PFX + id, null); idbSet(PFX + id, null); lsSet(UNDO + id, null);
  S.root.list = S.root.list.filter(x => x.id !== id);
  if (S.cfg.meta.id === id) { const n = S.root.list[0]; if (n) switchTo(n.id); else { S.cfg = emptyConfig(); save(); } }
  S.storageOk = writeRoot() && S.storageOk; S.listeners.forEach(f => f('switch'));
}

/* ---------- точка отката перед применением персонализации ---------- */
export function snapshot() { lsSet(UNDO + S.cfg.meta.id, JSON.stringify(S.cfg)); }
export const hasSnapshot = () => !!lsGet(UNDO + S.cfg.meta.id);
export function undoSnapshot() { const j = lsGet(UNDO + S.cfg.meta.id); if (!j) return false; S.cfg = normalize(JSON.parse(j)); lsSet(UNDO + S.cfg.meta.id, null); save(); S.listeners.forEach(f => f('switch')); return true; }

/* ---------- резервные копии ---------- */
export function backupOne() { S.cfg.meta.lastBackup = Date.now(); save(); return JSON.stringify(S.cfg, null, 1); }
export function backupAll() {
  S.cfg.meta.lastBackup = Date.now(); save();
  const profiles = S.root.list.map(x => readCfg(x.id)).filter(Boolean);
  return JSON.stringify({ format: BACKUP_FORMAT, version: VERSION, created: Date.now(), active: S.root.active, profiles }, null, 1);
}
// Разбор файла копии: одна конфигурация или полный архив. Возвращает список конфигураций.
export function readBackup(text) {
  let o; try { o = JSON.parse(text); } catch (e) { throw new Error('Файл повреждён: это не JSON.'); }
  if (o && o.format === BACKUP_FORMAT) {
    if ((+o.version || 0) > VERSION) throw new Error('Копия создана в более новой версии приложения.');
    const list = (Array.isArray(o.profiles) ? o.profiles : []).map(p => { try { return normalize(p); } catch (e) { return null; } }).filter(Boolean);
    if (!list.length) throw new Error('В архиве нет ни одного целого профиля.');
    return { list, active: o.active };
  }
  if (o && o.format === FORMAT) return { list: [normalize(o)], active: o.meta && o.meta.id };
  return null; // не копия WINTER ARC — пусть разбирает модуль персонализации
}
// Сколько конфигураций из копии совпадают по id с уже существующими на устройстве.
export const restoreClashes = res => res.list.filter(c => S.root.list.some(x => x.id === c.meta.id)).length;
// Восстановление: replace — заменить текущую; add — добавить как новые конфигурации.
// В режиме add ничего не перезаписывается молча: если конфигурация с таким id уже есть,
// загруженная добавляется копией с новым id и пометкой «(из копии)».
// Возвращает { n — загружено, copies — сколько добавлено копиями из-за совпадения id }.
export function restore(res, mode) {
  if (mode === 'replace' && res.list.length === 1) {
    const c = res.list[0]; c.meta.id = S.cfg.meta.id; S.cfg = c; save(); S.listeners.forEach(f => f('switch')); return { n: 1, copies: 0 };
  }
  let copies = 0, ok = true, act = null;
  res.list.forEach(c => {
    const wasActive = c.meta.id === res.active;
    if (S.root.list.some(x => x.id === c.meta.id)) { c.meta.id = uid('c'); c.meta.name = (c.meta.name + ' (из копии)').slice(0, 60); copies++; }
    ok = writeCfg(c) && ok; S.root.list.push({ id: c.meta.id, name: c.meta.name, updated: c.meta.updated });
    if (wasActive && !act) act = c;
  });
  act = act || res.list[0];
  S.cfg = act; S.root.active = act.meta.id; S.storageOk = writeRoot() && ok; S.listeners.forEach(f => f('switch'));
  return { n: res.list.length, copies };
}

/* ---------- ключ ИИ хранится отдельно и никогда не попадает в резервные копии и в IndexedDB ----------
   По умолчанию — только до закрытия вкладки (sessionStorage). «Запомнить» кладёт его в localStorage:
   там он лежит открытым текстом и доступен любому скрипту на этой странице (например, расширениям браузера). */
export const aiKey = {
  get: () => lsGet(AIKEY) || ssGet(AIKEY) || '',
  remembered: () => !!lsGet(AIKEY),
  set: (v, remember = false) => { v = v ? v.trim() : ''; lsSet(AIKEY, null); ssSet(AIKEY, null); if (!v) return true; return remember ? lsSet(AIKEY, v) : ssSet(AIKEY, v); }
};

/* ---------- вспомогательные ---------- */
export const cat = id => S.cfg.categories.find(c => c.id === id) || S.cfg.categories.find(c => c.id === 'other') || { id: 'other', name: 'Другое', color: '#9AA5B1' };
export function dayLog(k, create) { if (!S.cfg.log[k] && create) S.cfg.log[k] = { s: {}, h: {} }; return S.cfg.log[k] || { s: {}, h: {} }; }
export function hasPersonalData() { const c = S.cfg; return !!(c.schedule.length || c.events.length || c.goals.length || c.habits.length || c.tasks.length || c.dirs.length || c.months.length || c.audits.length || c.letters.length || (c.future && Object.keys(c.future.a).length) || c.priorities.length || Object.keys(c.log).length); }
export const legacyData = () => lsGet('wa_dash_v2');
