// Планирование: быстрый ввод одной строкой, перенос невыполненного, шаблоны дня.
import { $, esc, uid, key, today, parseKey, addDays, fmt, mins, toast, plural } from './util.js';
import { S, save, cat } from './store.js';
import { dayItems, itemState, counts, autoPlan } from './schedule.js';
import { findTime, guessCat, guessType, tidy } from './parse.js';
import { parseQuick, quickSummary } from './quick.js';
import { addQuick, doubt } from './quicksave.js';
import { repeatText } from './recur.js';
import { clash } from './tomorrow.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { shownIds, spreadDays } from './comeback.js';
import { UI, on, ACTIONS, toastUndo, openModal, closeModal, catDot } from './ui.js';
import { taskForm, schedForm, focusTime } from './forms.js';
import { NT, NT_WHY, showNew } from './notime.js';
import { ic } from './icons.js';

const short = k => fmt(parseKey(k), { day: 'numeric', month: 'short' });
const long = k => fmt(parseKey(k), { weekday: 'short', day: 'numeric', month: 'long' });

/* =========================================================================
   Быстрый ввод
   ========================================================================= */
const quickKinds = () => [['task', 'задачей', isOn('tasks')], ['event', 'разовым делом', isOn('schedule')], ['sched', 'регулярным делом', isOn('schedule')]].filter(k => k[2]);
export const canQuick = () => isOn('quick') && quickKinds().length > 0;
// Подсказка под строкой видна, когда поле активно, и первые три раза, пока человек не освоился.
const QUSED = 'wa3:q-used';
const qUsed = () => { try { return +localStorage.getItem(QUSED) || 0; } catch (e) { return 0; } };
// Пояснение — первые три дня, пока человек не освоился. Дальше в поле каждый раз новый пример.
const early = () => !S.cfg.hist.start || S.cfg.hist.start > key(addDays(today(), -3));
const qHint = () => qUsed() < 3 && S.cfg.tasks.length + S.cfg.events.length < 5;
const SAMPLES = ['завтра 19:00 тренировка', 'позвонить маме через 2 часа', 'пн ср пт 7:00 бег', 'отчёт до пятницы', 'в субботу убраться', 'каждый день в 22:00 чтение', 'в 7 вечера ужин с друзьями', 'йога 19-20'];
const sample = () => SAMPLES[(today().getDate() + qUsed()) % SAMPLES.length];
export function quickBar() {
  if (!isOn('quick') || !quickKinds().length) return '';
  return `<div class="card quick${qHint() ? ' hint' : ''}"><div class="row" style="gap:8px"><input class="in grow" id="q-in" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Например: ${sample()}" aria-label="Быстрый ввод одной строкой"><button class="btn p" data-a="q-go" aria-label="Разобрать и добавить">${ic('plus')}<span class="hide-sm"> Добавить</span></button>${rmX('quick')}</div>
    ${early() ? '<div class="mu xs qhint">Дата, время, повтор и напоминание распознаются на устройстве, без интернета. Понятную запись сохраню сразу, а если что-то неясно — открою форму.</div>' : ''}</div>`;
}
function openQuick(q, kind, why = '') {
  const kinds = quickKinds(); if (!kinds.length) return;
  if (!kinds.some(k => k[0] === kind)) kind = kinds[0][0];
  UI.quick = q;
  const parts = quickSummary(q), T = key(today());
  const lost = q.repeat && kind === 'task' && !isOn('recur') ? '<div class="mu xs" style="margin-top:6px">Повтор не сохранится: функция «Повторяющиеся задачи» убрана.</div>' : '';
  const pre = `<div class="banner" style="margin:0 0 6px">${ic('magic')}<div class="grow"><div>Распознано${parts.length ? ': <b>' + esc(parts.join(' · ')) + '</b>' : ' только название'}${q.repeat ? ' · повтор <b>' + esc(repeatText(q.repeat)) + '</b>' : ''}. ${esc(why || 'Проверьте и сохраните.')}</div>
    ${kinds.length > 1 ? `<div class="row wrap" style="gap:6px;margin-top:8px"><span class="mu xs">Сохранить как</span>${kinds.map(([v, n]) => `<button type="button" class="chip ${v === kind ? 'on' : ''}" data-a="q-kind" data-v="${v}">${n}</button>`).join('')}</div>` : ''}${lost}</div></div>`;
  const base = { title: q.title, cat: q.cat, remind: q.remind, important: q.important };
  if (kind === 'task') {
    const date = q.date || (q.start ? T : '');
    taskForm({ ...base, priority: q.priority, duration: q.duration || 30, due: q.due, plan: date && (q.start || !q.due) ? { date, start: q.start } : null, repeat: q.repeat }, pre);
  } else if (kind === 'event') schedForm({ ...base, type: q.type, date: q.date || T, start: q.start, end: q.end }, 'event', pre);
  else schedForm({ ...base, type: q.type, days: q.days.length ? q.days : [parseKey(q.date || T).getDay()], start: q.start, end: q.end }, 'sched', pre);
  // Напоминание назвали явно — если для него не хватает времени, форма скажет об этом, а не промолчит.
  UI.remTouched = !!q.remind;
  UI.formDirty = true; // строку человек уже набрал: случайное закрытие формы не должно её потерять
}
function quickGo(id = 'q-in') {
  const el = $('#' + id), text = el ? el.value.trim() : '';
  if (!text) { toast('Напишите, что добавить: например, «завтра 19:00 тренировка, напомни за 10 мин»'); if (el) el.focus(); return; }
  const q = parseQuick(text);
  // Название не распознано (например, «в пятницу») — открываем форму с исходным текстом, а не отказываем.
  if (!q.title) q.title = text.replace(/^\p{Ll}/u, c => c.toUpperCase()).slice(0, 160), q.unsure = q.unsure || 'Не понял, что сделать.';
  el.value = ''; if (id === 'qs-in') closeModal();
  try { localStorage.setItem(QUSED, qUsed() + 1); } catch (e) { /* нет хранилища */ }
  const why = doubt(q); if (why) { UI.quickWhy = why; openQuick(q, q.kind, why); return; }
  // Времени в строке нет — спрашиваем, а не сохраняем молча.
  if (!q.start) { askWhen(q); return; }
  quickSave(q);
}
function askWhen(q) {
  UI.quick = q;
  openModal(`<div class="card-h"><h2>${NT}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div id="nt-ask"><b>«${esc(q.title)}»</b><div class="mu sm" style="margin-top:6px">${isOn('schedule') ? NT_WHY : 'Можно указать время или сохранить так.'}</div></div>
    <div class="acts"><button class="btn p" data-a="nt-save">${ic('check')} Сохранить без времени</button><button class="btn" data-a="nt-form">${ic('clock')} Указать время</button></div>`);
  UI.formDirty = true; // строка уже набрана: случайное закрытие не должно её потерять
}
on({ 'nt-save': () => { const q = UI.quick; if (!q) return; closeModal(); quickSave(q); }, 'nt-form': () => { const q = UI.quick; if (q) { openQuick(q, q.kind, 'Укажите время и сохраните.'); focusTime(); } } });
function quickSave(q) {
  // Сохраняем и показываем, что получилось.
  const r = addQuick(q), list = { task: 'tasks', event: 'events', sched: 'schedule' }[r.kind]; save();
  const what = quickSummary(q).filter(x => x !== 'по дням недели'), rep = q.repeat || (r.kind === 'sched' ? { k: 'week', days: q.days } : null); if (rep) what.unshift(repeatText(rep));
  if (q.due && what.length) what[0] = 'срок ' + what[0];
  showNew(r.kind, r.x);
  // Задача без дня в плане не стоит — сказать, где она, и дать поставить на сегодня.
  const loose = r.kind === 'task' && !r.x.plan;
  toastUndo(`Добавлено: «${q.title}»${what.length ? ' · ' + what.join(' · ') : ''}${loose ? (r.x.due ? '' : ' · без даты') + '. Лежит в «Ждут своего дня»' : ''}`, () => { S.cfg[list] = S.cfg[list].filter(x => x.id !== r.id); save(); }, 'ok', `${loose ? `<button class="btn sm" data-a="q-today" data-v="${r.id}">На сегодня</button>` : ''}<button class="btn sm" data-a="q-edit" data-k="${r.kind}" data-v="${r.id}">${ic('edit')} Изменить</button>`);
}
on({
  'q-go': el => quickGo(el && el.dataset.s ? 'qs-in' : 'q-in'),
  // Большой плюс внизу: строка ввода появляется прямо над клавиатурой, под большим пальцем.
  'q-sheet': () => {
    openModal(`<div class="card-h"><h2>Добавить</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="chips qs">${SAMPLES.slice(0, 3).map(x => `<button type="button" class="chip" data-a="q-try" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:12px"><input class="in grow" id="qs-in" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Что и когда" aria-label="Что добавить" autofocus><button class="btn p" data-a="q-go" data-s="1" aria-label="Добавить">${ic('plus')}</button></div>
      <button class="btn sm ghost" style="margin-top:10px" data-a="${isOn('tasks') ? 'new-task' : 'new-event'}">Открыть полную форму</button>${isOn('place') ? ` <button class="btn sm ghost" style="margin-top:10px" data-a="place">${ic('magic')} Куда поставить?</button>` : ''}`);
    const i = $('#qs-in'); if (i && i.focus) i.focus();
  },
  'q-try': el => { const i = $('#qs-in'); if (i) { i.value = el.dataset.v; i.focus(); } },
  'q-edit': el => { document.querySelectorAll('.toast.act').forEach(e => e.remove()); ACTIONS['edit-item'](el); },
  'q-today': el => { document.querySelectorAll('.toast.act').forEach(e => e.remove()); ACTIONS['plan-today'](el); },
  'q-kind': el => { if (UI.quick) openQuick(UI.quick, el.dataset.v, UI.quickWhy); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && (e.target.id === 'q-in' || e.target.id === 'qs-in')) { e.preventDefault(); quickGo(e.target.id); } });

/* =========================================================================
   Перенос невыполненного
   ========================================================================= */
// Вечером (с времени вечернего итога, по умолчанию с 19:00) — что не сделано сегодня;
// всегда — задачи из «Пропущенного плана» (план на прошедший день, не выполнены).
export function carryItems(now = new Date()) {
  const c = S.cfg, T = key(today());
  const evening = mins(c.settings.notify.evening || '19:00') <= now.getHours() * 60 + now.getMinutes();
  const old = isOn('tasks') ? c.tasks.filter(t => !t.done && t.plan && t.plan.date < T).sort((a, b) => a.plan.date.localeCompare(b.plan.date)) : [];
  // Дела, время которых сегодня ещё не наступило, — не «не сделано».
  const nowM = now.getHours() * 60 + now.getMinutes();
  const L = evening ? dayItems(T).filter(it => counts(it) && itemState(T, it) === 0 && (it.kind === 'task' || it.kind === 'event') && (!it.start || mins(it.start) <= nowM)) : [];
  return { evening, old, tasks: L.filter(it => it.kind === 'task').map(it => it.ref), events: L.filter(it => it.kind === 'event').map(it => it.ref) };
}
export function carryCard() {
  if (!isOn('carry')) return '';
  const u = UI.carryUndo;
  if (u) return `<div class="card"><div class="row between wrap" style="gap:10px"><span>${ic('check')} ${esc(u.text)}</span><button class="btn sm" data-a="carry-undo">${ic('undo')} Отменить</button></div></div>`;
  const r = carryItems(), shown = shownIds(); r.old = r.old.filter(t => !shown.has(t.id));
  const n = r.old.length + r.tasks.length + r.events.length;
  if (!n) return '';
  const row = (x, when) => `<div class="row sm" style="gap:8px;padding:4px 0">${catDot(x.cat)}<span class="grow">${esc(x.title)}</span><span class="mu xs">${esc(when)}</span></div>`;
  const list = [...r.tasks.map(t => row(t, 'сегодня')), ...r.events.map(e => row(e, 'сегодня' + (e.start ? ' ' + e.start : ''))), ...r.old.map(t => row(t, 'план на ' + short(t.plan.date)))];
  const hasTasks = r.old.length + r.tasks.length > 0;
  return `<div class="card carry"><div class="card-h"><div><h2>Не сделано</h2><div class="mu xs" style="margin-top:3px">${[r.tasks.length + r.events.length ? `сегодня осталось: ${r.tasks.length + r.events.length}` : '', r.old.length ? `из пропущенного плана: ${r.old.length}` : ''].filter(Boolean).join(' · ')}</div></div>${rmX('carry')}</div>
    <div>${list.slice(0, 8).join('')}${list.length > 8 ? `<div class="mu xs">и ещё ${list.length - 8}</div>` : ''}</div>
    <div class="row wrap" style="margin-top:10px;gap:8px"><button class="btn p sm" data-a="carry" data-v="tomorrow">${ic('right')} Всё на завтра</button>${n > 1 ? `<button class="btn sm" data-a="carry" data-v="spread">${ic('cal')} Разнести по дням</button>` : ''}${hasTasks && isOn('autoplan') ? `<button class="btn sm" data-a="carry" data-v="slots">${ic('bolt')} Задачи — в свободные окна</button>` : ''}</div>
    <div class="mu xs" style="margin-top:6px">Задачи переносятся с тем же временем, разовые дела — на завтра в то же время. Регулярные дела не переносятся.${n > 1 ? ` «Разнести по дням» — не больше двух в день начиная ${r.evening ? 'с завтра' : 'с сегодня'}, важное раньше.` : ''}${hasTasks && isOn('autoplan') ? ' «В свободные окна» — планировщик сам найдёт время начиная с завтра.' : ''}</div></div>`;
}
const T_ = () => key(today());
function carry(mode, onlyOld) {
  const r = carryItems(), c = S.cfg, tm = key(addDays(today(), 1));
  const tasks = onlyOld ? r.old : [...r.tasks, ...r.old], events = onlyOld ? [] : r.events;
  if (!tasks.length && !events.length) { toast('Переносить нечего'); return; }
  const undo = { tasks: tasks.map(t => ({ id: t.id, plan: t.plan ? { ...t.plan } : null })), events: events.map(e => ({ id: e.id, date: e.date, start: e.start, end: e.end })) };
  let moved = 0, free = 0;
  if (mode === 'spread') {
    // Вечером — с завтрашнего дня, днём — с сегодняшнего. Время занято или уже прошло — ставим без времени.
    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes(), D = spreadDays([...tasks.map(t => ({ kind: 'task', id: t.id, d: t.plan ? t.plan.date : T_() })), ...events.map(e => ({ kind: 'event', id: e.id, d: e.date }))], addDays(today(), r.evening ? 1 : 0));
    const bad = (k, x, kind, s) => !!s && ((k === T_() && mins(s) <= nowM) || !!clash(k, x, kind));
    tasks.forEach(t => { const k = D[t.id], s = t.plan ? t.plan.start : ''; t.plan = { date: k, start: s }; if (bad(k, t, 'task', s)) t.plan.start = ''; moved++; });
    events.forEach(e => { e.date = D[e.id]; if (bad(e.date, e, 'event', e.start)) e.start = e.end = ''; moved++; });
  } else events.forEach(e => { e.date = tm; moved++; });
  if (mode === 'spread') { /* уже разнесли */ } else if (mode === 'slots') {
    const pr = autoPlan(14, { only: tasks.map(t => t.id), from: 1 });
    pr.res.forEach(x => { x.task.plan = x.plan; moved++; });
    pr.skipped.forEach(x => { x.task.plan = null; free++; });
  } else tasks.forEach(t => { t.plan = { date: tm, start: t.plan ? t.plan.start : '' }; moved++; });
  save();
  UI.carryUndo = { ...undo, text: `Перенесено: ${moved}` + (free ? `. Без окна (теперь в «Без плана»): ${free}` : '') };
  toast(UI.carryUndo.text, 'ok'); UI.render();
}
on({
  'carry': el => carry(el.dataset.v, el.dataset.o === 'old'),
  'carry-undo': () => {
    const u = UI.carryUndo; if (!u) return; const c = S.cfg;
    u.tasks.forEach(x => { const t = c.tasks.find(y => y.id === x.id); if (t) t.plan = x.plan; });
    u.events.forEach(x => { const e = c.events.find(y => y.id === x.id); if (e) Object.assign(e, { date: x.date, start: x.start, end: x.end }); });
    UI.carryUndo = null; save(); toast('Перенос отменён'); UI.render();
  }
});

/* =========================================================================
   Шаблоны дня
   ========================================================================= */
const tplSpan = t => { const L = t.items.filter(x => x.start).map(x => x.start).sort(); return L.length ? L[0] + '–' + (t.items.map(x => x.end || x.start).sort().pop()) : ''; };
// Дела дня, которые шаблон может заменить (регулярные и разовые; задачи не трогаются).
const dayDeeds = k => dayItems(k).filter(it => it.kind === 'sched' || it.kind === 'event');
export function tplButton(k) {
  return isOn('templates') && S.cfg.templates.length ? `<button class="btn sm ghost" data-a="tpl-pick" data-d="${k}" title="Применить шаблон дня">${ic('layers')} Шаблон</button>` : '';
}
// Плашка «Применён шаблон — Отменить» в плане дня.
export function tplUndoBar(k) {
  const u = S.cfg.tplUndo;
  return isOn('templates') && u && u.date === k ? `<div class="banner" style="margin:0 0 12px">${ic('layers')}<div class="grow">Применён шаблон «${esc(u.name)}».</div><button class="btn sm" data-a="tpl-undo">${ic('undo')} Отменить</button></div>` : '';
}
export function templatesCard() {
  if (!isOn('templates')) return '';
  const L = S.cfg.templates;
  return `<div class="card" id="tpls"><div class="card-h"><div><h2>Шаблоны дня</h2><div class="mu xs" style="margin-top:3px">Набор дел на день, который ставится на выбранную дату в одно касание. Применение можно отменить.</div></div>${''}</div>
    ${L.length ? `<div class="items">${L.map(t => `<div class="item"><span class="bd" style="background:var(--accent)"></span><div class="grow"><div class="tt">${esc(t.name)}</div><div class="meta"><span>${t.items.length} ${plural(t.items.length, 'дело', 'дела', 'дел')}</span>${tplSpan(t) ? `<span>${esc(tplSpan(t))}</span>` : ''}</div></div><button class="btn sm" data-a="tpl-pick" data-v="${esc(t.id)}" data-d="${UI.day}">Применить</button><button class="ib" data-a="tpl-edit" data-v="${esc(t.id)}" aria-label="Изменить шаблон">${ic('edit')}</button></div>`).join('')}</div>` : '<div class="mu sm">Шаблонов нет.</div>'}
    <div class="row wrap" style="margin-top:12px;gap:8px"><button class="btn sm" data-a="tpl-edit">${ic('plus')} Шаблон</button><button class="btn sm ghost" data-a="tpl-from-day" data-d="${UI.day}">${ic('layers')} Сохранить день ${esc(short(UI.day))} как шаблон</button></div></div>`;
}
// Выбор шаблона и дня. data-v — сразу этот шаблон.
function pickModal(k, id = '') {
  const L = S.cfg.templates;
  openModal(`<div class="card-h"><h2>Шаблон дня</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <label class="fl" for="tpl-date" style="margin-top:0">День</label><input class="in" type="date" id="tpl-date" value="${esc(k)}">
    <div class="stack" style="margin-top:12px">${L.filter(t => !id || t.id === id).map(t => `<button class="btn" style="justify-content:space-between;width:100%" data-a="tpl-apply" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="mu xs">${t.items.length} ${plural(t.items.length, 'дело', 'дела', 'дел')}${tplSpan(t) ? ' · ' + esc(tplSpan(t)) : ''}</span></button>`).join('')}</div>
    <div class="mu xs" style="margin-top:10px">Нажмите на шаблон — он сразу применится к выбранному дню. Если в этот день уже есть дела, спрошу: добавить или заменить.</div>`);
}
function applyTpl(id, k, mode) {
  const c = S.cfg, t = c.templates.find(x => x.id === id); if (!t) return;
  const deeds = dayDeeds(k);
  if (!mode && deeds.length) {
    openModal(`<div class="card-h"><h2>На ${esc(long(k))} уже есть дела</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="stack sm"><div>В этот день: ${deeds.slice(0, 6).map(d => '«' + esc(d.title) + '»').join(', ')}${deeds.length > 6 ? ' и ещё ' + (deeds.length - 6) : ''}.</div>
      <div><b>Добавить</b> — дела шаблона встанут рядом с ними. <b>Заменить</b> — разовые дела этого дня уберутся, регулярные в этот день не будут стоять (в другие дни останутся). Задачи не трогаются. Отменить можно одной кнопкой.</div></div>
      <div class="acts"><button class="btn p" data-a="tpl-apply" data-v="${esc(id)}" data-d="${k}" data-m="add">${ic('plus')} Добавить</button><button class="btn" data-a="tpl-apply" data-v="${esc(id)}" data-d="${k}" data-m="replace">${ic('repeat')} Заменить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
    return;
  }
  const u = { date: k, name: t.name, added: [], removed: [], skipped: [] };
  if (mode === 'replace') {
    u.removed = c.events.filter(e => e.date === k); c.events = c.events.filter(e => e.date !== k);
    deeds.filter(d => d.kind === 'sched').forEach(d => { const x = c.schedule.find(y => y.id === d.id); if (x) { x.skip = [...(x.skip || []), k]; u.skipped.push(x.id); } });
  }
  t.items.forEach(x => { const id2 = uid('e'); u.added.push(id2); c.events.push({ id: id2, title: x.title, cat: x.cat, type: x.type, date: k, start: x.start, end: x.end, note: '', remind: x.remind, important: x.important }); });
  c.tplUndo = u; save(); closeModal();
  UI.day = k; toast(`Шаблон «${t.name}» — ${short(k)}${mode === 'replace' ? ', с заменой' : ''}`, 'ok'); UI.render();
}
// Строки шаблона: «07:00-07:30 Зарядка» — время разбирается так же, как в импорте из файлов.
export function parseTplLines(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 40).map(l => {
    const tm = findTime(l), title = tidy(tm ? tm.strip : l);
    return title ? { title, cat: guessCat(title), type: guessType(title), start: tm ? tm.start : '', end: tm ? tm.end : '', remind: null, important: false } : null;
  }).filter(Boolean);
}
const tplLines = t => t.items.map(x => (x.start ? x.start + (x.end ? '-' + x.end : '') + ' ' : '') + x.title).join('\n');
function editModal(t) {
  openModal(`<div class="card-h"><h2>${t.id ? 'Шаблон' : 'Новый шаблон'}</h2><div class="row">${t.id ? `<button class="ib" data-a="tpl-del" data-v="${esc(t.id)}" aria-label="Удалить шаблон">${ic('trash')}</button>` : ''}<button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div></div>
    <input type="hidden" id="tpl-id" value="${esc(t.id || '')}">
    <label class="fl" for="tpl-name" style="margin-top:0">Название</label><input class="in" id="tpl-name" maxlength="60" value="${esc(t.name || '')}" placeholder="Например: День тренировки" autofocus>
    <label class="fl" for="tpl-items">Дела — по одному в строке: время и название</label><textarea class="in" id="tpl-items" rows="8" placeholder="07:00-07:30 Зарядка&#10;09:00-18:00 Работа&#10;19:00 Тренировка">${esc(tplLines(t))}</textarea>
    <div class="mu xs" style="margin-top:6px">Категория и тип («занятость», «отдых») подбираются по названию; после применения их можно поменять в самом деле.</div>
    <div class="banner bad" id="tpl-err" hidden style="margin-top:12px"></div>
    <div class="acts"><button class="btn p" data-a="tpl-save">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
on({
  'tpl-pick': el => { const k = el.dataset.d || UI.day; if (el.dataset.v && !S.cfg.templates.length) return; pickModal(k, el.dataset.v || ''); },
  'tpl-apply': el => { const k = el.dataset.d || ($('#tpl-date') && $('#tpl-date').value) || UI.day; if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) { toast('Выберите день', 'bad'); return; } applyTpl(el.dataset.v, k, el.dataset.m || ''); },
  'tpl-undo': () => {
    const c = S.cfg, u = c.tplUndo; if (!u) return;
    c.events = c.events.filter(e => !u.added.includes(e.id));
    u.removed.forEach(e => { if (!c.events.some(x => x.id === e.id)) c.events.push(e); });
    u.skipped.forEach(id => { const x = c.schedule.find(y => y.id === id); if (x) x.skip = (x.skip || []).filter(d => d !== u.date); });
    c.tplUndo = null; save(); toast(`Шаблон «${u.name}» отменён`); UI.render();
  },
  'tpl-edit': el => editModal((el.dataset.v && S.cfg.templates.find(t => t.id === el.dataset.v)) || { name: '', items: [] }),
  'tpl-from-day': el => { const k = el.dataset.d || UI.day, L = dayDeeds(k); if (!L.length) { toast('В этот день нет дел — нечего сохранять.'); return; } editModal({ name: 'Мой день', items: L.map(it => ({ title: it.title, cat: it.cat, type: it.type, start: it.start, end: it.end })) }); },
  'tpl-save': () => {
    const name = ($('#tpl-name').value || '').trim().slice(0, 60), items = parseTplLines($('#tpl-items').value), id = $('#tpl-id').value, e = $('#tpl-err');
    const fail = t => { e.textContent = t; e.hidden = false; };
    if (!name) return fail('Введите название шаблона.');
    if (!items.length) return fail('Добавьте хотя бы одно дело.');
    const c = S.cfg, old = id && c.templates.find(t => t.id === id);
    // Напоминания и «важное» сохраняются у дел, которые остались с тем же названием и временем.
    items.forEach(x => { const o = old && old.items.find(y => y.title === x.title && y.start === x.start); if (o) { x.remind = o.remind; x.important = o.important; x.cat = o.cat; x.type = o.type; } });
    if (old) Object.assign(old, { name, items }); else c.templates.push({ id: uid('tpl'), name, items });
    save(); closeModal(); toast('Шаблон сохранён', 'ok'); UI.render();
  },
  'tpl-del': el => { if (!window.confirm('Удалить шаблон?')) return; S.cfg.templates = S.cfg.templates.filter(t => t.id !== el.dataset.v); save(); closeModal(); UI.render(); }
});
export { cat };
