// Импорт из файлов (раздел «Данные»): загрузка файлов → разбор → редактируемый предпросмотр → применение только после подтверждения.
// Ничего не придумывается: в предпросмотр попадает только найденное в файлах, нераспознанные строки показываются отдельно.
import { $, $$, esc, uid, clone, fmt, parseKey, isKey, isTime, mins, WD_ORDER, WD_SHORT, toast } from './util.js';
import { S, save, normalize, snapshot, hasSnapshot, undoSnapshot, TYPES, HORIZONS, PRIORITY, restore } from './store.js';
import { analyze, isEmptyDraft, emptyDraft, parseJSON } from './parse.js';
import { aiReady, aiAnalyze } from './ai.js';
import { PRESETS, applyTheme } from './themes.js';
import { UI, on, head, catOptions, openModal, closeModal, scroller } from './ui.js';
import { ic } from './icons.js';
import { isOn, FMAP } from './features.js';
import { restoreDialog } from './settings.js';

const opts = (obj, sel) => Object.entries(obj).map(([v, n]) => `<option value="${v}"${String(v) === String(sel) ? ' selected' : ''}>${esc(n)}</option>`).join('');
const allCats = () => [...S.cfg.categories, ...((UI.draft && UI.draft.categories) || []).filter(c => !S.cfg.categories.some(x => x.id === c.id))];
const catSel = (sel, attrs) => `<select class="in" ${attrs}>${allCats().map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
const chips = (days, s, i) => `<div class="dchips">${WD_ORDER.map(d => `<button type="button" class="${days.includes(d) ? 'on' : ''}" data-a="dr-day" data-s="${s}" data-i="${i}" data-v="${d}">${WD_SHORT[d]}</button>`).join('')}</div>`;
const F = (s, i, f) => `data-c="dr" data-s="${s}" data-i="${i}" data-f="${f}"`;
const inc = (s, i, x) => `<input type="checkbox" ${F(s, i, 'include')} ${x.include !== false ? 'checked' : ''} aria-label="Включить" style="width:18px;height:18px">`;
const count = L => L.filter(x => x.include !== false).length;

// Импорт из файлов — верх раздела «Данные». Пока идёт проверка найденного, раздел показывает только её.
export function importSection() {
  const undo = hasSnapshot() ? `<button class="btn sm" data-a="p-undo">${ic('undo')} Отменить последнее применение</button>` : '';
  if (UI.draft) return (undo ? `<div class="row wrap" style="margin-bottom:12px">${undo}</div>` : '') + preview(UI.draft);
  let h = `<div class="row between wrap" style="margin:0 0 10px;gap:10px"><div><h2>Импорт из файлов</h2><div class="mu xs" style="margin-top:3px">Система найдёт расписание, цели, привычки, ограничения и стиль. Перед применением всё можно проверить и исправить.</div></div>${undo}</div>
  <div class="grid g2"><div class="card" style="margin:0">
    <div class="drop" data-a="p-pick" id="p-drop">${ic('upload')}<div style="margin-top:8px;font-weight:600">Перетащите файлы сюда или нажмите</div><div class="mu sm">PDF, DOCX, TXT, MD, CSV, JSON, ICS — можно несколько сразу</div></div>
    ${UI.pFiles.length ? `<div class="flist">${UI.pFiles.map((f, i) => `<span class="chip">${ic('file')} ${esc(f.name)} <button class="ib" style="width:22px;height:22px" data-a="p-rm" data-v="${i}" aria-label="Убрать файл">${ic('x')}</button></span>`).join('')}</div>` : ''}
    <label class="fl" for="p-text">Или вставьте текст</label><textarea class="in" id="p-text" rows="6" data-c="p-text" placeholder="Например:\nПн, Ср, Пт 9:00–18:00 работа\nВт 19:00 тренировка\nЦели: выучить 500 слов к 1 марта\nПравила: не планировать ничего после 22:00">${esc(UI.pText)}</textarea>
    <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn p" data-a="p-run">${ic('spark')} Разобрать</button>${aiReady() ? `<button class="btn" data-a="p-ai">${ic('magic')} Разобрать с ИИ</button>` : ''}</div>
    <div class="mu xs" style="margin-top:10px">Файлы разбираются прямо в браузере и никуда не отправляются.${aiReady() ? ' Кнопка «Разобрать с ИИ» отправит текст файлов в Claude API с вашим ключом.' : ' Для разбора сложных документов можно подключить ИИ ниже, в карточке «Анализ с помощью ИИ».'}</div>
  </div>
  <div class="card" style="margin:0"><div class="card-h"><h2>Что можно загрузить</h2></div><ul class="stack sm" style="margin:0;padding-left:18px">
    <li><b>Расписание</b> — строки вида «Пн 9:00–18:00 работа», «по будням с 9 до 18», «12 декабря 15:00 врач».</li>
    <li><b>Цели, привычки, задачи, приоритеты, правила</b> — списком под заголовками «Цели:», «Привычки:», «Задачи:», «Приоритеты:», «Правила:».</li>
    <li><b>Ограничения</b> — «не планировать после 22:00», «задачам не больше 3 часов в день», «перерыв 15 минут».</li>
    <li><b>Стиль</b> — раздел «Стиль:» в файле: цвета, настроение, шрифты, анимация. Описать стиль словами можно и в «Персонализации».</li>
    <li><b>Календарь .ics</b> из Google, Apple или Outlook.</li>
    <li><b>Резервная копия</b> WINTER ARC, копия «Мій план» или старой версии Winter Arc.</li>
  </ul></div></div>`;
  return h;
}

function preview(d) {
  const sched = d.schedule, warn = sched.filter(x => x.include !== false && x.warn).length;
  let h = `<div class="card"><div class="card-h"><h2>Найдено в файлах</h2><button class="btn sm ghost" data-a="p-back">${ic('left')} Загрузить другие</button></div>
    <div class="flist">${d.sources.map(s => `<span class="chip">${ic('file')} ${esc(s.name)} · ${esc(s.kind)}</span>`).join('')}</div>
    ${d.sources.filter(s => s.note).map(s => `<div class="banner" style="margin-top:10px">${esc(s.name)}: ${esc(s.note)}</div>`).join('')}
    ${(UI.pErrors || []).map(e => `<div class="banner bad" style="margin-top:10px">${esc(e)}</div>`).join('')}
    ${isEmptyDraft(d) ? '<div class="banner bad" style="margin-top:12px">В файлах не нашлось данных, которые можно уверенно распознать. Проверьте нераспознанные строки ниже, добавьте заголовки разделов или используйте разбор с ИИ.</div>' : `<div class="mu sm" style="margin-top:10px">Снимите галочки с лишнего и исправьте ошибки. Ничего не применится, пока вы не нажмёте «Применить».</div>`}
  </div>`;
  // Найдено то, что относится к убранной функции: данные сохранятся, но будут скрыты до включения.
  const hid = [['schedule', 'schedule'], ['goals', 'goals'], ['habits', 'habits'], ['tasks', 'tasks'], ['priorities', 'h-prio'], ['rules', 'h-rules']].filter(([k, f]) => d[k].length && !isOn(f)).map(([, f]) => '«' + FMAP[f].name + '»');
  if (hid.length) h += `<div class="banner">${ic('eyeoff')}<div class="grow">Сейчас убраны: ${hid.join(', ')}. Найденное для них сохранится, но будет скрыто, пока вы не включите их в «Настройках» → «Функции приложения».</div></div>`;
  if (d.name) h += sec('Имя', `<input class="in" data-c="dr-name" value="${esc(d.name)}" maxlength="60" style="max-width:320px">`);
  if (sched.length) h += sec(`Расписание · ${count(sched)}`, `${warn ? `<div class="banner" style="margin-bottom:10px">Требуют внимания: ${warn}. Такие строки отмечены.</div>` : ''}
    <div class="prow mu xs" style="border:0"><span></span><span>Название</span><span>Дни или дата</span><span>Начало</span><span>Конец</span><span>Тип</span><span>Категория</span></div>
    ${sched.map((x, i) => `<div class="prow ${x.include === false ? 'off' : ''}">${inc('schedule', i, x)}<div><input class="in" ${F('schedule', i, 'title')} value="${esc(x.title)}">${x.warn ? `<div class="xs" style="color:var(--warn);margin-top:2px">${esc(x.warn)}</div>` : ''}</div>
      <div class="pd">${x.date ? `<input class="in" type="date" ${F('schedule', i, 'date')} value="${esc(x.date)}">` : chips(x.days, 'schedule', i)}</div>
      <input class="in" type="time" ${F('schedule', i, 'start')} value="${esc(x.start)}"><input class="in" type="time" ${F('schedule', i, 'end')} value="${esc(x.end)}">
      <select class="in" ${F('schedule', i, 'type')}>${opts(TYPES, x.type)}</select>${catSel(x.cat, F('schedule', i, 'cat'))}</div>`).join('')}`);
  if (d.goals.length) h += sec(`Цели · ${count(d.goals)}`, d.goals.map((x, i) => `<div class="lrow ${x.include === false ? 'off' : ''}">${inc('goals', i, x)}<input class="in grow" ${F('goals', i, 'title')} value="${esc(x.title)}"><select class="in" style="width:140px" ${F('goals', i, 'horizon')}>${opts(HORIZONS, x.horizon)}</select><select class="in" style="width:120px" ${F('goals', i, 'priority')}>${opts(PRIORITY, x.priority)}</select><input class="in" type="date" style="width:150px" ${F('goals', i, 'due')} value="${esc(x.due)}"></div>`).join(''));
  if (d.habits.length) h += sec(`Привычки · ${count(d.habits)}`, d.habits.map((x, i) => `<div class="lrow wrap ${x.include === false ? 'off' : ''}">${inc('habits', i, x)}<input class="in grow" style="min-width:180px" ${F('habits', i, 'title')} value="${esc(x.title)}">${chips(x.days, 'habits', i)}</div>`).join(''));
  if (d.tasks.length) h += sec(`Задачи · ${count(d.tasks)}`, d.tasks.map((x, i) => `<div class="lrow ${x.include === false ? 'off' : ''}">${inc('tasks', i, x)}<input class="in grow" ${F('tasks', i, 'title')} value="${esc(x.title)}"><select class="in" style="width:120px" ${F('tasks', i, 'priority')}>${opts(PRIORITY, x.priority)}</select><input class="in" type="number" min="5" max="600" step="5" style="width:90px" title="минут" ${F('tasks', i, 'duration')} value="${x.duration}"><input class="in" type="date" style="width:150px" ${F('tasks', i, 'due')} value="${esc(x.due)}"></div>`).join(''));
  if (d.priorities.length) h += sec(`Приоритеты · ${count(d.priorities)}`, d.priorities.map((x, i) => `<div class="lrow ${x.include === false ? 'off' : ''}">${inc('priorities', i, x)}<input class="in grow" ${F('priorities', i, 'text')} value="${esc(x.text)}"></div>`).join(''));
  if (d.rules.length) h += sec(`Правила · ${count(d.rules)}`, d.rules.map((x, i) => `<div class="lrow ${x.include === false ? 'off' : ''}">${inc('rules', i, x)}<input class="in grow" ${F('rules', i, 'text')} value="${esc(x.text)}"></div>`).join(''));
  const ST = d.settings, lim = [['dayStart', 'Начало дня', 'time'], ['dayEnd', 'Конец дня', 'time'], ['maxTaskHours', 'Задачам в день, ч', 'number'], ['bufferMin', 'Запас между делами, мин', 'number'], ['overloadHours', 'Перегруз от, ч', 'number']].filter(([k]) => k in ST);
  if (lim.length) h += sec('Ограничения дня', `<div class="grid g3">${lim.map(([k, n, t]) => `<div><label class="fl">${n}</label><input class="in" type="${t}" data-c="dr-set" data-f="${k}" value="${esc(ST[k])}"></div>`).join('')}</div>`);
  if (d.notes) h += sec('Заметки', `<textarea class="in" rows="4" data-c="dr-notes">${esc(d.notes)}</textarea>`);
  if (d.style.text) {
    const p = PRESETS[d.style.preset];
    h += sec('Стиль', `<div class="mu sm" style="white-space:pre-line">«${esc(d.style.text.slice(0, 400))}»</div>
      <div class="row wrap" style="margin-top:10px">${p ? `<span class="tag ok">основа: ${esc(p.name)}</span>` : '<span class="tag">подходящая основа не найдена — останется текущая тема</span>'}${d.style.found.filter(f => !/^Основа/.test(f)).map(f => `<span class="tag">${esc(f)}</span>`).join('')}</div>
      <label class="row sm" style="margin-top:10px"><input type="checkbox" data-c="dr-style" ${d.style.include !== false ? 'checked' : ''} style="width:18px;height:18px"> Применить этот стиль</label>
      <button class="btn sm" style="margin-top:8px" data-a="p-style-try">Посмотреть на 5 секунд</button>`);
  }
  const logN = Object.keys(d.log).length;
  if (logN) h += sec('История отметок', `<div class="mu sm">Отметки выполнения за ${logN} дн. Они перенесутся вместе с расписанием.</div>`);
  if (d.unknown.length) h += sec(`Не распознано · ${d.unknown.length}`, `<div class="mu xs" style="margin-bottom:8px">Эти строки не применятся. Если среди них есть важное — добавьте вручную после применения или поправьте файл.</div><div class="stack sm" style="max-height:220px;overflow:auto">${d.unknown.slice(0, 200).map(u => `<div class="mu">· ${esc(u.slice(0, 200))}</div>`).join('')}</div>`);
  if (!isEmptyDraft(d)) h += `<div class="card"><div class="card-h"><h2>Применить</h2></div>
    <label class="row sm" style="margin:6px 0"><input type="radio" name="p-mode" value="add" ${UI.pMode !== 'replace' ? 'checked' : ''} data-c="p-mode"> <span><b>Добавить</b> к текущим данным</span></label>
    <label class="row sm" style="margin:6px 0"><input type="radio" name="p-mode" value="replace" ${UI.pMode === 'replace' ? 'checked' : ''} data-c="p-mode"> <span><b>Заменить</b> расписание, цели, привычки, задачи и правила этой конфигурации (оформление и настройки останутся, если в файлах их нет)</span></label>
    <div class="mu xs">Перед применением сохраняется точка отката — всё можно отменить одной кнопкой.</div>
    <div class="acts" style="display:flex;gap:8px;margin-top:14px"><button class="btn p" data-a="p-apply">${ic('check')} Применить</button><button class="btn ghost" data-a="p-back">Отмена</button></div></div>`;
  return h;
}
const sec = (t, body) => `<div class="card"><div class="card-h"><h2>${t}</h2></div>${body}</div>`;

/* ---------- применение черновика ---------- */
export function applyDraft(d, mode) {
  snapshot();
  const c = clone(S.cfg), on = x => x.include !== false;
  if (mode === 'replace') { c.schedule = []; c.events = []; c.goals = []; c.habits = []; c.tasks = []; c.priorities = []; c.rules = []; c.notes = ''; }
  // новые категории из файла
  const used = new Set([...d.schedule, ...d.goals, ...d.habits, ...d.tasks].filter(on).map(x => x.cat));
  d.categories.forEach(k => { if (used.has(k.id) && !c.categories.some(x => x.id === k.id)) c.categories.push(k); });
  const ids = new Set([...c.schedule, ...c.events, ...c.habits].map(x => x.id));
  const fresh = (id, p) => (id && !ids.has(id)) ? id : uid(p);
  let skipped = 0, n = 0;
  d.schedule.filter(on).forEach(x => {
    const base = { title: x.title.trim(), cat: x.cat, type: x.type, start: isTime(x.start) ? x.start : '', end: isTime(x.end) && isTime(x.start) && mins(x.end) !== mins(x.start) ? x.end : '', note: x.note || '' };
    if (!base.title) { skipped++; return; }
    if (isKey(x.date)) { const id = fresh(x.id, 'e'); ids.add(id); c.events.push({ id, ...base, date: x.date }); n++; }
    else if (x.days.length) { const id = fresh(x.id, 's'); ids.add(id); c.schedule.push({ id, ...base, days: x.days, from: x.from || '', until: x.until || '' }); n++; }
    else skipped++;
  });
  d.goals.filter(on).forEach(x => x.title.trim() && c.goals.push({ id: uid('g'), title: x.title.trim(), cat: x.cat || 'other', horizon: x.horizon, due: x.due || '', priority: +x.priority || 2, steps: [], progress: x.progress || 0, note: '' }));
  d.habits.filter(on).forEach(x => { if (!x.title.trim() || !x.days.length) return; const id = fresh(x.id, 'h'); ids.add(id); c.habits.push({ id, title: x.title.trim(), cat: x.cat || 'other', days: x.days }); });
  d.tasks.filter(on).forEach(x => x.title.trim() && c.tasks.push({ id: uid('t'), title: x.title.trim(), cat: x.cat || 'other', priority: +x.priority || 2, duration: +x.duration || 30, due: x.due || '', goalId: '', plan: x.plan || null, done: !!x.done, doneAt: x.done ? Date.now() : 0 }));
  d.priorities.filter(on).forEach(x => { const t = x.text.trim(); if (t && !c.priorities.includes(t)) c.priorities.push(t); });
  d.rules.filter(on).forEach(x => { const t = x.text.trim(); if (t && !c.rules.includes(t)) c.rules.push(t); });
  if (d.notes) c.notes = (c.notes ? c.notes + '\n\n' : '') + d.notes;
  if (d.name && (mode === 'replace' || !c.profile.name)) c.profile.name = d.name;
  Object.assign(c.settings, d.settings);
  if (d.style.text && d.style.include !== false && (d.style.preset || Object.keys(d.style.overrides).length)) c.theme = { preset: d.style.preset || c.theme.preset, overrides: { ...d.style.overrides }, description: d.style.text.slice(0, 2000) };
  Object.keys(d.log).forEach(k => { const L = (c.log[k] = c.log[k] || { s: {}, h: {} }); Object.assign(L.s, d.log[k].s); Object.assign(L.h, d.log[k].h); });
  S.cfg = normalize(c); save(); S.listeners.forEach(f => f('switch'));
  return { n, skipped };
}

/* ---------- действия ---------- */
async function run(useAI) {
  const pt = $('#p-text'); if (pt) UI.pText = pt.value;
  if (!UI.pFiles.length && !UI.pText.trim() && !UI.pStyle.trim()) { toast('Добавьте файлы или текст.'); return; }
  const btn = $(useAI ? '[data-a=p-ai]' : '[data-a=p-run]'); if (btn) { btn.disabled = true; btn.textContent = useAI ? 'ИИ читает файлы…' : 'Разбираю…'; }
  try {
    const { draft, errors } = await analyze(UI.pFiles, UI.pText, UI.pStyle);
    if (draft.backup) { restoreDialog(draft.backup); UI.pFiles = UI.pFiles.filter(f => !/\.json$/i.test(f.name)); UI.render(); return; }
    let d = draft;
    if (useAI) {
      UI.aiCtl = new AbortController();
      const ai = await aiAnalyze(d.rawText || UI.pText, UI.aiCtl.signal);
      if (UI.pStyle.trim() && !ai.style.text) { ai.style = d.style; }
      ai.sources = [...d.sources, ...ai.sources]; ai.categories = d.categories; ai.log = d.log;
      d = ai;
    }
    UI.draft = d; UI.pErrors = errors; UI.render(); scroller().scrollTop = 0;
  } catch (e) { toast(e.message || String(e), 'bad'); UI.render(); }
}
on({
  'p-pick': () => $('#f-person').click(),
  'p-rm': (el, e) => { e.stopPropagation(); UI.pFiles.splice(+el.dataset.v, 1); UI.render(); },
  'p-run': () => run(false),
  'p-ai': () => run(true),
  'p-back': () => { UI.draft = null; UI.pErrors = []; UI.render(); },
  'dr-day': el => { const x = UI.draft[el.dataset.s][+el.dataset.i], v = +el.dataset.v; x.days = x.days.includes(v) ? x.days.filter(d => d !== v) : [...x.days, v]; el.classList.toggle('on'); if (x.days.length && x.warn && /день/.test(x.warn)) x.warn = ''; },
  'p-style-try': () => { const d = UI.draft; applyTheme({ preset: d.style.preset || S.cfg.theme.preset, overrides: d.style.overrides }); toast('Предпросмотр стиля'); clearTimeout(UI.tryT); UI.tryT = setTimeout(() => applyTheme(S.cfg.theme), 5000); },
  'p-apply': () => {
    const mode = UI.pMode === 'replace' ? 'replace' : 'add';
    if (mode === 'replace' && !window.confirm('Заменить данные этой конфигурации найденными в файлах? Отменить можно кнопкой «Отменить последнее применение».')) return;
    const r = applyDraft(UI.draft, mode);
    UI.draft = null; UI.pFiles = []; UI.pText = ''; UI.pStyle = ''; UI.tab = 'home'; UI.render();
    toast(`Готово: добавлено ${r.n} пунктов расписания${r.skipped ? `, пропущено без дня/названия: ${r.skipped}` : ''}.`, 'ok');
  },
  'p-undo': () => { if (!window.confirm('Вернуть данные к состоянию до последнего применения персонализации?')) return; if (undoSnapshot()) { toast('Возвращено', 'ok'); UI.render(); } }
});
export const PCHANGES = {
  'p-text': el => { UI.pText = el.value; },
  'p-mode': el => { UI.pMode = el.value; },
  'dr': el => {
    const x = UI.draft[el.dataset.s][+el.dataset.i], f = el.dataset.f;
    if (f === 'include') { x.include = el.checked; el.closest('.prow,.lrow').classList.toggle('off', !el.checked); return; }
    x[f] = ['priority', 'duration'].includes(f) ? +el.value : el.value;
    if (f === 'start' || f === 'end') { const tw = /конец|полночь/; x.warn = x.start && x.end && mins(x.end) === mins(x.start) ? 'конец совпадает с началом — проверьте' : x.start && x.end && mins(x.end) < mins(x.start) ? 'через полночь — проверьте, что так и задумано' : (x.warn && tw.test(x.warn) ? '' : x.warn); }
  },
  'dr-name': el => { UI.draft.name = el.value.trim(); },
  'dr-notes': el => { UI.draft.notes = el.value; },
  'dr-style': el => { UI.draft.style.include = el.checked; },
  'dr-set': el => { const f = el.dataset.f; UI.draft.settings[f] = el.type === 'number' ? +el.value : el.value; }
};

// Принять файлы (из окна выбора или перетаскиванием).
export function addPersonFiles(list) {
  const ok = [...list].filter(f => f.size < 30 * 1024 * 1024);
  if (ok.length < list.length) toast('Файлы больше 30 МБ пропущены.', 'bad');
  UI.pFiles.push(...ok); UI.draft = null; UI.render();
}
// Перенос данных старой версии трекера с этого же устройства — через тот же предпросмотр.
export function legacyToDraft(text) {
  const d = emptyDraft(); d.sources.push({ name: 'Данные прошлой версии на этом устройстве', kind: 'Winter Arc', chars: text.length, note: '' });
  parseJSON(JSON.parse(text), d); UI.draft = d; UI.pErrors = []; UI.tab = 'data'; UI.render();
}
