// Три направления года: не больше трёх активных. Привычки, дела, цели и задачи связываются с направлением полем dir.
// Личное: в «Друзьях» не показывается, наружу уходит только в зашифрованной синхронизации.
import { $, $$, esc, uid, key, today, parseKey, fmt, plural, toast } from './util.js';
import { S, save } from './store.js';
import { dayActs, dirOf } from './schedule.js';
import { isOn } from './features.js';
import { rmBtn } from './featureui.js';
import { seen, needsStart } from './start.js';
import { UI, on, head, openModal, closeModal, emptyBox, toastUndo } from './ui.js';
import { ic } from './icons.js';

export const MAX = 3;
const all = () => S.cfg.dirs || (S.cfg.dirs = []);
export const active = () => all().filter(d => d.state === 'active');
const find = id => all().find(d => d.id === id);
const date = k => fmt(parseKey(k), { day: 'numeric', month: 'long', year: 'numeric' });
const LISTS = [['habits', 'habits'], ['schedule', 'schedule'], ['events', 'schedule'], ['goals', 'goals'], ['tasks', 'tasks']];

/* ---------- поле «Направление» в формах привычек, дел, целей и задач ---------- */
export function dirField(x = {}) {
  if (!isOn('dirs')) return '';
  const A = active(), cur = x.dir && find(x.dir), L = cur && !A.includes(cur) ? [...A, cur] : A; if (!L.length) return '';
  return `<label class="fl" for="m-dir">Направление</label><select class="in" id="m-dir"><option value="">— без направления —</option>${L.map(d => `<option value="${esc(d.id)}"${d.id === x.dir ? ' selected' : ''}>${esc(d.title)}</option>`).join('')}</select>`;
}
// Записать выбранное в форме. Поля нет — прежняя связь остаётся.
export function readDir(x) { const e = $('#m-dir'); if (!e) return; if (e.value) x.dir = e.value; else delete x.dir; }
export const minField = (x = {}) => isOn('minimum') ? `<label class="fl" for="m-min">Минимум на тяжёлый день</label><input class="in" id="m-min" maxlength="120" value="${esc(x.min || '')}" placeholder="Например, 10 минут вместо часа">` : '';
export function readMin(x) { const e = $('#m-min'); if (!e) return; const v = e.value.trim().slice(0, 120); if (v) x.min = v; else delete x.min; }
export const dirTag = x => { if (!isOn('dirs')) return ''; const d = find(dirOf(x)); return d && d.state === 'active' ? `<span class="tag dir" title="Направление">${esc(d.title)}</span>` : ''; };

/* ---------- раздел ---------- */
const N = { habits: ['привычка', 'привычки', 'привычек'], schedule: ['регулярное дело', 'регулярных дела', 'регулярных дел'], goals: ['цель', 'цели', 'целей'], tasks: ['открытая задача', 'открытые задачи', 'открытых задач'] };
const linked = id => Object.keys(N).filter(L => isOn(L)).map(L => [L, S.cfg[L].filter(x => dirOf(x) === id && !(L === 'tasks' && x.done)).length]).filter(x => x[1]).map(([L, n]) => `${n} ${plural(n, ...N[L])}`);
const card = d => {
  const L = linked(d.id), A = dayActs(key(today())).filter(x => x.dir === d.id), done = A.some(x => x.st === 1), on_ = d.state === 'active';
  return `<div class="card dirc"><div class="card-h"><div class="grow"><h2>${esc(d.title)}</h2>${d.goal ? `<div class="sm" style="margin-top:3px">${esc(d.goal)}</div>` : ''}</div>${on_ ? `<span class="tag ${done ? 'ok' : ''}">${done ? 'сегодня сделано' : A.length ? 'сегодня ещё нет' : 'сегодня не стоит'}</span>` : `<span class="tag ${d.state === 'done' ? 'ok' : ''}">${d.state === 'done' ? 'завершено' : 'в архиве'}</span>`}</div>
    ${d.why ? `<div class="mu xs">Почему это важно мне</div><div class="sm">${esc(d.why)}</div>` : ''}${d.measure ? `<div class="mu xs" style="margin-top:8px">Как пойму, что получилось</div><div class="sm">${esc(d.measure)}</div>` : ''}
    ${on_ && d.mine === 'no' ? `<div class="banner" style="margin:10px 0 0"><div class="grow sm">Вы отметили, что эта цель скорее навязана. Подумайте, нужна ли она вам.</div></div>` : ''}
    <div class="mu xs" style="margin-top:10px">${on_ ? `${L.length ? L.join(' · ') : 'Действий пока нет — нажмите «Изменить» и выберите, что вы для этого делаете'}. С ${esc(date(d.created))}, ориентир — год.` : `${esc(date(d.created))}${d.closed ? ' — ' + esc(date(d.closed)) : ''}`}</div>
    <div class="acts2">${on_ ? `<button class="btn sm" data-a="dir-edit" data-v="${esc(d.id)}">${ic('edit')} Изменить</button><button class="btn sm ghost" data-a="dir-close" data-m="done" data-v="${esc(d.id)}">${ic('check')} Завершить</button><button class="btn sm ghost" data-a="dir-close" data-m="arch" data-v="${esc(d.id)}">В архив</button>`
    : `<button class="btn sm" data-a="dir-back" data-v="${esc(d.id)}">${ic('undo')} Вернуть</button><button class="btn sm ghost" data-a="dir-del" data-v="${esc(d.id)}">${ic('trash')} Удалить</button>`}</div></div>`;
};
export function viewDirs() {
  const A = active(), O = all().filter(d => d.state !== 'active').sort((a, b) => (b.closed || '').localeCompare(a.closed || ''));
  let h = head('Направления', 'До трёх главных на год. Начать можно в любой день.', `<button class="btn p" data-a="dir-new">${ic('plus')} Направление</button>${rmBtn('dirs')}`);
  h += A.length ? A.map(card).join('') : `<div class="card">${emptyBox('goal', 'Выберите от одного до трёх: например, тело, деньги, навык. Одного действия в день по любому из них хватит, чтобы день был засчитан.', `<button class="btn p" data-a="dir-new">${ic('plus')} Выбрать первое</button>`)}</div>`;
  if (O.length) h += `<details class="more" id="dir-arch"${UI.dirArch ? ' open' : ''}><summary>Завершённые и архив: ${O.length}</summary>${O.map(card).join('')}</details>`;
  return h;
}

/* ---------- форма ---------- */
const TYPES_ = [['habits', 'habits'], ['schedule', 'schedule']];
const linkables = () => TYPES_.filter(([, f]) => isOn(f)).flatMap(([L]) => S.cfg[L].filter(x => L === 'habits' || (x.type || 'activity') === 'activity').map(x => ({ L, x })));
const area = (id, label, v, ph, max) => `<label class="fl" for="${id}">${label}</label><textarea class="in" id="${id}" rows="2" maxlength="${max}" placeholder="${ph}">${esc(v || '')}</textarea>`;
function form(d = {}) {
  const n = !d.id, K = linkables();
  openModal(`<div class="card-h"><h2>${n ? 'Новое направление' : 'Направление'}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><input type="hidden" id="d-id" value="${esc(d.id || '')}">
    <label class="fl" for="d-title">Название</label><input class="in" id="d-title" maxlength="60" value="${esc(d.title || '')}" placeholder="Например, тело">
    ${area('d-goal', 'Цель на год', d.goal, 'Чего вы хотите добиться', 300)}
    ${area('d-why', 'Почему это важно лично мне', d.why, 'Своими словами, это видите только вы', 500)}
    ${area('d-measure', 'Измеримый результат', d.measure, 'Число или факт, который можно проверить', 300)}
    <div class="fl">Это ваша цель или её навязал интернет?</div><div class="chips" id="d-mine">${[['yes', 'Моя'], ['no', 'Скорее навязана']].map(([v, t]) => `<button type="button" class="chip ${d.mine === v ? 'on' : ''}" data-a="dir-mine" data-v="${v}" aria-pressed="${d.mine === v}">${t}</button>`).join('')}</div><div class="mu sm" id="d-note" ${d.mine === 'no' ? '' : 'hidden'} style="margin-top:8px">Сохранить можно, но место из трёх займёт чужая цель. Попробуйте переписать её под себя.</div>
    ${K.length ? `<div class="fl">Что вы для этого делаете</div><div class="chips" id="d-links">${K.map(({ L, x }) => { const o = !!d.id && x.dir === d.id; return `<button type="button" class="chip ${o ? 'on' : ''}" data-a="dir-link" data-l="${L}" data-v="${esc(x.id)}" aria-pressed="${o}">${esc(x.title)}</button>`; }).join('')}</div>` : '<div class="mu sm" style="margin-top:12px">Привычек и регулярных дел пока нет. Когда добавите, выберите в них это направление.</div>'}
    <div class="banner bad" id="d-err" hidden style="margin-top:12px"></div><div class="acts"><button class="btn p" data-a="dir-save">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
const err = (t, id) => { const e = $('#d-err'), f = $('#' + id); if (e) { e.textContent = t; e.hidden = false; if (f) { f.after(e); f.scrollIntoView({ block: 'center' }); if (f.focus) f.focus({ preventScroll: true }); } } };
const toggle = el => { const o = !el.classList.contains('on'); el.classList.toggle('on', o); el.setAttribute('aria-pressed', o); return o; };
// Мест нет: сначала завершить или убрать в архив одно из трёх.
function full(then = '') {
  UI.dirThen = then;
  openModal(`<div class="card-h"><h2>Уже три направления</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div class="mu sm">Четвёртое отнимет силы у остальных. Чтобы освободить место, завершите одно или уберите в архив — отметки останутся.</div>
    ${active().map(d => `<div class="prev-sec"><b>${esc(d.title)}</b><div class="acts2"><button class="btn sm" data-a="dir-close" data-m="done" data-v="${esc(d.id)}">Завершить</button><button class="btn sm ghost" data-a="dir-close" data-m="arch" data-v="${esc(d.id)}">В архив</button></div></div>`).join('')}`);
}
on({
  'dir-new': () => (active().length >= MAX ? full('new') : form()),
  'dir-edit': el => { const d = find(el.dataset.v); if (d) form(d); },
  'dir-mine': el => { $$('#d-mine .chip').forEach(b => { const o = b === el; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); }); $('#d-note').hidden = el.dataset.v !== 'no'; },
  'dir-link': toggle,
  'dir-save': () => {
    const v = id => $('#' + id).value.trim(), id = v('d-id'), old = id && find(id), m = $('#d-mine .chip.on');
    if (!v('d-title')) return err('Назовите направление.', 'd-title');
    if (!v('d-goal')) return err('Напишите цель — хотя бы одной фразой.', 'd-goal');
    if (!v('d-why')) return err('Напишите, почему это важно вам. Без этого цель легко бросить.', 'd-why');
    if (!v('d-measure')) return err('Напишите, как вы поймёте, что получилось.', 'd-measure');
    if (!m) return err('Ответьте, ваша ли это цель.', 'd-mine');
    if (!old && active().length >= MAX) return full('new');
    const data = { title: v('d-title').slice(0, 60), goal: v('d-goal'), why: v('d-why'), measure: v('d-measure'), mine: m.dataset.v }, d = old || { id: uid('d'), state: 'active', created: key(today()), closed: '' };
    Object.assign(d, data); if (!old) all().push(d);
    $$('#d-links .chip').forEach(b => { const x = S.cfg[b.dataset.l].find(y => y.id === b.dataset.v); if (!x) return; if (b.classList.contains('on')) x.dir = d.id; else if (x.dir === d.id) delete x.dir; });
    save(); closeModal(); UI.render(); toast('Направление сохранено', 'ok');
  },
  'dir-close': el => {
    const d = find(el.dataset.v); if (!d) return; const was = { state: d.state, closed: d.closed }, then = UI.dirThen; UI.dirThen = '';
    d.state = el.dataset.m === 'done' ? 'done' : 'arch'; d.closed = key(today()); save(); closeModal(); UI.render();
    toastUndo(`«${d.title}» — ${d.state === 'done' ? 'завершено' : 'в архиве'}.`, () => { if (active().length >= MAX) { toast('Уже три направления: сначала освободите место.', 'bad'); return; } Object.assign(d, was); save(); }, 'ok');
    if (then === 'new') form(); else if (then) back(then);
  },
  'dir-back': el => { UI.dirArch = true; if (active().length >= MAX) full(el.dataset.v); else back(el.dataset.v); },
  'dir-del': el => {
    const d = find(el.dataset.v); if (!d || !window.confirm(`Удалить направление «${d.title}»? Привычки и дела останутся, но без связи с ним.`)) return;
    S.cfg.dirs = all().filter(x => x !== d); LISTS.forEach(([L]) => S.cfg[L].forEach(x => { if (x.dir === d.id) delete x.dir; })); UI.dirArch = true; save(); UI.render(); toast('Удалено');
  },
  'dirs-hint-no': () => { S.cfg.profile.tips.push('dirs1'); save(); UI.render(); }
});
function back(id) { const d = find(id); if (!d) return; d.state = 'active'; d.closed = ''; save(); UI.render(); toast(`«${d.title}» снова активно`, 'ok'); }
// Один раз предложить направления на главной.
export function dirsHint() {
  if (!isOn('dirs') || all().length || seen('dirs1') || needsStart()) return '';
  return `<div class="card" id="dirs-hint"><div class="row" style="gap:10px;align-items:flex-start">${ic('goal')}<div class="grow sm"><b>Три направления года</b><div class="mu" style="margin-top:3px">Выберите главное — и одного действия в день хватит, чтобы день был засчитан.</div></div></div><div class="row wrap uacts"><button class="btn sm" data-a="dir-new">Выбрать</button><button class="btn sm ghost" data-a="dirs-hint-no">Не сейчас</button></div></div>`;
}
