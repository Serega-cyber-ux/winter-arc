// Раздел «Уведомления»: звук и мелодия, напоминания по умолчанию, сводки, сроки задач, тихие часы, повтор push,
// журнал уведомлений и способы получить свой звук на iPhone (будильники «Часов» через «Команды» и звук календаря).
import { $, esc, toast, key, today, addDays, fmt } from './util.js';
import { S, save, TONES } from './store.js';
import { REMIND_OPTS, remindersBetween, reminderTitle, startAt } from './remind.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';
import { isOn } from './features.js';
import { notifyState, previewTone, restartSound, alarmLog, clearAlarmLog, LOG_EV } from './alarm.js';

const N = () => S.cfg.settings.notify;
const DEF = { morning: '08:00', evening: '21:30', dueTime: '09:00', quietFrom: '23:00' };
const tgl = (f, onv, label) => `<label class="row sm" style="gap:10px"><span class="switch"><input type="checkbox" data-c="n-sw" data-f="${f}" ${onv ? 'checked' : ''}><span></span></span>${label}</label>`;
const time = (f, v, label) => `<label class="row sm" style="gap:8px">${label}<input class="in t" type="time" data-c="n-time" data-f="${f}" value="${esc(v)}" style="min-height:34px;padding:5px 8px"></label>`;
const sec = (title, body, hint = '') => `<div class="prev-sec"><b>${title}</b>${hint ? `<div class="mu xs" style="margin:3px 0 8px">${hint}</div>` : '<div style="height:8px"></div>'}${body}</div>`;
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
const SHORTCUT = 'wa3:shortcut';
const scName = () => { try { return localStorage.getItem(SHORTCUT) || 'WinterArc'; } catch (e) { return 'WinterArc'; } };

export function notifyMain() {
  const n = N(), st = S.cfg.settings, ns = notifyState();
  const nsText = { granted: '<span class="tag ok">системные уведомления включены</span>', denied: '<span class="tag bad">уведомления запрещены</span> <span class="mu xs">Разрешите их для этого сайта в настройках браузера.</span>', default: `<button class="btn sm p" data-a="al-perm">${ic('bell')} Разрешить уведомления</button>`, unsupported: '<span class="tag">браузер не поддерживает системные уведомления</span>' }[ns];
  let h = `<div class="card"><div class="card-h"><div><h2>Уведомления</h2><div class="mu xs" style="margin-top:3px">Напоминания ставятся в окне дела, задачи или привычки. Когда время приходит, появляется окно со звуком, которое не исчезает, пока вы не нажмёте «Выполнено», «Выключить» или «Отложить».</div></div></div>
    <div class="row wrap" style="gap:10px">${nsText}<button class="btn sm" data-a="al-test">${ic('bell')} Проверить напоминание</button></div>
    ${ios() && !standalone() ? '<div class="banner" style="margin-top:12px">На iPhone и iPad уведомления работают, только если добавить приложение на экран «Домой» (Поделиться → На экран «Домой») и открыть его оттуда.</div>' : ''}`;

  h += sec('Звук в открытом приложении', `<div class="row wrap" style="gap:14px">${tgl('alarmSound', st.alarmSound, 'Звук сигнала')}
      <select class="in t" data-c="n-tone" aria-label="Мелодия">${Object.entries(TONES).map(([v, t]) => `<option value="${v}"${n.tone === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn sm" data-a="al-preview">▶ Послушать</button></div>
    <label class="fl">Громкость: <b>${Math.round(n.volume * 100)}%</b></label><input type="range" class="rng" min="5" max="100" step="5" value="${Math.round(n.volume * 100)}" data-c="n-vol" data-u="%" aria-label="Громкость">`,
    'Мелодия играет, пока приложение открыто (можно свёрнутым). Push-уведомление на iPhone приходит со стандартным звуком системы' + (isOn('iphone') ? ' — как поставить свой звук, написано ниже, в карточке «Свой звук на iPhone».' : '.'));

  h += sec('Напоминания по умолчанию', `<div class="chips">${REMIND_OPTS.map(([m, t]) => `<button type="button" class="chip ${n.defaultRemind.includes(m) ? 'on' : ''}" data-a="n-def" data-v="${m}">${t}</button>`).join('')}</div>`,
    'Сами ставятся во все новые дела и задачи со временем. В окне дела их можно поменять.');

  h += sec('Сводки', `<div class="stack">
      <div class="row wrap" style="gap:14px">${tgl('morning', !!n.morning, 'Утренняя сводка')}${n.morning ? time('morning', n.morning, 'в') : ''}</div>
      <div class="row wrap" style="gap:14px">${tgl('evening', !!n.evening, 'Вечерний итог')}${n.evening ? time('evening', n.evening, 'в') : ''}</div></div>`,
    'Утром: «Сегодня 5 дел, первое в 9:00 — Тренировка». Вечером: «Сделано 3 из 5 · привычки 2 из 3. Отметьте, что успели» — нажатие открывает день.');

  h += sec('Сроки задач', `<div class="row wrap" style="gap:14px">${tgl('dueTime', !!n.dueTime, 'Напоминать о сроке')}${n.dueTime ? time('dueTime', n.dueTime, 'в') + `<label class="row sm" style="gap:8px"><input type="checkbox" data-c="n-chk" data-f="dueBefore" ${n.dueBefore ? 'checked' : ''} style="width:18px;height:18px"> и накануне</label>` : ''}</div>`,
    'Для невыполненных задач со сроком — даже если у задачи нет времени выполнения: «Срок сегодня» и «Срок завтра».');

  h += sec('Тихие часы', `<div class="row wrap" style="gap:14px">${tgl('quiet', !!n.quietFrom, 'Не беспокоить')}${n.quietFrom ? time('quietFrom', n.quietFrom, 'с') + time('quietTo', n.quietTo, 'до') : ''}</div>`,
    'В это время напоминания не приходят. Исключения — дела, отмеченные «Важное», и сводки. Задачи с высоким приоритетом считаются важными для напоминаний о сроке.');

  if (isOn('push')) h += sec('Повтор, пока не отреагируете', `<div class="row wrap" style="gap:14px"><select class="in t" data-c="n-num" data-f="repeatTimes" aria-label="Сколько раз повторять">${[[0, 'Не повторять'], [2, 'Повторить 2 раза'], [3, 'Повторить 3 раза'], [5, 'Повторить 5 раз']].map(([v, t]) => `<option value="${v}"${n.repeatTimes === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      ${n.repeatTimes ? `<select class="in t" data-c="n-num" data-f="repeatEvery" aria-label="Как часто">${[2, 5, 10, 15].map(v => `<option value="${v}"${n.repeatEvery === v ? ' selected' : ''}>каждые ${v} мин</option>`).join('')}</select>` : ''}</div>`,
    'Работает через push-сервер. Если вы не открыли уведомление и не нажали «Выполнено» или «Отложить», сервер пришлёт его снова. На iPhone уведомление не может висеть на экране постоянно — повтор заменяет это.');
  return h + '</div>';
}

export function notifyLog() {
  const L = alarmLog().slice(0, 30), t = ms => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const tag = ev => ({ done: 'ok', snooze: 'warn', push: '', ring: '', open: '', off: '' }[ev] || '');
  return `<div class="card"><div class="card-h"><div><h2>Журнал уведомлений</h2><div class="mu xs" style="margin-top:3px">Последние уведомления на этом устройстве: когда пришли и что с ними сделали.</div></div>${L.length ? '<button class="btn sm ghost" data-a="n-log-clear">Очистить</button>' : ''}</div>
    ${L.length ? `<div class="stack">${L.map(e => `<div class="row between sm" style="gap:10px"><span class="mu xs" style="flex:none;width:96px">${esc(t(e.at))}</span><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.title || e.id)}</span><span class="tag ${tag(e.ev)}">${esc(LOG_EV[e.ev] || e.ev)}</span></div>`).join('')}</div>` : '<div class="mu sm">Пока пусто. Записи появятся, когда сработает первое напоминание.</div>'}</div>`;
}

export function notifyIphone() {
  return `<div class="card"><div class="card-h"><div><h2>Свой звук на iPhone</h2><div class="mu xs" style="margin-top:3px">Веб-приложениям Apple не разрешает свой звук уведомлений. Но можно звонить встроенными приложениями iPhone — у них любой звук, в том числе своя мелодия.</div></div></div>
    <b class="sm">Способ 1. Будильники в «Часах» — громко, со своим звуком, пока не выключите</b>
    <div class="mu xs" style="margin:4px 0 10px">Кнопка ниже передаёт напоминания дня в «Команды», а команда ставит будильники в приложении «Часы». Будильник звонит даже в беззвучном режиме и не замолчит, пока его не выключить. Звук будильника можно поменять в «Часах» на любой, в том числе на свой рингтон.</div>
    <div class="row wrap" style="gap:8px"><button class="btn sm p" data-a="n-alarms" data-v="0">⏰ Будильники на сегодня</button><button class="btn sm" data-a="n-alarms" data-v="1">⏰ На завтра</button>
      <label class="row sm" style="gap:6px">Команда: <input class="in t" data-c="n-sc" value="${esc(scName())}" maxlength="40" style="min-height:34px;padding:5px 8px;width:130px"></label></div>
    <details style="margin-top:10px"><summary class="sm" style="cursor:pointer">Как один раз создать команду (2 минуты)</summary><ol class="sm" style="margin:8px 0 0;padding-left:20px;line-height:1.6">
      <li>Откройте приложение <b>«Команды»</b> → <b>+</b> → назовите команду <b>${esc(scName())}</b> (точно так же, как в поле выше).</li>
      <li>Добавьте действие <b>«Разделить текст»</b>: текст — <b>«Ввод команды»</b>, разделитель — <b>«Новые строки»</b>.</li>
      <li>Добавьте <b>«Повторить с каждым»</b> — для результата шага 2. Следующие действия кладите внутрь повтора.</li>
      <li><b>«Разделить текст»</b>: текст — <b>«Объект повтора»</b>, разделитель — <b>«Свой»</b>, впишите символ <b>|</b>.</li>
      <li><b>«Получить объект из списка»</b> → <b>«Первый объект»</b> — это время.</li>
      <li>Ещё раз <b>«Получить объект из списка»</b> из результата шага 4 → <b>«Последний объект»</b> — это название.</li>
      <li><b>«Создать будильник»</b> (приложение «Часы»): время — результат шага 5, метка — результат шага 6.</li>
      <li>Готово. Нажмите здесь «Будильники на сегодня» — при первом запуске iPhone спросит разрешение.</li></ol>
      <div class="mu xs" style="margin-top:6px">Будильники одноразовые. Если перенесли дело — нажмите кнопку снова, а лишний будильник выключите в «Часах».</div></details>
    <div class="prev-sec"><b class="sm">Способ 2. Звук календаря</b>
    <div class="mu xs" style="margin-top:4px">${isOn('ics') ? 'Скачайте файл в карточке «Экспорт в календарь телефона» выше — напоминания придут из «Календаря».' : 'Нужна функция «Экспорт в календарь телефона» (сейчас убрана): с её файлом напоминания придут из «Календаря».'} Звук для них: <b>Настройки iPhone → Звуки, тактильные сигналы → Предупреждения календаря</b> → любой звук или свой рингтон. Это один звук для всего календаря.</div></div>
    <div class="prev-sec"><b class="sm">Чтобы push не терялись</b>
    <div class="mu xs" style="margin-top:4px">Настройки iPhone → Уведомления → WINTER ARC: разрешить, «Звуки» включены, стиль «Баннеры» — «Постоянно». В режиме «Фокус» добавьте WINTER ARC в разрешённые приложения.</div></div></div>`;
}

// Строки для команды iPhone: «ЧЧ:ММ|Название» для каждого будущего напоминания дня.
export function alarmLines(dayOffset = 0, now = Date.now()) {
  const k = key(addDays(today(), dayOffset)), from = Math.max(now, startAt(k, '00:00')), to = startAt(k, '23:59') + 59e3;
  const seen = new Set(), out = [];
  remindersBetween(from, to).forEach(r => {
    const d = new Date(r.at), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const line = hm + '|' + reminderTitle(r).replace(/\s*[|\r\n]+\s*/g, ' ').replace(/^🔔 /, '').slice(0, 80);
    if (!seen.has(line)) { seen.add(line); out.push(line); }
  });
  return out.slice(0, 40);
}

// Будильник «Часов» ставится без даты: он прозвенит в ближайшее наступление этого времени.
// Поэтому из будильников на завтра безопасно ставить только те, чьё время уже прошло сегодня
// (раньше текущей минуты) — остальные прозвенели бы ещё сегодня.
export function splitTomorrow(lines, now = Date.now()) {
  const d = new Date(now), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return { now: hm, ok: lines.filter(l => l.slice(0, 5) < hm), later: lines.filter(l => l.slice(0, 5) >= hm) };
}
function sendAlarms(lines, off) {
  const url = 'shortcuts://run-shortcut?name=' + encodeURIComponent(scName()) + '&input=text&text=' + encodeURIComponent(lines.join('\n'));
  toast(`Передаю в «Команды»: ${lines.length} — ${fmt(addDays(today(), off), { day: 'numeric', month: 'short' })}`, 'ok');
  location.href = url;
}
const changed = () => { save(); UI.render(); };
on({
  'n-def': el => {
    const m = +el.dataset.v, a = N().defaultRemind, i = a.indexOf(m);
    if (i >= 0) a.splice(i, 1); else { if (a.length >= 5) { toast('Можно выбрать до 5 напоминаний.'); return; } a.push(m); a.sort((x, y) => y - x); }
    changed();
  },
  'n-log-clear': () => { if (!window.confirm('Очистить журнал уведомлений?')) return; clearAlarmLog(); UI.render(); },
  'n-alarms': el => {
    const off = +el.dataset.v, lines = alarmLines(off);
    if (!lines.length) { toast(off ? 'На завтра напоминаний нет.' : 'Сегодня больше нет напоминаний.'); return; }
    if (!off) return sendAlarms(lines, 0);
    const sp = splitTomorrow(lines), day = fmt(addDays(today(), 1), { day: 'numeric', month: 'long' });
    if (!sp.later.length) return sendAlarms(lines.map(l => l + ' · ' + day), 1);
    UI.modal = { alarms: sp.ok.map(l => l + ' · ' + day) };
    openModal(`<div class="card-h"><h2>Будильники на завтра</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="stack sm"><div>Будильник в «Часах» ставится без даты и звонит в ближайшее такое время. Сейчас ${esc(sp.now)}, поэтому будильники на завтра позже ${esc(sp.now)} прозвенели бы <b>ещё сегодня</b>.</div>
      <div class="banner" style="margin:0">${ic('bell')}<div class="grow">${sp.ok.length ? `Можно поставить сейчас: ${sp.ok.length} (до ${esc(sp.now)}). ` : ''}Отложить: ${sp.later.length} — ${sp.later.slice(0, 5).map(l => esc(l.slice(0, 5))).join(', ')}${sp.later.length > 5 ? '…' : ''}. Их поставьте кнопкой «Будильники на сегодня» завтра утром.</div></div></div>
      <div class="acts">${sp.ok.length ? `<button class="btn p" data-a="n-alarms-ok">⏰ Поставить ${sp.ok.length} сейчас</button>` : ''}<button class="btn ghost" data-a="close">${sp.ok.length ? 'Отмена' : 'Понятно'}</button></div>`);
    UI.modal = { alarms: sp.ok.map(l => l + ' · ' + day) };
  },
  'n-alarms-ok': () => { const L = UI.modal && UI.modal.alarms; closeModal(); if (L && L.length) sendAlarms(L, 1); }
});
export const NCHANGES = {
  'n-sw': el => {
    const f = el.dataset.f, n = N();
    if (f === 'alarmSound') { S.cfg.settings.alarmSound = el.checked; if (!el.checked) restartSound(); }
    else if (f === 'quiet') { n.quietFrom = el.checked ? DEF.quietFrom : ''; n.quietTo = el.checked ? (n.quietTo || '07:00') : ''; }
    else n[f] = el.checked ? DEF[f] : '';
    changed();
  },
  'n-time': el => {
    if (!/^\d{2}:\d{2}$/.test(el.value)) return;
    const f = el.dataset.f, n = N();
    if ((f === 'quietFrom' && el.value === n.quietTo) || (f === 'quietTo' && el.value === n.quietFrom)) { toast('Начало и конец тихих часов совпадают.', 'bad'); UI.render(); return; }
    n[f] = el.value; changed();
  },
  'n-chk': el => { N()[el.dataset.f] = el.checked; changed(); },
  'n-num': el => { N()[el.dataset.f] = +el.value; changed(); },
  'n-tone': el => { N().tone = TONES[el.value] ? el.value : 'classic'; save(); restartSound(); previewTone(); },
  'n-vol': el => { N().volume = Math.max(.05, Math.min(1, +el.value / 100)); save(); restartSound(); previewTone(); UI.render(); },
  'n-sc': el => { const v = el.value.trim().slice(0, 40); try { v ? localStorage.setItem(SHORTCUT, v) : localStorage.removeItem(SHORTCUT); } catch (e) {} UI.render(); }
};
