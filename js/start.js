// Короткий старт для пустого приложения (4 шага и выбор «Просто» / «Всё сразу») и одноразовые подсказки.
// Любой шаг и весь старт можно пропустить; импорт и восстановление из копии остаются доступны.
import { $, $$, esc, uid, key, today, addDays, isKey, toast } from './util.js';
import { S, save, hasPersonalData } from './store.js';
import { guessCat } from './parse.js';
import { isOn, ownOn, setFeature, FMAP, applyMode } from './features.js';
import { hasMark } from './schedule.js';
import { ACTIONS, UI, on } from './ui.js';
import { ic } from './icons.js';

export const STEPS = [
  { id: 'name', title: 'Как к вам обращаться' },
  { id: 'season', title: 'Даты сезона' },
  { id: 'habits', title: '2–3 привычки' },
  { id: 'first', title: 'Первое дело' },
  { id: 'mode', title: 'Сколько показывать' }
];
const HABITS = ['Зарядка', 'Чтение 20 минут', 'Вода 2 литра', 'Прогулка', 'Без сахара', 'Сон до 23:00'];

/* ---------- подсказки: показываются один раз ---------- */
const tips = () => S.cfg.profile.tips || (S.cfg.profile.tips = []);
export const seen = id => tips().includes(id);
export let lastTip = '';
export const clearLastTip = () => { lastTip = ''; };
export function showTip(id, text) {
  if (seen(id)) return false;
  tips().push(id); save(); lastTip = text; toast(text);
  return true;
}
export const MARKS_TIP = 'Нажатие ставит ✓ и снимает её. Решили не делать — подержите кружок или смахните строку влево: будет ✕ «пропущено», напоминаний не будет, а в процент дня оно войдёт как невыполненное.';

/* ---------- старт ---------- */
// Шаг хранится и в конфигурации: перезагрузка посреди старта продолжает его, а не теряет.
// Старт относится к своей конфигурации: если пришла другая (восстановление, синхронизация), он не продолжается
// и режим к чужим данным не применяется.
const mine = () => UI.startCfg === S.cfg.meta.id;
const stepNow = () => (mine() && UI.startStep) || S.cfg.profile.step || 0;
// Начатый старт доводится до конца, даже когда на шаге 3 уже появились первые данные.
export const needsStart = () => !seen('start') && ((UI.startActive && mine()) || stepNow() > 0 || !hasPersonalData());
// Режим применяется один раз — в конце старта. Пропустили последний шаг или весь старт — «Просто».
export function finish(mode = 'simple') { if (!seen('start')) { tips().push('start', 'win0'); applyMode(mode); } delete S.cfg.profile.step; UI.startMode = ''; UI.startStep = 0; UI.startHabits = null; UI.startActive = false; save(); }
export function skipAll() { finish(); }

export function applyStep(id, d = {}) {
  const c = S.cfg;
  if (id === 'name') c.profile.name = String(d.name || '').trim().slice(0, 60);
  if (id === 'season' && isKey(d.start) && isKey(d.end) && d.start <= d.end) c.settings.season = { start: d.start, end: d.end };
  if (id === 'habits') (d.titles || []).map(t => String(t).trim()).filter(Boolean).slice(0, 3).forEach(title => {
    if (!c.habits.some(h => h.title === title)) c.habits.push({ id: uid('h'), title: title.slice(0, 120), cat: guessCat(title), days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
  });
  if (id === 'first') {
    const title = String(d.title || '').trim(); if (!title) return;
    const date = isKey(d.date) ? d.date : '', start = date && /^\d\d:\d\d$/.test(d.start || '') ? d.start : '';
    c.tasks.push({ id: uid('t'), title: title.slice(0, 160), cat: guessCat(title), priority: 2, duration: 30, due: '', goalId: '', plan: date ? { date, start } : null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, next: '' });
  }
}

function stepBody(id) {
  const c = S.cfg, T = key(today());
  if (id === 'name') return `<label class="fl" for="st-name" style="margin-top:0">Имя для приветствия на главной</label><input class="in" id="st-name" maxlength="60" value="${esc(c.profile.name)}" placeholder="Например, Сергей">`;
  if (id === 'season') { const s = c.settings.season; return `<div class="mu sm">Сезон — ваш период челленджа: от него считаются «день сезона», этапы и итог.</div>
    <div class="grid g2"><div><label class="fl" for="st-a">Начало</label><input class="in" type="date" id="st-a" value="${esc(s.start || T)}"></div><div><label class="fl" for="st-b">Конец</label><input class="in" type="date" id="st-b" value="${esc(s.end || key(addDays(today(), 89)))}"></div></div>`; }
  if (id === 'habits') { const sel = UI.startHabits || (UI.startHabits = []); return `<div class="mu sm">Выберите 2–3 — их удобно отмечать каждый день. Потом можно изменить.</div>
    <div class="chips" style="margin-top:10px">${HABITS.map(h => `<button type="button" class="chip${sel.includes(h) ? ' on' : ''}" data-a="start-hab" data-v="${esc(h)}" aria-pressed="${sel.includes(h)}">${esc(h)}</button>`).join('')}</div>
    <label class="fl" for="st-hab">Своя привычка</label><input class="in" id="st-hab" maxlength="120" placeholder="Например, 10 минут английского">`; }
  if (id === 'mode') { const m = UI.startMode || 'simple', b = (v, n, t) => `<button type="button" class="btn mode${m === v ? ' on' : ''}" data-a="start-mode" data-v="${v}" aria-pressed="${m === v}"><b>${n}</b><span class="mu xs">${t}</span></button>`;
    return `<div class="stack">${b('simple', 'Просто', 'План дня, задачи, привычки, календарь, статистика, сезон и напоминания. Остальное включается потом одним нажатием.')}${b('all', 'Всё сразу', 'Ещё цели, дневник, трекеры, таймер фокуса, шаблоны, обзор недели и другое.')}</div><div class="mu xs" style="margin-top:8px">Поменять можно в любой момент: «Настройки» → «Функции приложения».</div>`; }
  return `<label class="fl" for="st-t" style="margin-top:0">Что сделать</label><input class="in" id="st-t" maxlength="160" placeholder="Например, купить продукты">
    <div class="grid g2"><div><label class="fl" for="st-d">День</label><input class="in" type="date" id="st-d" value="${T}"></div><div><label class="fl" for="st-s">Время</label><input class="in" type="time" id="st-s"></div></div>`;
}

// Первый экран: что это и зачем — до любых вопросов. Начатый старт после перезагрузки его не повторяет.
function introCard() {
  const p = (i, a, b) => `<div class="howto"><span class="hi">${ic(i)}</span><div><b>${a}</b><div class="mu sm">${b}</div></div></div>`;
  return `<div class="card hero" id="intro"><div class="brand">WINTER ARC</div><h2 class="party-t" style="margin:6px 0 4px">90 дней, чтобы взяться за себя</h2>
    <div class="mu">Пока другие откладывают на потом, вы каждый день делаете немного — и видите, как это складывается.</div>
    ${p('habit', 'Выберите 2–3 привычки', 'И дела на день — их можно писать обычными словами.')}${p('flame', 'Отмечайте каждый день', 'Растёт серия, открываются этапы и значки.')}${p('trophy', 'Дойдите до конца сезона', 'И увидите, что изменилось за 90 дней.')}
    <div class="stack" style="margin-top:16px"><button class="btn p" data-a="start-go">Начать — это пара минут</button><button class="btn ghost" data-a="start-skip-all">Пропустить и посмотреть самому</button></div>
    <div class="row wrap" style="margin-top:14px;gap:8px">${UI.introInstall ? UI.introInstall() : ''}<button class="btn sm ghost" data-a="restore">${ic('upload')} Восстановить из копии</button>${isOn('import') ? `<button class="btn sm ghost" data-a="go" data-v="data">${ic('upload')} Загрузить свои файлы</button>` : ''}</div>
    <div class="mu xs" style="margin-top:10px">Без регистрации. Записи хранятся на вашем устройстве.</div></div>`;
}
export function startCard() {
  if (!mine()) { UI.startCfg = S.cfg.meta.id; UI.startStep = 0; UI.startMode = ''; }
  UI.startActive = true;
  if (!stepNow() && UI.startGo !== S.cfg.meta.id) return introCard();
  const i = Math.min(stepNow(), STEPS.length - 1), st = STEPS[i], last = i === STEPS.length - 1;
  return `<div class="card hero" id="start"><div class="card-h"><div><div class="mu xs">Шаг ${i + 1} из ${STEPS.length}</div><h2 style="font-size:20px">${esc(st.title)}</h2></div><button class="btn sm ghost" data-a="start-skip-all">Пропустить всё</button></div>
    <div class="steps" aria-hidden="true">${STEPS.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>
    <div style="margin-top:12px">${stepBody(st.id)}</div>
    <div class="acts"><button class="btn p" data-a="start-next">${ic('check')} ${last ? 'Готово' : 'Дальше'}</button>${last ? `<button class="btn" data-a="start-place">${ic('magic')} Подобрать время для занятия</button>` : ''}<button class="btn ghost" data-a="start-skip">Пропустить шаг</button></div>
    <div class="row wrap" style="margin-top:12px;gap:8px"><span class="mu xs">Уже есть данные?</span><button class="btn sm ghost" data-a="restore">${ic('upload')} Восстановить из копии</button>${isOn('import') ? `<button class="btn sm ghost" data-a="go" data-v="data">${ic('upload')} Загрузить свои файлы</button>` : ''}</div></div>`;
}

const val = id => { const e = $('#' + id); return e ? e.value.trim() : ''; };
function next(mode) {
  const i = stepNow();
  if (i >= STEPS.length - 1) { finish(mode); toast('Готово — можно начинать', 'ok'); } else { UI.startStep = S.cfg.profile.step = i + 1; save(); }
  UI.render();
}
on({
  'start-go': () => { UI.startGo = S.cfg.meta.id; UI.render(); },
  'start-next': () => {
    const id = STEPS[Math.min(stepNow(), STEPS.length - 1)].id;
    if (id === 'mode') { next(UI.startMode || 'simple'); return; }
    if (id === 'name') applyStep('name', { name: val('st-name') });
    if (id === 'season') { const a = val('st-a'), b = val('st-b'); if (!(isKey(a) && isKey(b) && a <= b)) { toast('Конец сезона должен быть не раньше начала.'); return; } applyStep('season', { start: a, end: b }); }
    if (id === 'habits') applyStep('habits', { titles: [...(UI.startHabits || []), val('st-hab')].filter(Boolean) });
    if (id === 'first') applyStep('first', { title: val('st-t'), date: val('st-d'), start: val('st-s') });
    save(); next();
  },
  'start-place': () => { next(UI.startMode || 'simple'); ACTIONS.place(); },
  'start-skip': () => next(),
  'start-mode': el => { UI.startMode = el.dataset.v; UI.render(); },
  'start-skip-all': () => { skipAll(); UI.render(); },
  'start-hab': el => {
    const sel = UI.startHabits || (UI.startHabits = []), v = el.dataset.v, i = sel.indexOf(v);
    if (i >= 0) sel.splice(i, 1); else if (sel.length >= 3) { toast('Для начала хватит трёх.'); return; } else sel.push(v);
    $$('#start [data-a="start-hab"]').forEach(b => { const on_ = sel.includes(b.dataset.v); b.classList.toggle('on', on_); b.setAttribute('aria-pressed', on_); });
  }
});

/* ---------- первая победа: сразу после старта ---------- */
export function firstWinCard() {
  if (!seen('win0') || seen('win1') || !isOn('tasks') || needsStart() || S.cfg.tasks.some(t => t.done) || Object.values(S.cfg.log).some(l => Object.values(l.h || {}).length || Object.values(l.s || {}).includes(1))) return '';
  return `<div class="card hero" id="first-win"><div class="row" style="gap:14px;align-items:flex-start"><span class="hi">${ic('spark')}</span><div class="grow"><h2>Сделайте одно прямо сейчас</h2><div class="mu sm" style="margin-top:4px">Выпейте стакан воды. Это минута — и у вас уже есть первая отметка и первый значок.</div></div></div>
    <div class="acts2"><button class="btn p" data-a="first-win">${ic('check')} Готово, сделано</button><button class="btn ghost" data-a="first-win-no">Потом</button></div></div>`;
}
const winDone = () => { if (!seen('win1')) tips().push('win1'); };
on({
  'first-win': () => { S.cfg.tasks.push({ id: uid('t'), title: 'Стакан воды', cat: 'other', priority: 2, duration: 5, due: '', goalId: '', plan: null, done: true, doneAt: Date.now(), remind: null, important: false, sub: [], spent: 0, next: '' }); winDone(); save(); UI.render(); },
  'first-win-no': () => { winDone(); save(); UI.render(); }
});

/* ---------- подсказки о функциях ---------- */
// Только в режиме «Просто»: когда функция становится полезной. Не больше одной в день, каждую — один раз.
const HINTS = [
  { id: 'journal', on: ['journal', 'h-journal'], text: 'Три дня с отметками есть. Можно вести дневник: настроение, энергия и сон — и видеть, как они связаны с делами.', when: () => Object.keys(S.cfg.log).filter(k => hasMark(k)).length >= 3 },
  { id: 'goals', on: ['goals', 'goalauto', 'h-goals'], text: 'Уже выполнено 5 задач. Можно собрать их в цели: прогресс посчитается сам.', when: () => S.cfg.tasks.filter(t => t.done).length >= 5 },
  { id: 'focus', on: ['focus'], text: 'Есть задача от 45 минут. Таймер фокуса поможет сделать её без отвлечений и покажет, сколько ушло времени.', when: () => S.cfg.tasks.some(t => !t.done && t.duration >= 45) }
];
export function hintCard() {
  const p = S.cfg.profile; if (p.mode !== 'simple' || needsStart()) return '';
  const T = key(today()), H = p.hints || (p.hints = {}), todayId = Object.keys(H).find(id => H[id].d === T);
  let h = todayId ? HINTS.find(x => x.id === todayId && !H[todayId].a) : HINTS.find(x => !H[x.id] && !ownOn(x.id) && x.when());
  if (!h || ownOn(h.id)) return '';
  if (!H[h.id]) { H[h.id] = { d: T, a: 0 }; save(); }
  return `<div class="card" id="fhint" data-f="${h.id}"><div class="row" style="gap:10px;align-items:flex-start">${ic('magic')}<div class="grow sm">${h.text}</div></div><div class="row wrap uacts"><button class="btn sm" data-a="hint-on" data-v="${h.id}">${ic('check')} Включить</button><button class="btn sm ghost" data-a="hint-no" data-v="${h.id}">Не нужно</button></div></div>`;
}
const answer = id => { const H = S.cfg.profile.hints || (S.cfg.profile.hints = {}); H[id] = { d: key(today()), a: 1 }; };
on({
  'hint-on': el => { const h = HINTS.find(x => x.id === el.dataset.v); if (!h) return; h.on.forEach(id => setFeature(id, true)); answer(h.id); save(); toast(`«${FMAP[h.id].name}» включено. Выключить можно в «Настройках».`, 'ok'); UI.render(); },
  'hint-no': el => { answer(el.dataset.v); save(); toast('Хорошо. Включить можно в «Настройках».'); UI.render(); }
});
