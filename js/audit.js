// Аудит времени: занятия обычного дня — «польза», «удовольствие» или «по привычке».
// Удовольствие — осознанный отдых, потерей не считается. Часть привычного времени можно отдать направлению.
// Хранится в cfg.audits: { id (день), date, items: [{ id, t, min, k }], give: { dir, min } }. Личное: в «Друзья» не попадает.
import { $, $$, esc, uid, key, parseKey, today, isKey, fmt, toast } from './util.js';
import { S, save } from './store.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { active } from './dirs.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

export const KINDS = { use: 'Польза', joy: 'Удовольствие', habit: 'По привычке' };
const IDEAS = ['Работа', 'Учёба', 'Дорога', 'Еда', 'Быт', 'Соцсети', 'Видео', 'Сериалы', 'Игры', 'Новости', 'Спорт', 'Общение'];
const LEN = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 540, 600, 720];
export const durM = m => { const h = Math.floor(m / 60); return [h ? h + ' ч' : '', m % 60 || !h ? m % 60 + ' мин' : ''].filter(Boolean).join(' '); };
const list = () => S.cfg.audits || (S.cfg.audits = []);
const byDate = () => [...list()].sort((a, b) => b.date.localeCompare(a.date));
export const lastAudit = () => byDate()[0] || null;
const date = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });

export function sums(a) { const r = { use: 0, joy: 0, habit: 0, all: 0 }; a.items.forEach(x => { r[x.k] += x.min; r.all += x.min; }); return r; }
// Сколько предложить отдать: четверть привычного времени, от 10 минут до часа. Меньше получаса — не трогаем.
export function giveMin(a) { const h = sums(a).habit; return h < 30 ? 0 : Math.max(10, Math.min(60, Math.round(h / 20) * 5)); }

function result(a) {
  const s = sums(a), m = giveMin(a), D = isOn('dirs') ? active() : [], top = a.items.filter(x => x.k === 'habit').sort((x, y) => y.min - x.min)[0];
  const given = a.give && (S.cfg.dirs.find(d => d.id === a.give.dir) || {}).title;
  let h = Object.keys(KINDS).map(k => `<div class="hbar au-b au-${k}"><span>${KINDS[k]}</span><div class="bar"><i style="width:${s.all ? Math.round(s[k] / s.all * 100) : 0}%"></i></div><b>${durM(s[k])}</b></div>`).join('');
  h += `<div class="sm" style="margin-top:10px">${s.habit ? `По привычке ушло <b>${durM(s.habit)}</b> из ${durM(s.all)}.${top ? ` Больше всего — ${esc(top.t)}.` : ''}` : 'По привычке в этот день не ушло ничего.'}${s.joy ? ' Удовольствие — это отдых, а не потеря.' : ''}</div>`;
  if (given) return h + `<div class="sm" style="margin-top:10px">${ic('check')} Вы отдали ${durM(a.give.min)} в день: ${esc(given)}.</div>`;
  if (!m || !isOn('dirs')) return h;
  return h + (D.length ? `<div class="sm" style="margin-top:12px">Отдать ${m} минут одному из направлений?</div><div class="chips" style="margin-top:8px">${D.map(d => `<button type="button" class="chip" data-a="au-give" data-id="${esc(a.id)}" data-v="${esc(d.id)}">${esc(d.title)}</button>`).join('')}</div><div class="mu xs" style="margin-top:8px">${isOn('habits') ? 'Появится ежедневная привычка, её можно изменить.' : 'Появится задача на сегодня.'}</div>`
    : `<div class="mu sm" style="margin-top:12px">Часть этого времени можно отдать тому, что для вас важно.</div><div class="acts2"><button class="btn sm" data-a="go" data-v="dirs">Выбрать направления</button></div>`);
}
export function auditCard() {
  if (!isOn('audit')) return ''; const L = byDate(), a = L[0];
  return `<div class="card" id="audit-card" style="margin-top:14px"><div class="card-h"><div><h2>Аудит времени</h2>${a ? `<div class="mu xs">${esc(date(a.date))}</div>` : ''}</div>${rmX('audit')}</div>
    ${a ? result(a) : '<div class="mu sm">Вспомните один обычный день и отметьте, что было с пользой, что в удовольствие, а что просто по привычке.</div>'}
    <div class="acts2"><button class="btn sm${a ? '' : ' p'}" data-a="au-new">${ic('clock')} ${a ? 'Разобрать другой день' : 'Разобрать день'}</button>${a ? `<button class="btn sm ghost" data-a="au-edit" data-v="${esc(a.id)}">${ic('edit')} Изменить</button>` : ''}</div>
    ${L.length > 1 ? `<details class="why"><summary>Прошлые дни: ${L.length - 1}</summary>${L.slice(1).map(x => `<div class="row between sm rv-r"><span class="grow">${esc(date(x.date))}<span class="mu xs"> · по привычке ${durM(sums(x).habit)}</span></span><button class="ib" data-a="au-edit" data-v="${esc(x.id)}" aria-label="Изменить">${ic('edit')}</button></div>`).join('')}</details>` : ''}</div>`;
}
// Строка в «Направлениях»: откуда взять время.
export const auditLink = () => !isOn('audit') || !active().length ? '' : `<div class="card mood"><div class="grow mu sm">Где взять на это время? Разберите один обычный день.</div><button class="btn sm" data-a="au-new">${ic('clock')} Аудит</button></div>`;

/* ---------- окно ---------- */
const rows = () => UI.audit.items.map(x => `<div class="au-r"><div class="row"><b class="grow sm">${esc(x.t)}</b><select class="in t" data-c="au-min" data-v="${esc(x.id)}" aria-label="Сколько времени: ${esc(x.t)}">${[...new Set([...LEN, x.min])].sort((a, b) => a - b).map(m => `<option value="${m}"${m === x.min ? ' selected' : ''}>${durM(m)}</option>`).join('')}</select><button type="button" class="ib" data-a="au-rm" data-v="${esc(x.id)}" aria-label="Убрать: ${esc(x.t)}">${ic('x')}</button></div>
  <div class="chips">${Object.keys(KINDS).map(k => `<button type="button" class="chip ${x.k === k ? 'on' : ''}" data-a="au-kind" data-v="${esc(x.id)}" data-k="${k}" aria-pressed="${x.k === k}">${KINDS[k]}</button>`).join('')}</div></div>`).join('') || '<div class="mu sm">Пока пусто. Нажмите на занятие ниже или впишите своё.</div>';
const ideas = () => IDEAS.filter(t => !UI.audit.items.some(x => x.t === t)).map(t => `<button type="button" class="chip" data-a="au-add" data-v="${t}">${ic('plus')} ${t}</button>`).join('');
const total = () => { const m = UI.audit.items.reduce((s, x) => s + x.min, 0); return m ? 'Отмечено ' + durM(m) : ''; };
function redraw() { UI.formDirty = true; const e = $('#au-err'); if (e) e.hidden = true; $('#au-list').innerHTML = rows(); $('#au-ideas').innerHTML = ideas(); $('#au-sum').textContent = total(); }
function open_(a) {
  UI.audit = a;
  openModal(`<div class="card-h"><h2>Аудит времени</h2><div class="row">${a.id ? `<button class="ib" data-a="au-del" data-v="${esc(a.id)}" aria-label="Удалить">${ic('trash')}</button>` : ''}<button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div></div>
    <div class="mu sm">Примерно, без секундомера. Удовольствие — то, что вы выбрали сами. По привычке — когда не заметили, как ушло время.</div>
    <label class="fl" for="au-date">Какой день</label><input class="in" type="date" id="au-date" max="${key(today())}" value="${esc(a.date)}">
    <div class="row between" style="margin-top:14px"><b>Занятия</b><span class="mu sm" id="au-sum">${total()}</span></div><div id="au-list">${rows()}</div>
    <div class="chips" id="au-ideas" style="margin-top:12px">${ideas()}</div>
    <div class="row" style="margin-top:10px;gap:8px"><input class="in grow" id="au-t" maxlength="60" placeholder="Своё занятие" aria-label="Своё занятие"><button type="button" class="btn" data-a="au-own">${ic('plus')} Добавить</button></div>
    <div class="banner bad" id="au-err" hidden style="margin-top:12px"></div>
    <div class="acts"><button class="btn p" data-a="au-save">${ic('check')} Готово</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
const err = t => { const e = $('#au-err'); e.textContent = t; e.hidden = false; e.scrollIntoView({ block: 'center' }); };
const add = t => { t = String(t).trim().slice(0, 60); if (!t) return; if (UI.audit.items.length >= 40) { toast('Хватит и этого: 40 занятий на день — предел.'); return; } UI.audit.items.push({ id: uid('u'), t, min: 60, k: '' }); redraw(); };
const item = el => UI.audit.items.find(x => x.id === el.dataset.v);
on({
  'au-new': () => open_({ id: '', date: key(today()), items: [] }),
  'au-edit': el => { const a = list().find(x => x.id === el.dataset.v); if (a) open_(JSON.parse(JSON.stringify(a))); },
  'au-add': el => add(el.dataset.v),
  'au-own': () => { const e = $('#au-t'); if (!e.value.trim()) { e.focus(); return; } add(e.value); e.value = ''; },
  'au-kind': el => { const x = item(el); if (x) { x.k = el.dataset.k; redraw(); } },
  'au-rm': el => { UI.audit.items = UI.audit.items.filter(x => x.id !== el.dataset.v); redraw(); },
  'au-save': () => {
    const own = $('#au-t').value.trim(); if (own) { add(own); $('#au-t').value = ''; }
    const a = UI.audit, d = $('#au-date').value, no = a.items.find(x => !x.k);
    if (!isKey(d) || d > key(today())) return err('Выберите день, который уже был или идёт сейчас.');
    if (!a.items.length) return err('Добавьте хотя бы одно занятие.');
    if (no) return err(`Отметьте, что это было: ${no.t}.`);
    if (a.items.reduce((s, x) => s + x.min, 0) > 1440) return err('Получилось больше 24 часов. Уменьшите время у некоторых занятий.');
    if (d !== a.id && list().some(x => x.id === d) && !window.confirm(`За ${date(d)} аудит уже есть. Заменить его?`)) return;
    const r = { id: d, date: d, items: a.items, ...(a.give ? { give: a.give } : {}) };
    S.cfg.audits = [...list().filter(x => x.id !== d && x.id !== a.id), r]; UI.audit = null; save(); UI.render();
    openModal(`<div class="card-h"><h2>Куда ушёл день</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>${result(r)}<div class="acts"><button class="btn" data-a="close">Закрыть</button></div>`);
  },
  'au-del': el => { const id = el.dataset.v, a = list().find(x => x.id === id); if (!a) return; S.cfg.audits = list().filter(x => x !== a); save(); closeModal(); UI.render(); toastUndo('Аудит удалён.', () => { if (!list().some(x => x.id === id)) list().push(a); save(); }); },
  // Отдать часть привычного времени: ежедневная привычка, связанная с направлением.
  'au-give': el => {
    const a = list().find(x => x.id === el.dataset.id), d = active().find(x => x.id === el.dataset.v); if (!a || !d || (a.give && S.cfg.dirs.some(x => x.id === a.give.dir))) return;
    const min = giveMin(a), title = `${d.title}: ${min} минут`, L = isOn('habits') ? 'habits' : 'tasks', id = uid(L[0]); if (!min) return;
    S.cfg[L].push(L === 'habits' ? { id, title, cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false, dir: d.id }
      : { id, title, cat: 'other', priority: 2, duration: min, due: '', goalId: '', plan: { date: key(today()), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0, act: 'do', dir: d.id });
    a.give = { dir: d.id, min }; save(); closeModal(); UI.render();
    toastUndo(L === 'habits' ? `Добавлена привычка «${title}».` : `Добавлена задача «${title}».`, () => { S.cfg[L] = S.cfg[L].filter(x => x.id !== id); delete a.give; save(); }, 'ok');
  }
});
export const AUCHANGES = { 'au-min': el => { const x = item(el); if (x) { x.min = +el.value; UI.formDirty = true; $('#au-sum').textContent = total(); } } };
