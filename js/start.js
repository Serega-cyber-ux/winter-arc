// Короткий старт для пустого приложения (не больше 4 шагов) и одноразовые подсказки.
// Любой шаг и весь старт можно пропустить; импорт и восстановление из копии остаются доступны.
import { $, $$, esc, uid, key, today, addDays, isKey, toast } from './util.js';
import { S, save, hasPersonalData } from './store.js';
import { guessCat } from './parse.js';
import { isOn } from './features.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';

export const STEPS = [
  { id: 'name', title: 'Как к вам обращаться' },
  { id: 'season', title: 'Даты сезона' },
  { id: 'habits', title: '2–3 привычки' },
  { id: 'first', title: 'Первое дело' }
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
export const MARKS_TIP = 'Отметка меняется по кругу: ✓ сделано → ✕ пропущено → пусто, не отмечено. «Пропущено» — вы решили не делать: напоминаний и «Не сделано» по делу не будет, но в процент дня оно идёт как невыполненное.';

/* ---------- старт ---------- */
// Начатый старт доводится до конца, даже когда на шаге 3 уже появились первые данные.
export const needsStart = () => !seen('start') && (UI.startActive || !hasPersonalData());
export function finish() { if (!seen('start')) tips().push('start'); UI.startStep = 0; UI.startHabits = null; UI.startActive = false; save(); }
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
  return `<label class="fl" for="st-t" style="margin-top:0">Что сделать</label><input class="in" id="st-t" maxlength="160" placeholder="Например, купить продукты">
    <div class="grid g2"><div><label class="fl" for="st-d">День</label><input class="in" type="date" id="st-d" value="${T}"></div><div><label class="fl" for="st-s">Время</label><input class="in" type="time" id="st-s"></div></div>`;
}

export function startCard() {
  UI.startActive = true;
  const i = Math.min(UI.startStep || 0, STEPS.length - 1), st = STEPS[i], last = i === STEPS.length - 1;
  return `<div class="card hero" id="start"><div class="card-h"><div><div class="mu xs">Шаг ${i + 1} из ${STEPS.length}</div><h2 style="font-size:20px">${esc(st.title)}</h2></div><button class="btn sm ghost" data-a="start-skip-all">Пропустить всё</button></div>
    <div class="steps" aria-hidden="true">${STEPS.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>
    <div style="margin-top:12px">${stepBody(st.id)}</div>
    <div class="acts"><button class="btn p" data-a="start-next">${ic('check')} ${last ? 'Готово' : 'Дальше'}</button><button class="btn ghost" data-a="start-skip">${last ? 'Пропустить и закончить' : 'Пропустить шаг'}</button></div>
    <div class="row wrap" style="margin-top:12px;gap:8px"><span class="mu xs">Уже есть данные?</span><button class="btn sm ghost" data-a="restore">${ic('upload')} Восстановить из копии</button>${isOn('import') ? `<button class="btn sm ghost" data-a="go" data-v="data">${ic('upload')} Загрузить свои файлы</button>` : ''}</div></div>`;
}

const val = id => { const e = $('#' + id); return e ? e.value.trim() : ''; };
function next() {
  const i = UI.startStep || 0;
  if (i >= STEPS.length - 1) { finish(); toast('Готово — можно начинать', 'ok'); } else UI.startStep = i + 1;
  UI.render();
}
on({
  'start-next': () => {
    const id = STEPS[Math.min(UI.startStep || 0, STEPS.length - 1)].id;
    if (id === 'name') applyStep('name', { name: val('st-name') });
    if (id === 'season') { const a = val('st-a'), b = val('st-b'); if (!(isKey(a) && isKey(b) && a <= b)) { toast('Конец сезона должен быть не раньше начала.'); return; } applyStep('season', { start: a, end: b }); }
    if (id === 'habits') applyStep('habits', { titles: [...(UI.startHabits || []), val('st-hab')].filter(Boolean) });
    if (id === 'first') applyStep('first', { title: val('st-t'), date: val('st-d'), start: val('st-s') });
    save(); next();
  },
  'start-skip': () => next(),
  'start-skip-all': () => { skipAll(); UI.render(); },
  'start-hab': el => {
    const sel = UI.startHabits || (UI.startHabits = []), v = el.dataset.v, i = sel.indexOf(v);
    if (i >= 0) sel.splice(i, 1); else if (sel.length >= 3) { toast('Для начала хватит трёх.'); return; } else sel.push(v);
    $$('#start [data-a="start-hab"]').forEach(b => { const on_ = sel.includes(b.dataset.v); b.classList.toggle('on', on_); b.setAttribute('aria-pressed', on_); });
  }
});
