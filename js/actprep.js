// «Действие или подготовка»: видео, книги и планирование отдельно от того, что двигает дело.
// Метка ставится по названию сама; исправленная рукой хранится в задаче (task.act: 'do' | 'prep').
import { $$, esc, uid, key, today, addDays, plural } from './util.js';
import { S, save } from './store.js';
import { dirOf } from './schedule.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { UI, on, toastUndo } from './ui.js';
import { ic } from './icons.js';

const L0 = '(?<!\\p{L})', L1 = '(?!\\p{L})', re = s => new RegExp(`${L0}(?:${s})`, 'iu');
// Слова, по которым ясно, что это сделанный результат, — даже если рядом «видео» или «книга».
const MAKE = re('снять|снима|запис|смонтир|монтаж(?=\\s+(?:видео|ролик))|напис|допис|сдела|додела|выложи|опублик|купи|верн|прода|отправ|отда|сдать|сдавать|законч|распечат|выполни|провести|оформи|заказа|перевест|созда');
const VERB = re(`посмотре|просмотре|пересмотре|смотре|прочит|прочесть|почита|дочита|чита|чтени|изуч|узна|разобраться|подготовиться|подготовк|исследова|погугл|нагугл|прослуша|послуша|спланир|распланир|запланир|планировать|планировани|продума|обдума|подума|состав[а-я]*\\s+(?:план|список)`);
const NOUN = re(`видео|видос|ролик|книг|курс(?:а|ы|ов)?${L1}|лекци|вебинар|подкаст|стать(?:я|ю|и|ей|ями)${L1}|туториал|урок|план(?:а|ы)?${L1}`);
export const guessAct = title => { const s = String(title || ''); return VERB.test(s) || (NOUN.test(s) && !MAKE.test(s)) ? 'prep' : 'do'; };
export const kindOf = t => t.act || guessAct(t.title);
export const ACT = { do: 'Действие', prep: 'Подготовка' };

/* ---------- форма и строка задачи ---------- */
export function actField(t = {}) {
  if (!isOn('actprep')) return '';
  const cur = t.act || (t.id ? kindOf(t) : '');
  return `<div class="chips" id="m-act" style="margin-top:10px">${Object.keys(ACT).map(v => `<button type="button" class="chip ${cur === v ? 'on' : ''}" data-a="ap-pick" data-v="${v}" aria-pressed="${cur === v}">${ACT[v]}</button>`).join('')}</div>${t.id ? '' : '<div class="mu xs" style="margin-top:6px">Можно не выбирать: приложение решит по названию.</div>'}`;
}
// Записать выбор, только если человек сам нажал: метка по названию в данные не пишется.
export function readAct(x) { const b = $$('#m-act .chip').find(e => e.dataset.t); if (b) x.act = b.dataset.v; }
export const actTag = (t, open) => !isOn('actprep') ? '' : kindOf(t) === 'prep' ? '<span class="tag">подготовка</span>' : open ? '<span class="tag">действие</span>' : '';
export const actBtn = t => !isOn('actprep') ? '' : `<button class="btn sm ghost" data-a="ap-set" data-v="${esc(t.id)}">${kindOf(t) === 'prep' ? 'Это действие' : 'Это подготовка'}</button>`;

/* ---------- соотношение за неделю ---------- */
const doneIn = (from, to) => S.cfg.tasks.filter(t => t.done && t.doneAt >= from && t.doneAt < to);
export function splitOf(list) { const prep = list.filter(t => kindOf(t) === 'prep').length; return { prep, act: list.length - prep, total: list.length }; }
export function weekSplit(now = today()) { const s = splitOf(doneIn(+addDays(now, -6), +addDays(now, 1))); return { ...s, tilt: s.total >= 3 && s.prep > s.act }; }
// Один первый шаг: открытое действие (сначала по направлению, потом важное и короткое).
// Если таких нет — десять минут практики по тому, что недавно изучали.
export function firstStep() {
  const act = new Set(isOn('dirs') ? S.cfg.dirs.filter(d => d.state === 'active').map(d => d.id) : []), far = t => (act.has(dirOf(t)) ? 0 : 1);
  const t = S.cfg.tasks.filter(x => !x.done && kindOf(x) === 'do').sort((a, b) => far(a) - far(b) || a.priority - b.priority || a.duration - b.duration)[0];
  if (t) return { task: t };
  const p = S.cfg.tasks.filter(x => x.done && kindOf(x) === 'prep').sort((a, b) => b.doneAt - a.doneAt)[0];
  return p ? { from: p, title: ('10 минут практики: ' + p.title).slice(0, 160) } : null;
}
const bar = s => `<div class="apbar" role="img" aria-label="Действий ${s.act}, подготовки ${s.prep}"><i style="flex:${s.act}"></i><u style="flex:${s.prep}"></u></div><div class="row between sm"><span>${s.act} ${plural(s.act, 'действие', 'действия', 'действий')}</span><span class="mu">подготовка: ${s.prep}</span></div>`;
function stepHtml() {
  const f = firstStep(); if (!f) return '';
  const T = key(today()), onDay = f.task && f.task.plan && f.task.plan.date === T;
  return `<div class="sm st-a"><span class="mu">Подготовки больше, чем действий. Она полезна, но результат даёт дело. Первый шаг:</span><b>${esc(f.task ? f.task.title : f.title)}</b></div>${onDay ? '<div class="mu xs" style="margin-top:6px">Уже в плане на сегодня.</div>' : `<div class="acts2"><button class="btn sm p" data-a="${f.task ? 'plan-today' : 'ap-step'}" data-v="${esc(f.task ? f.task.id : f.from.id)}">${ic('cal')} Сделать сегодня</button></div>`}`;
}
// Карточка в «Задачах»: tilt — только когда подготовка перевешивает (наверху раздела), иначе спокойно внизу.
export function splitCard(tilt) {
  if (!isOn('actprep')) return ''; const s = weekSplit(); if (!s.total || s.tilt !== tilt) return '';
  return `<div class="card" id="actprep"><div class="card-h"><div><h2>Действие или подготовка</h2><div class="mu xs">Сделанные задачи за 7 дней</div></div>${rmX('actprep')}</div>${bar(s)}${s.tilt ? stepHtml() : ''}</div>`;
}
export function splitReview() {
  if (!isOn('actprep')) return ''; const s = weekSplit(); if (!s.total) return '';
  return `<div class="prev-sec"><b>Действие или подготовка</b>${bar(s)}${s.tilt ? stepHtml() : ''}</div>`;
}
on({
  'ap-pick': el => { $$('#m-act .chip').forEach(b => { const o = b === el; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); if (o) b.dataset.t = '1'; else delete b.dataset.t; }); UI.formDirty = true; },
  'ap-set': el => {
    const t = S.cfg.tasks.find(x => x.id === el.dataset.v); if (!t) return; const was = t.act;
    t.act = kindOf(t) === 'prep' ? 'do' : 'prep'; save(); UI.render();
    toastUndo(`Отмечено: ${ACT[t.act].toLowerCase()}.`, () => { if (was) t.act = was; else delete t.act; save(); }, 'ok');
  },
  'ap-step': el => {
    const p = S.cfg.tasks.find(x => x.id === el.dataset.v), f = firstStep(); if (!p || !f || !f.title) return; const id = uid('t');
    S.cfg.tasks.push({ id, title: f.title, cat: p.cat, priority: 2, duration: 10, due: '', goalId: p.goalId || '', plan: { date: key(today()), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0, act: 'do', ...(p.dir ? { dir: p.dir } : {}) });
    save(); UI.render(); toastUndo('Шаг в плане на сегодня.', () => { S.cfg.tasks = S.cfg.tasks.filter(x => x.id !== id); save(); }, 'ok');
  }
});
