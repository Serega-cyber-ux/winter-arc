// Честный итог месяца: пять вопросов, рядом — факты за месяц, в конце одно изменение на следующий.
// Хранится в cfg.months: { id: 'ГГГГ-ММ', a: { вопрос: ответ }, change, done: день, skip, f: числа на день завершения }.
// chk: [{ d: день, v: 'yes' | 'part' | 'no', t: прежний текст, если упростили }] — раз в неделю: держится ли изменение.
// hab — привычка, которой стало изменение.
// Ответы личные: остаются на устройстве, уходят только в вашу зашифрованную синхронизацию и резервную копию.
import { $, $$, esc, key, parseKey, today, addDays, fmt, plural, toast } from './util.js';
import { S, save, dayLog } from './store.js';
import { dayProgress, dayActs, dayMet, avgOf, bestRun, habitDue, tripOn, dayOff } from './schedule.js';
import { goalProgress, goalTouched, focusSeconds } from './progress.js';
import { splitOf, kindOf } from './actprep.js';
import { lastAudit, sums, giveMin, durM } from './audit.js';
import { active } from './dirs.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { needsStart } from './start.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const T = () => key(today()), first = id => parseKey(id + '-01');
export const monthOf = k => k.slice(0, 7);
export const shift = (id, n) => { const d = first(id); return monthOf(key(new Date(d.getFullYear(), d.getMonth() + n, 1))); };
const lastDay = id => key(addDays(first(shift(id, 1)), -1));
const name = (id, year = true) => fmt(first(id), { month: 'long', ...(year ? { year: 'numeric' } : {}) }).replace(' г.', '');
const cap = s => s.replace(/^./, c => c.toUpperCase());
const list = () => S.cfg.months || (S.cfg.months = []);
const rec = id => list().find(x => x.id === id);
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`, times = n => `${n} ${plural(n, 'раз', 'раза', 'раз')}`;

/* ---------- факты ---------- */
export function monthFacts(id) {
  const c = S.cfg, t = T(), end = lastDay(id), to = end < t ? end : t, h = c.hist.start, from = h && h > id + '-01' ? h : id + '-01', D = [];
  for (let d = parseKey(from); key(d) <= to; d = addDays(d, 1)) D.push(key(d));
  const Q = D.map(k => dayProgress(k)), avg = avgOf(Q), met = D.filter(dayMet).length, a = +first(id), b = +first(shift(id, 1));
  const tasks = isOn('tasks') ? c.tasks.filter(x => x.done && x.doneAt >= a && x.doneAt < b).sort((x, y) => x.priority - y.priority || y.doneAt - x.doneAt) : [];
  if (isOn('actprep')) tasks.sort((x, y) => (kindOf(x) === 'prep') - (kindOf(y) === 'prep')); // сначала дела, потом подготовка
  // Откладывали: задачу переносили на другой день или закрыли позже срока.
  const moved = new Set(); Object.values(c.log).forEach(l => Object.keys(l.mv || {}).forEach(x => moved.add(x)));
  const habits = isOn('habits') ? c.habits.map(x => { const due = D.filter(k => habitDue(x, k) && (k < t || dayLog(k).h[x.id])); return { t: x.title, n: due.filter(k => dayLog(k).h[x.id]).length, of: due.length }; }).filter(x => x.of).sort((x, y) => y.n - x.n) : [];
  const dirs = isOn('dirs') ? active().map(d => ({ t: d.title, id: d.id, n: 0 })) : [];
  if (dirs.length) D.forEach(k => { const s = new Set(dayActs(k).filter(x => x.st === 1).map(x => x.dir)); dirs.forEach(d => { if (s.has(d.id)) d.n++; }); });
  const goals = isOn('goals') ? c.goals.map(g => ({ t: g.title, p: goalProgress(g), n: tasks.filter(x => x.goalId === g.id).length, on: goalTouched(g) >= a && goalTouched(g) < b })).filter(g => g.n || (g.on && g.p)) : [];
  return { id, days: D.filter(k => !((k === t || tripOn(k)) && !dayMet(k))).length, data: avg.days, met, p: avg.p, best: D.length ? bestRun(from, to) : 0, tasks, late: tasks.filter(x => moved.has(x.id) || (x.due && key(new Date(x.doneAt)) > x.due)), habits, dirs, goals, focus: isOn('focus') && D.length ? focusSeconds(from, to) : 0, split: splitOf(tasks) };
}
const names = (L, n = 5) => L.slice(0, n).map(x => esc(x.title)).join(' · ') + (L.length > n ? ` · и ещё ${L.length - n}` : '');
// Вопросы и факты к каждому: факты только из отметок, без оценок.
const ASK = [
  ['real', 'Что реально изменилось?', 'Не планы, а то, что уже по-другому', (f, w) => [f.days ? `Засчитано ${f.met} из ${f.days} ${plural(f.days, 'дня', 'дней', 'дней')}` : '', f.p === null ? '' : `Среднее по дням ${f.p}%${w && w.data >= 7 && w.p !== null ? `, месяцем раньше ${w.p}%` : ''}`, f.best ? `Самая длинная серия — ${days(f.best)}` : '', ...f.dirs.map(d => `${esc(d.t)}: ${d.n ? days(d.n) + ' с действием' : 'действий не было'}`)]],
  ['skill', 'Какие навыки я приобрёл?', 'Что теперь получается, а раньше нет', f => [...f.habits.filter(h => h.n).slice(0, 4).map(h => `${esc(h.t)} — ${times(h.n)} из ${h.of}`), f.focus >= 60 ? `Фокус: ${durM(Math.round(f.focus / 60))}` : '']],
  ['proj', 'Насколько продвинулись мои проекты?', 'Что можно показать или проверить', f => [...f.goals.slice(0, 5).map(g => `${esc(g.t)}: сейчас ${g.p}%${g.n ? `, задач сделано ${g.n}` : ''}`), isOn('actprep') && f.split.total ? `Сделано задач: действий ${f.split.act}, подготовки ${f.split.prep}` : '']],
  ['solved', 'Какие проблемы я решил?', 'Что больше не висит', f => [f.tasks.length ? `Сделано ${f.tasks.length} ${plural(f.tasks.length, 'задача', 'задачи', 'задач')}: ${names(f.tasks)}` : '']],
  ['late', 'Что я сделал из того, что раньше откладывал?', 'Даже если это мелочь', f => [f.late.length ? names(f.late) : '']]
];
const NONE = { real: 'Отметок за этот месяц нет.', skill: 'Отмеченных привычек нет.', proj: 'По целям движения не отмечено.', solved: 'Сделанных задач в списке нет.', late: 'Перенесённых или просроченных задач среди сделанных нет.' };
export function factsFor(q, f, w) { return ASK.find(x => x[0] === q)[3](f, w).filter(Boolean); }
// Варианты одного изменения — из того, что просело. Можно взять готовый или написать свой.
export function changeIdeas(f) {
  const L = [], weak = f.habits.filter(h => h.of >= 5 && h.n / h.of < .6).pop(), empty = f.dirs.find(d => !d.n), a = isOn('audit') && lastAudit(), m = a ? giveMin(a) : 0;
  if (empty) L.push(`Каждую неделю одно действие: ${empty.t}`);
  if (weak) L.push(`${weak.t}: в тяжёлый день — хотя бы минимум`);
  if (isOn('actprep') && f.split.total >= 3 && f.split.prep > f.split.act) L.push('Сначала сделать, потом смотреть и читать');
  if (m && !a.give) L.push(`${m} минут в день забрать у того, что делаю по привычке`);
  if (f.days >= 7 && f.met < f.days / 2) L.push('Каждый день одно действие, пусть маленькое');
  return L.slice(0, 3).map(x => x.slice(0, 200));
}

/* ---------- когда напомнить на главной: последний день месяца и первая неделя следующего ---------- */
export function monthDue() {
  const t = T(), m = monthOf(t), id = t === lastDay(m) ? m : +t.slice(8) <= 7 ? shift(m, -1) : ''; if (!id) return '';
  const r = rec(id); return (r && (r.done || r.skip)) || monthFacts(id).data < 7 ? '' : id;
}
export function monthCard() {
  if (!isOn('month') || needsStart()) return ''; const id = monthDue(); if (!id) return '';
  return `<div class="card hero" id="month-due"><h2>Итог: ${esc(name(id, false))}</h2><div class="mu sm" style="margin-top:4px">Пять вопросов и факты рядом. В конце — одно изменение на следующий месяц.</div><div class="acts2"><button class="btn p" data-a="mo-open" data-v="${id}">${ic('book')} Подвести итог</button><button class="btn ghost" data-a="mo-skip" data-v="${id}">Пропустить</button></div></div>`;
}
// Изменение, выбранное на этот месяц (или уже на следующий).
export function currentChange() { const m = monthOf(T()), r = [shift(m, -1), m].map(rec).find(x => x && x.done && x.change); return r ? { text: r.change, id: r.id, on: shift(r.id, 1) } : null; }
const HELD = { yes: 'держится', part: 'частично', no: 'не держится' }, dm = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });
// Пора спросить, держится ли изменение: через неделю после начала и дальше раз в неделю до конца месяца. В отпуск и отдых — нет.
export function changeDue() {
  const c = currentChange(); if (!c || dayOff(T())) return null;
  const r = rec(c.id), a = c.on + '-01', last = (r.chk || []).slice(-1)[0], from = last ? last.d : r.done > a ? r.done : a;
  return T() >= key(addDays(parseKey(from), 7)) ? c : null;
}
export function changeAsk() {
  if (!isOn('month') || needsStart()) return ''; const c = changeDue(); if (!c) return '';
  return `<div class="card" id="change-ask"><div class="card-h"><h2>Держится?</h2></div><div>${esc(c.text)}</div><div class="mu xs" style="margin-top:4px">Одно изменение на ${esc(name(c.on, false))}. Отвечайте как есть.</div><div class="row wrap" style="gap:8px;margin-top:10px">${[['yes', 'Держится'], ['part', 'Частично'], ['no', 'Нет']].map(([v, t]) => `<button class="btn sm" data-a="ch-set" data-v="${v}">${t}</button>`).join('')}</div></div>`;
}
// «Держалось: 2 из 3 проверок» — для итога месяца; '' — проверок не было.
export function heldText(r) {
  const L = (r && r.chk) || [], n = v => L.filter(x => x.v === v).length; if (!L.length) return '';
  return `Держалось: ${n('yes')} из ${L.length} ${plural(L.length, 'проверки', 'проверок', 'проверок')}${n('part') ? `, частично: ${n('part')}` : ''}`;
}
// Привычка, которой стало изменение; удалили её — снова можно добавить.
const habOf = r => (r.hab && S.cfg.habits.find(h => h.id === r.hab)) || null;
export function changeCard() {
  if (!isOn('month')) return ''; const c = currentChange(); if (!c || changeAsk()) return ''; const last = (rec(c.id).chk || []).slice(-1)[0], hab = habOf(rec(c.id));
  return `<div class="card" id="month-change"><div class="card-h"><h2>Одно изменение: ${esc(name(c.on, false))}</h2>${rmX('month')}</div><div>${esc(c.text)}</div>${last ? `<div class="mu xs" style="margin-top:4px">${esc(dm(last.d))}: ${last.t ? 'упростили' : HELD[last.v]}</div>` : ''}${!isOn('habits') ? '' : hab ? `<div class="mu xs" style="margin-top:4px">Отмечается в «Привычках»</div>` : `<button class="btn sm" style="margin-top:10px" data-a="ch-habit" data-v="${esc(c.id)}">${ic('habit')} Сделать привычкой</button>`}</div>`;
}
export function monthStats() {
  if (!isOn('month')) return ''; const L = list().filter(x => x.done).sort((a, b) => b.id.localeCompare(a.id)), m = monthOf(T()), cur = rec(m);
  return `<div class="card" id="month-card" style="margin-top:14px"><div class="card-h"><h2>Итог месяца</h2>${rmX('month')}</div>${L.length ? L.slice(0, UI.moAll ? 240 : 3).map(x => `<div class="row between rv-r"><div class="grow"><b class="sm">${esc(cap(name(x.id)))}</b>${x.f ? `<div class="mu xs">засчитано ${x.f.met} из ${x.f.days}${x.f.p === null ? '' : ` · среднее ${x.f.p}%`}</div>` : ''}${x.change ? `<div class="sm mo-c">${esc(x.change)}</div>` : ''}</div><button class="btn sm ghost" data-a="mo-open" data-v="${x.id}">Открыть</button></div>`).join('') : '<div class="mu sm">Пять честных вопросов, рядом — ваши отметки за месяц. Ответы видите только вы.</div>'}
    <div class="acts2">${cur && cur.done ? '' : `<button class="btn sm" data-a="mo-open" data-v="${m}">${ic('book')} ${cur && !cur.skip ? 'Продолжить' : 'Подвести'}: ${esc(name(m, false))}</button>`}${L.length > 3 && !UI.moAll ? '<button class="btn sm ghost" data-a="mo-all">Все итоги</button>' : ''}</div></div>`;
}

/* ---------- окно ---------- */
function open_(id) {
  const m = monthOf(T()), low = monthOf(S.cfg.hist.start || T()), r = rec(id) || {}, a = r.a || {}, f = monthFacts(id), w = monthFacts(shift(id, -1)), was = rec(shift(id, -1)), I = changeIdeas(f), can = n => shift(id, n) <= m && shift(id, n) >= low;
  UI.moId = id;
  openModal(`<div data-auto></div><div class="card-h"><div><h2>Итог месяца</h2><div class="row mo-n"><button class="ib" data-a="mo-go" data-v="${shift(id, -1)}" aria-label="Прошлый месяц"${can(-1) ? '' : ' disabled'}>${ic('left')}</button><b class="sm">${esc(cap(name(id)))}</b><button class="ib" data-a="mo-go" data-v="${shift(id, 1)}" aria-label="Следующий месяц"${can(1) ? '' : ' disabled'}>${ic('right')}</button></div></div><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">${id === m && T() !== lastDay(id) ? 'Месяц ещё идёт: факты на сегодня. ' : ''}Пишите коротко и как есть. Можно ответить не на всё. Текст сохраняется сам, видите его только вы.</div>
    ${was && was.done && was.change ? `<div class="prev-sec sm"><span class="mu">Вы хотели изменить:</span> <b>${esc(was.change)}</b>${heldText(was) ? `<div class="mu xs" style="margin-top:4px">${heldText(was)}</div>` : ''}</div>` : ''}
    ${ASK.map(([q, t, ph]) => { const L = factsFor(q, f, w); return `<div class="prev-sec"><label class="mo-q" for="mo-${q}">${t}</label><div class="mo-f">${L.length ? L.map(x => `<div>${x}</div>`).join('') : `<div class="mu">${NONE[q]}</div>`}</div><textarea class="in" id="mo-${q}" data-mq="${q}" rows="2" maxlength="1000" placeholder="${ph}">${esc(a[q] || '')}</textarea></div>`; }).join('')}
    <div class="prev-sec"><label class="mo-q" for="mo-ch">Одно изменение: ${esc(name(shift(id, 1), false))}</label><div class="mu xs" style="margin:3px 0 8px">Одно, не пять. Такое, чтобы через месяц было ясно, получилось или нет.</div>${I.length ? `<div class="chips qs" style="margin-bottom:8px">${I.map(x => `<button type="button" class="chip" data-a="mo-idea">${esc(x)}</button>`).join('')}</div>` : ''}<input class="in" id="mo-ch" data-mq="change" maxlength="200" value="${esc(r.change || '')}" placeholder="Например, ложиться до 23:30"></div>
    <div class="banner bad" id="mo-err" hidden style="margin-top:12px"></div>
    <div class="acts"><button class="btn p" data-a="mo-done">${ic('check')} ${r.done ? 'Сохранить' : 'Завершить итог'}</button><button class="btn ghost" data-a="mo-close">${r.done ? 'Закрыть' : 'Дописать позже'}</button></div>`, true);
}
// Записать набранное. Пустой незаконченный итог не хранится.
function keep() {
  const F = $$('#modal [data-mq]'); if (!F.length || !UI.moId) return null;
  const id = UI.moId, a = {}; let change = ''; F.forEach(e => { const v = e.value.trim(); if (e.dataset.mq === 'change') change = v.slice(0, 200); else if (v) a[e.dataset.mq] = v.slice(0, 1000); });
  let r = rec(id); const any = change || Object.keys(a).length;
  if (!r) { if (!any) return null; r = { id, a: {}, change: '', done: '' }; list().push(r); }
  if (!any && !r.done && !r.skip) { S.cfg.months = list().filter(x => x !== r); save(); return null; }
  if (JSON.stringify([r.a, r.change]) !== JSON.stringify([a, change])) { r.a = a; r.change = change; if (any) delete r.skip; save(); }
  return r;
}
let timer = 0;
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', e => { if (e.target && e.target.dataset && e.target.dataset.mq) { clearTimeout(timer); timer = setTimeout(keep, 700); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
}
on({
  'ch-set': el => {
    const c = changeDue(); if (!c) return; const r = rec(c.id), v = el.dataset.v, x = { d: T(), v }; r.chk = [...(r.chk || []), x]; save(); UI.render();
    const undo = () => { const q = rec(c.id); if (!q || !q.chk) return; q.chk = q.chk.filter(y => y.d !== x.d); if (!q.chk.length) delete q.chk; save(); UI.render(); };
    if (v !== 'no') { toastUndo(v === 'yes' ? 'Отлично, записано.' : 'Записано. Частично — тоже движение.', undo); return; }
    openModal(`<div class="card-h"><h2>Сделать проще?</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div class="mu sm">Не держится — чаще всего значит, что шаг слишком большой. Уменьшите его так, чтобы получалось даже в плохой день.</div>
      <label class="fl" for="ch-new">Одно изменение: ${esc(name(c.on, false))}</label><input class="in" id="ch-new" maxlength="200" value="${esc(c.text)}"><input type="hidden" id="ch-id" value="${esc(c.id)}">
      <div class="acts"><button class="btn p" data-a="ch-ok">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Оставить как есть</button></div>`);
  },
  'ch-ok': () => {
    const r = rec($('#ch-id').value), t = $('#ch-new').value.trim().slice(0, 200), x = r && (r.chk || []).slice(-1)[0]; if (!r || !x) return closeModal();
    if (!t) { $('#ch-new').focus(); return; } if (t === r.change) return closeModal();
    const was = r.change, h = habOf(r), ren = h && h.title === was.slice(0, 120); x.t = was; r.change = t; if (ren) h.title = t.slice(0, 120); save(); closeModal(); UI.render(); toastUndo(ren ? 'Стало проще. Привычку тоже переименовали.' : 'Стало проще.', () => { const q = rec(r.id), y = q && (q.chk || []).slice(-1)[0]; if (!q) return; if (y) delete y.t; q.change = was; const g = ren && habOf(q); if (g) g.title = was.slice(0, 120); save(); UI.render(); });
  },
  'mo-open': el => open_(el.dataset.v),
  'mo-go': el => { keep(); open_(el.dataset.v); },
  'mo-all': () => { UI.moAll = true; UI.render(); },
  'mo-skip': el => { const id = el.dataset.v, r = rec(id); if (r) r.skip = 1; else list().push({ id, a: {}, change: '', done: '', skip: 1 }); save(); UI.render(); toast(isOn('stats') ? 'Хорошо. Вернуться можно в «Статистике».' : 'Хорошо, пропустим.'); },
  'mo-idea': el => { const e = $('#mo-ch'); e.value = el.textContent; keep(); },
  'mo-close': () => { keep(); closeModal(); UI.render(); },
  'mo-done': () => {
    const err = (t, id) => { const e = $('#mo-err'); e.textContent = t; e.hidden = false; const f = $('#' + id); f.after(e); f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); }, r = keep();
    if (!r || !Object.keys(r.a).length) return err('Ответьте хотя бы на один вопрос.', 'mo-real');
    if (!r.change) return err('Выберите одно изменение на следующий месяц.', 'mo-ch');
    const f = monthFacts(r.id), again = r.done; r.done = r.done || T(); r.f = { met: f.met, days: f.days, p: f.p, best: f.best, tasks: f.tasks.length };
    save(); closeModal(); UI.render(); toast(again ? 'Сохранено' : 'Итог сохранён. Дальше — одно изменение.', 'ok');
  }
});
