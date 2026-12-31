// Формы и окна: регулярные и разовые дела, задачи (с проверкой пересечений), цели, привычки,
// окно дня, предпросмотр автопланирования. Все изменения проходят через save().
import { $, $$, esc, uid, key, today, parseKey, addDays, weekStart, isTime, isKey, mins, hhmm, fmt, toast, normRemind, normRepeat, plural, timesText } from './util.js';
import { NT, NT_WHY, showNew } from './notime.js';
import { REMIND_OPTS, pastReminders } from './remind.js';
import { notifyState } from './alarm.js';
import { dirField, readDir, minField, readMin } from './dirs.js';
import { pauseField, setPause } from './habitpause.js';
import { actField, readAct } from './actprep.js';
import { S, save, dayLog, TYPES, HORIZONS, PRIORITY } from './store.js';
import { conflict, freeSlots, autoPlan } from './schedule.js';
import { UI, on, catOptions, dayChips, openModal, closeModal } from './ui.js';
import { dayModal } from './views.js';
import { ic } from './icons.js';
import { isOn } from './features.js';
import { showTip, MARKS_TIP } from './start.js';
import { setTaskDone, repeatText, firstOnOrAfter } from './recur.js';
import { keepBadges } from './progress.js';

const val = id => { const e = $('#' + id); return e ? e.value.trim() : ''; };
const opts = (obj, sel) => Object.entries(obj).map(([v, n]) => `<option value="${v}"${String(v) === String(sel) ? ' selected' : ''}>${esc(n)}</option>`).join('');
// Ошибка показывается сразу под своим полем (f — его id) и прокручивается в видимую часть окна: внизу её закрывали кнопки.
const err = (t, f) => {
  const e = $('#m-err'); if (!e) return false;
  $$('#modal .badf').forEach(x => x.classList.remove('badf'));
  e.textContent = t; e.hidden = !t;
  const x = f && $('#' + f); if (!x) { errHome(e); return false; }
  const d = x.closest('details'); if (d) d.open = true;
  x.classList.add('badf'); (x.closest('.grid') || x).after(e); e.scrollIntoView({ block: 'center' });
  return false;
};
const errHome = e => { const a = $('#modal .acts'); if (a && a.before) { a.before(e); if (e.scrollIntoView) e.scrollIntoView({ block: 'center' }); } };
// Предупреждение, которое можно обойти: текст и кнопка «Всё равно сохранить» (повторяет act с data-force).
const warnForce = (t, act) => { const e = $('#m-err'); if (e) { errHome(e); e.innerHTML = `<div>${esc(t)}</div><div class="row wrap" style="margin-top:10px;gap:8px"><button type="button" class="btn sm" data-a="${act}" data-force="1">Всё равно сохранить</button></div>`; e.hidden = false; e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } return false; };
// Новое дело без времени: выбор вместо молчаливого сохранения.
const askTime = act => { const e = $('#m-err'); if (!e) return; errHome(e); e.innerHTML = `<div><b>${NT}</b> ${NT_WHY}</div><div class="row wrap" style="margin-top:10px;gap:8px"><button type="button" class="btn sm p" data-a="nt-time">${ic('clock')} Указать время</button><button type="button" class="btn sm" data-a="${act}" data-notime="1">Сохранить без времени</button></div>`; e.hidden = false; e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
export const focusTime = () => {
  const d = $('#m-pd'), t = $('#m-ps') || $('#m-start'), e = $('#m-err'); if (e) e.hidden = true;
  if (d && !d.value) { d.value = key(today()); showFree(); } if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); }
};
on({ 'nt-time': focusTime });
const chosenDays = () => $$('#m-days button.on').map(b => +b.dataset.v);
const formHead = (title, delAct, id) => `<div class="card-h"><h2>${title}</h2><div class="row">${delAct ? `<button class="ib" data-a="${delAct}" data-v="${esc(id)}" aria-label="Удалить">${ic('trash')}</button>` : ''}<button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div></div>`;
const errBox = '<div class="banner bad" id="m-err" hidden style="margin-top:12px"></div>';
const ask = t => window.confirm(t);
// Выбор напоминания + подсказка, если системные уведомления ещё не разрешены.
// Новому делу ставятся напоминания по умолчанию из настроек. Если у дела нет времени, напоминания по умолчанию
// молча не сохраняются; ошибку показываем, только если напоминания выбрали вручную.
// Функция «Напоминания» убрана — полей нет, а сохранённые напоминания дела не трогаются (см. remKeep).
const remSel = (x, isNew) => {
  UI.remTouched = false; UI.remDropped = new Set();
  if (!isOn('notify')) return '';
  const cur = normRemind(x.remind) || (isNew ? S.cfg.settings.notify.defaultRemind : []);
  return `<div class="fl">Напоминания <span class="mu">— можно выбрать несколько</span></div><div class="chips" id="m-rems">${REMIND_OPTS.map(([m, n]) => `<button type="button" class="chip ${cur.includes(m) ? 'on' : ''}" data-a="rem-tog" data-v="${m}" aria-pressed="${cur.includes(m)}">${n}</button>`).join('')}</div><div class="mu xs" id="m-rpast" hidden style="margin-top:6px"></div>
  <label class="row sm" style="margin-top:10px;gap:8px"><input type="checkbox" id="m-imp" ${x.important ? 'checked' : ''} style="width:18px;height:18px"> Важное — напоминает и в тихие часы</label>`;
};
// Разовое дело или задача без повтора с датой и временем: напоминание, время которого уже прошло,
// выбрать нельзя (до начала 10 минут — «за 30 минут» недоступно). Регулярные дела и повторяющиеся задачи
// не ограничиваются: напоминание сработает в следующий раз. Возвращает true, если что-то пришлось снять.
const leftText = m => m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '') : m + ' мин';
function remPast() {
  const box = $('#m-rems'); if (!box) return false;
  const ev = !!$('#m-date'), k = ev ? val('m-date') : val('m-pd'), t = ev ? val('m-start') : val('m-ps');
  const one = val('m-kind') !== 'sched' && !($('#m-rep') && val('m-rep')) && isKey(k) && isTime(t);
  const st = one ? pastReminders(k, t) : null, dropped = [];
  $$('#m-rems .chip').forEach(b => {
    const p = !!st && !st.over && st.past.includes(+b.dataset.v);
    b.disabled = p; b.classList.toggle('past', p); b.title = p ? 'Это время уже прошло' : '';
    if (p && b.classList.contains('on')) { b.classList.toggle('on', false); b.setAttribute('aria-pressed', 'false'); dropped.push(b.textContent.toLowerCase()); (UI.remDropped = UI.remDropped || new Set()).add(+b.dataset.v); }
  });
  const h = $('#m-rpast');
  // «Снято» показываем, пока снятое напоминание остаётся в прошлом.
  const shown = st && !st.over ? REMIND_OPTS.filter(([m]) => UI.remDropped && UI.remDropped.has(m) && st.past.includes(m)).map(o => o[1].toLowerCase()) : [];
  if (h) {
    const txt = !st ? '' : st.over ? 'Время начала уже прошло — напоминания не придут.' : st.past.length ? `До начала ${leftText(st.left)} — более ранние напоминания недоступны.${shown.length ? ' Снято: ' + shown.join(', ') + '.' : ''}` : '';
    h.textContent = txt; h.hidden = !txt;
  }
  return dropped.length > 0;
}
const PAST_ERR = 'Время части напоминаний уже прошло — они сняты. Проверьте и нажмите «Сохранить» ещё раз.';
document.addEventListener('change', e => { if (e.target && ['m-date', 'm-start', 'm-pd', 'm-ps', 'm-rep'].includes(e.target.id)) remPast(); });
document.addEventListener('input', e => { if (e.target && ['m-date', 'm-start', 'm-pd', 'm-ps'].includes(e.target.id)) remPast(); });
// Пока форма открыта, время идёт: раз в полминуты проверяем ещё раз.
{ const iv = setInterval(() => { if ($('#m-rems')) remPast(); }, 30000); if (iv && iv.unref) iv.unref(); } // unref: не держит тесты в Node
const readRem = () => normRemind($$('#m-rems .chip.on').map(b => +b.dataset.v));
const remCheck = (remind, hasTime, msg) => { if (remind && !hasTime) return UI.remTouched ? err(msg, 'm-rems') : null; return remind; };
// Напоминания и «важное» из формы — или прежние значения, если функция «Напоминания» убрана.
const remFields = (old, hasTime, msg) => {
  if (!isOn('notify')) return { remind: old ? old.remind : null, important: !!(old && old.important) };
  const remind = remCheck(readRem(), hasTime, msg); if (remind === false) return null;
  return { remind, important: !!($('#m-imp') && $('#m-imp').checked) };
};
const remHint = () => isOn('notify') && notifyState() === 'default' ? `<div class="row wrap mu xs" style="margin-top:6px;gap:8px">Напоминание прозвенит в открытом приложении. Чтобы получать и системные уведомления — <button type="button" class="btn sm ghost" data-a="al-perm">${ic('bell')} разрешите их</button></div>` : '';
const findIn = (list, id) => S.cfg[list].find(x => x.id === id);
// У повторяющейся задачи после выполнения появилась следующая — сказать, на когда.
const doneToast = n => { if (n) toast('Готово. Следующий раз: ' + fmt(parseKey(n.due || n.plan.date), { day: 'numeric', month: 'long' }), 'ok'); };
const rerender = () => UI.render();

/* ---------- регулярное и разовое дело ---------- */
// Длина дела по началу и концу. Конец раньше начала — через полночь. Больше 12 часов — скорее всего, опечатка: переспросим.
export function longSpan(start, end) {
  if (!isTime(start) || !isTime(end)) return null;
  const d = mins(end) - mins(start), m = d < 0 ? d + 1440 : d, night = d < 0, long = m > 720;
  return { m, night, long, text: [night ? 'через полночь' : '', night || long ? Math.floor(m / 60) + ' ч' + (m % 60 ? ` ${m % 60} мин` : '') : ''].filter(Boolean).join(', ') };
}
const spanLine = () => { const e = $('#m-span'), x = longSpan(val('m-start'), val('m-end')); if (e) { e.textContent = x ? x.text : ''; e.className = 'sm ' + (x && x.long ? 'warn-t' : 'mu'); } };
document.addEventListener('input', e => { if (e.target && (e.target.id === 'm-start' || e.target.id === 'm-end')) spanLine(); });
// pre — заметка над формой (например, что распознано из быстрого ввода). day — день строки плана, из которой открыли дело.
export function schedForm(x, kind, pre = '', day = '') {
  const isEv = kind === 'event', n = !x.id, hide = v => (v ? ' hidden' : ''), more = !!(x.note || x.min || x.from || x.until || (x.type && x.type !== 'activity')), st = day && !n ? dayLog(day).s[x.id] || 0 : 0;
  openModal(`${formHead(n ? 'Новое дело' : 'Изменить', n ? '' : 'del-item', x.id)}${pre}
  <input type="hidden" id="m-kind" value="${kind}"><input type="hidden" id="m-id" value="${esc(x.id || '')}">
  <label class="fl" for="m-title">Название</label><input class="in" id="m-title" value="${esc(x.title || '')}" maxlength="120" autofocus>
  ${n && !pre ? `<div class="seg2" role="group" aria-label="Как часто">${[['event', 'Один раз'], ['sched', 'Каждую неделю']].map(([v, t]) => `<button type="button" class="${v === kind ? 'on' : ''}" data-a="m-kind" data-v="${v}" aria-pressed="${v === kind}">${t}</button>`).join('')}</div>` : ''}
  ${n || isEv ? `<div data-for="event"${hide(!isEv)}><label class="fl" for="m-date">Дата</label><input class="in" type="date" id="m-date" value="${esc(x.date || key(today()))}"></div>` : ''}
  ${n || !isEv ? `<div data-for="sched"${hide(isEv)}><div class="fl">Дни недели</div><div id="m-days">${dayChips(x.days || [], 'm-day')}</div></div>` : ''}
  <div class="grid g2"><div><label class="fl" for="m-start">Начало</label><input class="in" type="time" id="m-start" value="${esc(x.start || '')}"></div><div><label class="fl" for="m-end">Конец</label><input class="in" type="time" id="m-end" value="${esc(x.end || '')}"></div></div><div id="m-span" class="mu sm" aria-live="polite">${esc((longSpan(x.start || '', x.end || '') || {}).text || '')}</div>
  <label class="fl" for="m-cat">Категория</label><select class="in" id="m-cat">${catOptions(x.cat || 'other')}</select>
  ${dirField(x)}${remSel(x, n)}${remHint()}
  <details class="more" id="m-more"${more ? ' open' : ''}><summary>Ещё: ${isOn('minimum') ? 'минимум, ' : ''}отмечать или просто занято, заметка<span data-for="sched"${hide(isEv)}>, даты</span></summary>
  ${minField(x)}
  <label class="fl" for="m-type">Что с этим временем</label><select class="in" id="m-type">${opts(TYPES, x.type || 'activity')}</select>
  <div class="mu xs" style="margin-top:6px">«Отмечать» — дело с галочкой, входит в процент дня. «Просто занято» — работа, учёба: задачи на это время не ставятся, отмечать не нужно. «Отдых» — тоже без галочки.</div>
  ${n || !isEv ? `<div class="grid g2" data-for="sched"${hide(isEv)}><div><label class="fl" for="m-from">Действует с</label><input class="in" type="date" id="m-from" value="${esc(x.from || '')}"></div><div><label class="fl" for="m-until">Действует до</label><input class="in" type="date" id="m-until" value="${esc(x.until || '')}"></div></div>` : ''}
  <label class="fl" for="m-note">Заметка</label><textarea class="in" id="m-note" maxlength="500">${esc(x.note || '')}</textarea></details>
  ${day && !n && day <= key(today()) && (x.type || 'activity') === 'activity' ? `<button type="button" class="btn sm ghost" style="margin-top:12px" data-a="skip-item" data-close="1" data-d="${day}" data-v="${esc(x.id)}">${st === 2 ? 'Вернуть: снять «пропущено»' : day === key(today()) ? '✕ Сегодня не буду' : '✕ В этот день пропущено'}</button>` : ''}
  ${errBox}<div class="acts"><button class="btn p" data-a="save-item">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
  remPast(); spanLine();
}
on({
  'new-sched': () => schedForm({}, 'sched'),
  'new-event': el => schedForm({ date: el.dataset.d || key(today()) }, 'event'),
  'm-day': el => el.classList.toggle('on'),
  // «Один раз» или «Каждую неделю»: поля меняются на месте, набранное остаётся.
  'm-kind': el => {
    const v = el.dataset.v, k = $('#m-kind'); if (!k) return; k.value = v;
    $$('#modal .seg2 button').forEach(b => { const o = b.dataset.v === v; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); });
    $$('#modal [data-for]').forEach(b => { b.hidden = b.dataset.for !== v; });
    if (v === 'sched' && !chosenDays().length) { const d = parseKey(isKey(val('m-date')) ? val('m-date') : key(today())).getDay(), b = $(`#m-days button[data-v="${d}"]`); if (b) b.classList.add('on'); }
    remPast();
  },
  'edit-item': el => {
    const k = el.dataset.k, id = el.dataset.v;
    if (k === 'task') return taskForm(findIn('tasks', id));
    const x = findIn(k === 'event' ? 'events' : 'schedule', id); if (x) schedForm(x, k, '', el.dataset.d || '');
  },
  'save-item': el => {
    const force = !!(el && el.dataset && el.dataset.force), kind = val('m-kind'), id = val('m-id'), title = val('m-title'), start = val('m-start'), end = val('m-end');
    if (!title) return err('Введите название.', 'm-title');
    if (start && !isTime(start) || end && !isTime(end)) return err('Время указано неверно.', 'm-start');
    if (end && !start) return err('Укажите время начала.', 'm-start');
    if (start && end && mins(end) === mins(start)) return err('Конец совпадает с началом. Если дело идёт через полночь (например, сон 23:00–07:00), просто укажите конец раньше начала.', 'm-end');
    if (remPast()) return err(PAST_ERR, 'm-rems');
    const was = id && (findIn('events', id) || findIn('schedule', id)), sp = longSpan(start, end);
    if (sp && sp.long && !force && !(was && was.start === start && was.end === end)) return warnForce(`Дело длится ${sp.text.replace('через полночь, ', '')}: ${start}–${end}${sp.night ? ', через полночь' : ''}. Так и нужно? Если нет — поправьте время.`, 'save-item');
    const rf = remFields(id && (findIn('events', id) || findIn('schedule', id)), start, 'Для напоминания укажите время начала.'); if (!rf) return;
    const noT = !start && !id && !(el && el.dataset.notime);
    const base = { title, start, end, type: val('m-type'), cat: val('m-cat'), note: val('m-note'), ...rf };
    let made = null; const tie = x => { readDir(x); readMin(x); return made = x; };
    if (kind === 'event') {
      const date = val('m-date'); if (!isKey(date)) return err('Укажите дату.', 'm-date');
      if (noT) return askTime('save-item');
      const x = id && findIn('events', id); if (x) tie(Object.assign(x, base, { date })); else S.cfg.events.push(tie({ id: uid('e'), ...base, date }));
    } else {
      const days = chosenDays(); if (!days.length) return err('Выберите хотя бы один день.', 'm-days');
      const from = val('m-from'), until = val('m-until');
      if (from && until && until < from) return err('Дата окончания раньше даты начала.', 'm-until');
      if (noT) return askTime('save-item');
      const x = id && findIn('schedule', id); if (x) tie(Object.assign(x, base, { days, from, until })); else S.cfg.schedule.push(tie({ id: uid('s'), ...base, days, from, until }));
    }
    save(); closeModal(); toast('Сохранено', 'ok'); showNew(kind === 'event' ? 'event' : 'sched', made);
  },
  'del-item': el => {
    const id = el.dataset.v, list = findIn('events', id) ? 'events' : 'schedule';
    if (!ask('Удалить это дело? Отметки выполнения по нему останутся в истории.')) return;
    S.cfg[list] = S.cfg[list].filter(x => x.id !== id); save(); closeModal(); toast('Удалено'); rerender();
  },
  'tog-item': el => {
    const k = el.dataset.d, id = el.dataset.v;
    if (el.dataset.k === 'task') { const t = findIn('tasks', id); if (t) doneToast(setTaskDone(t, !t.done)); }
    else { const lg = dayLog(k, true); if (lg.s[id] === 1) delete lg.s[id]; else lg.s[id] = 1; showTip('marks', MARKS_TIP); }
    save(); refreshModalDay(); rerender();
  },
  // Решили не делать: ✕. Повторно — снять.
  'skip-item': el => { const lg = dayLog(el.dataset.d, true), id = el.dataset.v; if (lg.s[id] === 2) delete lg.s[id]; else lg.s[id] = 2; save(); if (el.dataset.close) closeModal(); else refreshModalDay(); rerender(); },
  'tog-habit': el => { const lg = dayLog(el.dataset.d, true), id = el.dataset.v; if (lg.h[id]) delete lg.h[id]; else lg.h[id] = 1; save(); refreshModalDay(); rerender(); }
});

/* ---------- окно дня ---------- */
UI.refreshDay = () => refreshModalDay();
function refreshModalDay() { if (UI.modal && UI.modal.day) { const m = $('#modal .modal'); if (m) m.innerHTML = dayModal(UI.modal.day); } }
on({
  'open-day': el => { UI.modal = { day: el.dataset.d }; openModal(dayModal(el.dataset.d), true); UI.modal = { day: el.dataset.d }; },
  'day-open-home': el => { UI.day = el.dataset.d; UI.tab = 'home'; closeModal(); rerender(); },
  'day-prev': () => { UI.day = key(addDays(parseKey(UI.day), -1)); rerender(); },
  'day-next': () => { UI.day = key(addDays(parseKey(UI.day), 1)); rerender(); },
  'day-today': () => { UI.day = key(today()); rerender(); },
  'wk-prev': () => { UI.weekOf = addDays(UI.weekOf, -7); UI.wIdx = 7; rerender(); },
  'wk-next': () => { UI.weekOf = addDays(UI.weekOf, 7); UI.wIdx = 0; rerender(); },
  'wk-now': () => { UI.weekOf = weekStart(today()); UI.wIdx = undefined; rerender(); },
  // Вид расписания: 1 день, 3 дня или неделя (запоминается для узкого и широкого экрана отдельно).
  'wk-n': el => { try { localStorage.setItem('wa3:sched-n:' + (window.matchMedia('(max-width:560px)').matches ? 'narrow' : 'wide'), el.dataset.v); } catch (e) {} rerender(); },
  'm-prev': () => { UI.month = new Date(UI.month.getFullYear(), UI.month.getMonth() - 1, 1); rerender(); },
  'm-next': () => { UI.month = new Date(UI.month.getFullYear(), UI.month.getMonth() + 1, 1); rerender(); },
  'm-now': () => { UI.month = new Date(today().getFullYear(), today().getMonth(), 1); rerender(); }
});

/* ---------- задачи ---------- */
// Повтор задачи: тип и его параметры; лишние поля скрываются при смене типа.
function repeatField(r) {
  r = normRepeat(r) || {};
  const k = r.k || '', on = v => (k === v ? '' : ' hidden');
  return `<div class="prev-sec"><div class="row between"><b>Повтор</b><span class="mu xs">после выполнения появится следующая</span></div>
    <select class="in" id="m-rep" style="margin-top:8px">${[['', 'Не повторять'], ['day', 'Каждый день'], ['week', 'По дням недели'], ['every', 'Каждые N дней'], ['month', 'Каждый месяц, в число']].map(([v, n]) => `<option value="${v}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <div id="m-rw" style="margin-top:8px"${on('week')}>${dayChips(r.days || [], 'm-day', 'data-g="rep"')}</div>
    <label class="row sm" id="m-rv" style="margin-top:8px;gap:8px"${on('every')}>каждые <input class="in t" type="number" min="2" max="365" id="m-rn" value="${r.n || 3}" style="width:90px"> дней</label>
    <label class="row sm" id="m-rm" style="margin-top:8px;gap:8px"${on('month')}>число <input class="in t" type="number" min="1" max="31" id="m-rd" value="${r.d || new Date().getDate()}" style="width:90px"> <span class="mu xs">если в месяце нет такого числа — последний день</span></label></div>`;
}
function readRepeat() {
  const k = val('m-rep'); if (!k) return null;
  if (k === 'week') return normRepeat({ k, days: $$('#m-rw button.on').map(b => +b.dataset.v) }) || err('Выберите дни недели для повтора.', 'm-rw');
  if (k === 'every') return normRepeat({ k, n: +val('m-rn') }) || err('Повтор: от 2 до 365 дней.', 'm-rep');
  if (k === 'month') return normRepeat({ k, d: +val('m-rd') }) || err('Число месяца — от 1 до 31.', 'm-rep');
  return normRepeat({ k });
}
// Раздел «Ещё» открыт, если в нём что-то заполнено (отличается от значений по умолчанию).
export const moreFilled = t => !!((t.priority && t.priority !== 2) || (t.duration && t.duration !== 30) || (t.cat && t.cat !== 'other') || t.goalId || t.dir || (t.sub && t.sub.length) || t.repeat);
export function taskForm(t = {}, pre = '') {
  const n = !t.id, goals = S.cfg.goals.map(g => `<option value="${esc(g.id)}"${g.id === t.goalId ? ' selected' : ''}>${esc(g.title)}</option>`).join('');
  openModal(`${formHead(n ? 'Новая задача' : 'Задача', n ? '' : 'del-task', t.id)}${pre}<input type="hidden" id="m-id" value="${esc(t.id || '')}">
  <label class="fl" for="m-title">Что сделать</label><input class="in" id="m-title" value="${esc(t.title || '')}" maxlength="160" autofocus>${actField(t)}
  <div class="grid g3"><div><label class="fl" for="m-pd">День</label><input class="in" type="date" id="m-pd" value="${esc(t.plan ? t.plan.date : '')}"></div><div><label class="fl" for="m-ps">Время</label><input class="in" type="time" id="m-ps" value="${esc(t.plan ? t.plan.start : '')}"></div><div><label class="fl" for="m-due">Срок</label><input class="in" type="date" id="m-due" value="${esc(t.due || '')}"></div></div>
  <div class="mu xs" style="margin-top:4px">День и время — когда делать, срок — до какого дня. Всё необязательно${isOn('autoplan') ? ', задачи можно распланировать автоматически' : ''}.</div>
  ${remSel(t, n)}${remHint()}<div id="m-free" class="chips" style="margin-top:8px"></div>
  <details class="more" id="m-more"${moreFilled(t) ? ' open' : ''}><summary>Ещё: приоритет, длительность, категория${isOn('goals') ? ', цель' : ''}${isOn('recur') ? ', повтор' : ''}${isOn('subtasks') ? ', подзадачи' : ''}</summary>
  <div class="grid g2"><div><label class="fl" for="m-pr">Приоритет</label><select class="in" id="m-pr">${opts(PRIORITY, t.priority || 2)}</select></div><div><label class="fl" for="m-dur">Длительность, мин</label><input class="in" type="number" min="5" max="600" step="5" id="m-dur" value="${t.duration || 30}"></div></div>
  <div class="grid g2"><div><label class="fl" for="m-cat">Категория</label><select class="in" id="m-cat">${catOptions(t.cat || 'other')}</select></div>${isOn('goals') ? `<div><label class="fl" for="m-goal">Цель</label><select class="in" id="m-goal"><option value="">— без цели —</option>${goals}</select></div>` : ''}</div>
  ${dirField(t)}
  ${isOn('recur') ? repeatField(t.repeat) : ''}
  ${isOn('subtasks') ? `<label class="fl" for="m-sub">Подзадачи — по одной в строке <span class="mu">(прогресс задачи считается по отмеченным)</span></label><textarea class="in" id="m-sub" rows="3" placeholder="Собрать данные&#10;Написать черновик">${esc((t.sub || []).map(x => x.t).join('\n'))}</textarea>` : ''}
  </details>
  ${errBox}<div class="acts"><button class="btn p" data-a="save-task">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
  showFree(); remPast();
}
function showFree() {
  const box = $('#m-free'); if (!box) return;
  const k = val('m-pd'), dur = +val('m-dur') || 30, id = val('m-id');
  if (!isKey(k)) { box.innerHTML = ''; return; }
  const fr = freeSlots(k, id).filter(([a, b]) => b - a >= dur);
  box.innerHTML = fr.length ? '<span class="mu xs" style="width:100%">Свободно в этот день:</span>' + fr.map(([a, b]) => `<button type="button" class="chip" data-a="pick-time" data-v="${hhmm(a)}">${hhmm(a)}–${hhmm(b)}</button>`).join('') : '<span class="mu xs">В этот день нет свободного окна такой длины.</span>';
}
on({
  'new-task': el => taskForm({ goalId: el.dataset.g || '' }),
  'edit-task': el => { const t = findIn('tasks', el.dataset.v); if (t) taskForm(t); },
  'pick-time': el => { $('#m-ps').value = el.dataset.v; },
  'rem-tog': el => {
    const on_ = !el.classList.contains('on');
    if (on_ && $$('#m-rems .chip.on').length >= 5) { toast('Можно выбрать до 5 напоминаний.'); return; }
    el.classList.toggle('on', on_); el.setAttribute('aria-pressed', on_); UI.remTouched = true;
  },
  'save-task': el => {
    const force = !!(el && el.dataset.force);
    const id = val('m-id'), title = val('m-title'), dur = Math.round(+val('m-dur')), due = val('m-due'), pd = val('m-pd'), ps = val('m-ps');
    if (!title) return err('Введите задачу.', 'm-title');
    if (!(dur >= 5 && dur <= 600)) { if ($('#m-more')) $('#m-more').open = true; return err('Длительность — от 5 до 600 минут.', 'm-dur'); }
    if (ps && !pd) return err('Укажите день для выбранного времени.', 'm-pd');
    if (pd && due && pd > due) return err('День выполнения позже срока.', 'm-pd');
    const old = id && findIn('tasks', id);
    if (remPast()) return err(PAST_ERR, 'm-rems');
    const rf = remFields(old, pd && ps, 'Для напоминания укажите день и время, когда делать задачу.'); if (!rf) return;
    if (pd && ps) {
      const st = S.cfg.settings;
      // Пересечение и выход за границы дня — предупреждения: их можно обойти кнопкой «Всё равно сохранить».
      const warns = [];
      if (mins(ps) < mins(st.dayStart) || mins(ps) + dur > mins(st.dayEnd)) warns.push(`Время вне вашего дня (${st.dayStart}–${st.dayEnd}).`);
      const c = conflict(pd, ps, dur, id); if (c) warns.push(`Пересекается с «${c.title}» (${c.start}${c.end ? '–' + c.end : ''}) с учётом запаса ${st.bufferMin} мин между делами.`);
      if (warns.length && !force) return warnForce(warns.join(' ') + ' Выберите свободное окно ниже — или сохраните так.', 'save-task');
    }
    const goalId = isOn('goals') ? val('m-goal') : (old ? old.goalId : '');
    let repeat = old ? old.repeat : null;
    if (isOn('recur')) { repeat = readRepeat(); if (repeat === false) return; }
    let sub = old ? old.sub || [] : [];
    if (isOn('subtasks')) sub = val('m-sub').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 30).map(x => sub.find(y => y.t === x) || { id: uid('st'), t: x, d: false });
    if (!ps && !id && !(el && el.dataset.notime)) return askTime('save-task');
    // Повторяющаяся задача без даты получает срок — ближайший день по правилу.
    const due2 = repeat && !due && !pd ? firstOnOrAfter(repeat, key(today())) : due;
    const data = { title, priority: +val('m-pr'), duration: dur, due: due2, cat: val('m-cat'), goalId, plan: pd ? { date: pd, start: ps } : null, ...rf, repeat, sub };
    let made = null; const t = id && findIn('tasks', id); if (t) { made = t; readDir(Object.assign(t, data)); readAct(t); } else { const x = { id: uid('t'), ...data, done: false, doneAt: 0, next: '' }; readDir(x); readAct(x); S.cfg.tasks.push(x); made = x; }
    save(); closeModal(); toast('Задача сохранена' + (repeat && isOn('recur') ? ' · повтор: ' + repeatText(repeat) : '') + (!pd && !due2 ? ' · в «Ждут своего дня»' : ''), 'ok'); showNew('task', made);
  },
  'del-task': el => { if (!ask('Удалить задачу?')) return; keepBadges(); S.cfg.tasks = S.cfg.tasks.filter(t => t.id !== el.dataset.v); save(); closeModal(); rerender(); },
  'tog-task': el => { const t = findIn('tasks', el.dataset.v); if (!t) return; doneToast(setTaskDone(t, !t.done)); save(); rerender(); },
  'tog-sub': el => { const t = findIn('tasks', el.dataset.t), x = t && (t.sub || []).find(y => y.id === el.dataset.v); if (!x) return; x.d = !x.d; if (t.sub.every(y => y.d) && !t.done) toast('Все пункты отмечены — можно отметить задачу выполненной', 'ok'); save(); rerender(); },
  'plan-today': el => { const t = findIn('tasks', el.dataset.v); if (t) { t.plan = { date: key(today()), start: '' }; save(); toast('Задача в плане на сегодня', 'ok'); rerender(); } },
  'unplan': el => { const t = findIn('tasks', el.dataset.v); if (t) { t.plan = null; save(); rerender(); } },
  'clear-done': () => { const n = S.cfg.tasks.filter(t => t.done).length; if (!ask(`Убрать ${n} ${plural(n, 'выполненную задачу', 'выполненные задачи', 'выполненных задач')} из списка?`)) return; keepBadges(); S.cfg.tasks = S.cfg.tasks.filter(t => !t.done); save(); rerender(); },
  'task-more': el => { UI.taskOpen = UI.taskOpen === el.dataset.v ? '' : el.dataset.v; rerender(); },
  'show-done': () => { UI.showDone = true; rerender(); }
});

/* ---------- автопланирование: сначала предпросмотр, потом подтверждение ---------- */
on({
  'autoplan': () => {
    const open = S.cfg.tasks.filter(t => !t.done && !t.plan);
    if (!open.length) { toast('Нет задач без плана. Добавьте задачу или снимите существующую с плана.'); return; }
    const r = autoPlan(14); UI.modal = { plan: r };
    const st = S.cfg.settings;
    openModal(`${formHead('Предложение планировщика')}
    <div class="mu sm">Задачи ставятся только в свободные окна вашего дня (${st.dayStart}–${st.dayEnd}), с запасом ${st.bufferMin} мин между делами, не больше ${st.maxTaskHours} ч задач в день. Перегруженные дни пропускаются. Отметьте, что принять.</div>
    ${r.res.length ? `<div class="items" style="margin-top:12px">${r.res.map((x, i) => `<label class="item"><input type="checkbox" class="ap" data-i="${i}" checked style="width:18px;height:18px"><div class="tm"><b>${esc(fmt(parseKey(x.plan.date), { day: 'numeric', month: 'short' }))}</b>${esc(x.plan.start)}–${hhmm(mins(x.plan.start) + x.task.duration)}</div><div class="grow"><div class="tt">${esc(x.task.title)}</div><div class="meta">${x.task.priority === 1 ? '<span class="tag bad">Высокий приоритет</span>' : ''}${x.late ? '<span class="tag warn">срок прошёл</span>' : x.task.due ? `<span>срок ${esc(fmt(parseKey(x.task.due), { day: 'numeric', month: 'short' }))}</span>` : ''}</div></div></label>`).join('')}</div>` : '<div class="banner" style="margin-top:12px">Ни одну задачу не удалось разместить.</div>'}
    ${r.skipped.length ? `<div class="prev-sec"><b>Не размещены</b>${r.skipped.map(x => `<div class="row between sm" style="padding:6px 0"><span>${esc(x.task.title)}</span><span class="tag warn">${esc(x.why)}</span></div>`).join('')}</div>` : ''}
    <div class="acts">${r.res.length ? `<button class="btn p" data-a="autoplan-ok">${ic('check')} Принять выбранное</button>` : ''}<button class="btn ghost" data-a="close">Отмена</button></div>`, true);
    UI.modal = { plan: r };
  },
  'autoplan-ok': () => {
    const r = UI.modal && UI.modal.plan; if (!r) return;
    let n = 0; $$('#modal .ap').forEach(c => { if (c.checked) { const x = r.res[+c.dataset.i]; x.task.plan = x.plan; n++; } });
    save(); closeModal(); toast(`Запланировано задач: ${n}`, 'ok'); rerender();
  }
});

/* ---------- цели ---------- */
function goalForm(g = {}) {
  const n = !g.id;
  openModal(`${formHead(n ? 'Новая цель' : 'Цель', n ? '' : 'del-goal', g.id)}<input type="hidden" id="m-id" value="${esc(g.id || '')}">
  <label class="fl" for="m-title">Цель</label><input class="in" id="m-title" value="${esc(g.title || '')}" maxlength="160" autofocus>
  <div class="grid g3"><div><label class="fl" for="m-hz">Горизонт</label><select class="in" id="m-hz">${opts(HORIZONS, g.horizon || 'month')}</select></div><div><label class="fl" for="m-pr">Приоритет</label><select class="in" id="m-pr">${opts(PRIORITY, g.priority || 2)}</select></div><div><label class="fl" for="m-due">Срок</label><input class="in" type="date" id="m-due" value="${esc(g.due || '')}"></div></div>
  <label class="fl" for="m-cat">Категория</label><select class="in" id="m-cat">${catOptions(g.cat || 'other')}</select>${dirField(g)}
  <label class="fl" for="m-steps">Шаги — по одному в строке (прогресс посчитается по выполненным шагам)</label><textarea class="in" id="m-steps" rows="5">${esc((g.steps || []).map(s => s.t).join('\n'))}</textarea>
  <label class="fl" for="m-note">Заметка</label><textarea class="in" id="m-note">${esc(g.note || '')}</textarea>
  ${errBox}<div class="acts"><button class="btn p" data-a="save-goal">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
on({
  'new-goal': () => goalForm(),
  'edit-goal': el => { const g = findIn('goals', el.dataset.v); if (g) goalForm(g); },
  'goal-filter': el => { UI.goalFilter = el.dataset.v; rerender(); },
  'save-goal': () => {
    const id = val('m-id'), title = val('m-title'); if (!title) return err('Введите цель.', 'm-title');
    const g = id && findIn('goals', id), old = g ? g.steps : [];
    const steps = val('m-steps').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 50).map(t => { const o = old.find(s => s.t === t); return o || { id: uid('st'), t, d: false }; });
    const data = { title, horizon: val('m-hz'), priority: +val('m-pr'), due: val('m-due'), cat: val('m-cat'), steps, note: val('m-note') };
    if (g) readDir(Object.assign(g, data)); else { const x = { id: uid('g'), ...data, progress: 0, touched: Date.now() }; readDir(x); S.cfg.goals.push(x); }
    save(); closeModal(); toast('Цель сохранена', 'ok'); rerender();
  },
  'del-goal': el => { if (!ask('Удалить цель? Задачи по ней останутся, но без привязки.')) return; const id = el.dataset.v; S.cfg.goals = S.cfg.goals.filter(g => g.id !== id); S.cfg.tasks.forEach(t => { if (t.goalId === id) t.goalId = ''; }); save(); closeModal(); rerender(); },
  'tog-step': el => { const g = findIn('goals', el.dataset.g), s = g && g.steps.find(x => x.id === el.dataset.v); if (s) { s.d = !s.d; g.touched = Date.now(); save(); rerender(); } }
});

/* ---------- привычки ---------- */
// mo — итог месяца, «Одно изменение» которого становится привычкой.
function habitForm(h = {}, mo = '') {
  const n = !h.id;
  openModal(`${formHead(n ? 'Новая привычка' : 'Привычка', n ? '' : 'del-habit', h.id)}<input type="hidden" id="m-id" value="${esc(h.id || '')}"><input type="hidden" id="m-mo" value="${esc(mo)}">
  <label class="fl" for="m-title">Привычка</label><input class="in" id="m-title" value="${esc(h.title || '')}" maxlength="120" autofocus>
  <label class="fl" for="m-week">Как часто</label><select class="in" id="m-week" data-c="h-week"><option value="">По дням недели</option>${[1, 2, 3, 4, 5, 6].map(i => `<option value="${i}"${h.week === i ? ' selected' : ''}>${timesText(i)}, в любые дни</option>`).join('')}</select>
  <div id="h-days"${h.week ? ' hidden' : ''}><div class="fl">Дни</div><div id="m-days">${dayChips(h.days || [0, 1, 2, 3, 4, 5, 6], 'm-day')}</div></div>
  <div class="mu xs" id="h-weekn" style="margin-top:6px"${h.week ? '' : ' hidden'}>Дни выбираете по ходу недели. Процент дня снизится, только если успеть уже нельзя. Напоминание, если поставите, приходит каждый день, пока не наберёте нужное число раз.</div>
  ${minField(h)}${dirField(h)}
  <div class="grid g2"><div><label class="fl" for="m-cat">Категория</label><select class="in" id="m-cat">${catOptions(h.cat || 'other')}</select></div>${isOn('notify') ? `<div><label class="fl" for="m-hra">Напомнить в</label><input class="in" type="time" id="m-hra" value="${esc(h.remindAt || '')}"></div>` : ''}</div>
  ${isOn('notify') ? `<div class="mu xs" style="margin-top:6px">В дни привычки в это время придёт «Пора: ${esc(h.title || 'привычка')}». Если привычка уже отмечена — не придёт. Пусто — без напоминания.</div>
  <label class="row sm" style="margin-top:10px;gap:8px"><input type="checkbox" id="m-imp" ${h.important ? 'checked' : ''} style="width:18px;height:18px"> Важное — напоминает и в тихие часы</label>` : ''}${remHint()}
  ${pauseField(h)}
  ${errBox}<div class="acts"><button class="btn p" data-a="save-habit">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
on({
  'new-habit': () => habitForm(),
  // «Одно изменение» месяца — в привычку: «Каждую неделю…» — раз в неделю, остальное — каждый день; в форме можно поправить.
  'ch-habit': el => { const r = S.cfg.months.find(m => m.id === el.dataset.v); if (r && r.change) habitForm({ title: r.change.slice(0, 120), ...(/^(каждую неделю|раз в неделю)/i.test(r.change) ? { week: 1 } : {}) }, r.id); },
  'edit-habit': el => { const h = findIn('habits', el.dataset.v); if (h) habitForm(h); },
  'save-habit': () => {
    const id = val('m-id'), title = val('m-title'), week = +val('m-week') || 0, days = week ? [0, 1, 2, 3, 4, 5, 6] : chosenDays();
    if (!title) return err('Введите привычку.', 'm-title'); if (!days.length) return err('Выберите хотя бы один день.', 'm-days');
    const h = id && findIn('habits', id), keep = !isOn('notify');
    const remindAt = keep ? (h ? h.remindAt : '') : val('m-hra'); if (remindAt && !isTime(remindAt)) return err('Время напоминания указано неверно.', 'm-hra');
    const data = { title, days, cat: val('m-cat'), remindAt, important: keep ? !!(h && h.important) : !!($('#m-imp') && $('#m-imp').checked) }; const was = h && h.week, x = h ? Object.assign(h, data) : { id: uid('h'), ...data };
    // Счёт раз — с сегодняшнего дня; сменили только число — с начала этой недели. Прошлые недели не пересчитываются.
    if (!week) { delete x.week; delete x.since; } else if (week !== was) { const m = key(weekStart(today())); x.since = was ? (x.since > m ? x.since : m) : key(today()); x.week = week; }
    readDir(x); readMin(x); if (!h) S.cfg.habits.push(x); else if (val('m-pause')) setPause(x, val('m-pause'));
    const mo = !h && val('m-mo') && S.cfg.months.find(m => m.id === val('m-mo')); if (mo) mo.hab = x.id;
    save(); closeModal(); toast('Сохранено', 'ok'); rerender();
  },
  'del-habit': el => { if (!ask('Удалить привычку? Отметки по ней останутся в истории.')) return; S.cfg.habits = S.cfg.habits.filter(h => h.id !== el.dataset.v); save(); closeModal(); rerender(); }
});

/* ---------- изменения через поля (data-c) ---------- */
export const CHANGES = {
  'h-week': el => { const d = $('#h-days'), n = $('#h-weekn'); d.hidden = !!el.value; n.hidden = !el.value; },
  'show-free': el => { UI.showFree = el.checked; rerender(); },
  'goal-progress': el => { const g = findIn('goals', el.dataset.v); if (g) { g.progress = +el.value; g.touched = Date.now(); save(); rerender(); } },
  'day-note': el => { const lg = dayLog(el.dataset.d, true); lg.note = el.value.slice(0, 1000); save(); toast('Заметка сохранена', 'ok'); },
  'stat-dummy': () => {}
};
on({ 'stat-n': el => { UI.statN = +el.dataset.v; rerender(); } });
document.addEventListener('change', e => { if (e.target && (e.target.id === 'm-pd' || e.target.id === 'm-dur')) showFree(); });

// Смена вида повтора в форме задачи — показать нужные поля.
document.addEventListener('change', e => {
  if (!e.target || e.target.id !== 'm-rep') return;
  const k = e.target.value;
  [['m-rw', 'week'], ['m-rv', 'every'], ['m-rm', 'month']].forEach(([id, v]) => { const x = $('#' + id); if (x) x.hidden = k !== v; });
});
