// Раздел «Уведомления»: звук и мелодия, напоминания по умолчанию, сводки, сроки задач, тихие часы, повтор push,
// журнал уведомлений и способы получить свой звук на iPhone (будильники «Часов» через «Команды» и звук календаря).
import { badgeCan } from './badge.js';
import { $, esc, toast, key, today, addDays, fmt } from './util.js';
import { S, save, TONES, onChange } from './store.js';
import { pushCfg, pushNewKey } from './push.js';
import { dailyOf, REMIND_OPTS, remindersBetween, reminderHead, startAt } from './remind.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';
import { isOn } from './features.js';
import { notifyState, previewTone, restartSound, alarmLog, clearAlarmLog, LOG_EV } from './alarm.js';

const N = () => S.cfg.settings.notify;
const DEF = { morning: '08:00', evening: '21:30', rescue: '21:00', dueTime: '09:00', quietFrom: '23:00' };
const tgl = (f, onv, label) => `<label class="row sm" style="gap:10px"><span class="switch"><input type="checkbox" data-c="n-sw" data-f="${f}" ${onv ? 'checked' : ''}><span></span></span>${label}</label>`;
const time = (f, v, label) => `<label class="row sm" style="gap:8px">${label}<input class="in t" type="time" data-c="n-time" data-f="${f}" value="${esc(v)}" style="min-height:34px;padding:5px 8px"></label>`;
const sec = (title, body, hint = '') => `<div class="prev-sec"><b>${title}</b>${hint ? `<div class="mu xs" style="margin:3px 0 8px">${hint}</div>` : '<div style="height:8px"></div>'}${body}</div>`;
export const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
const SHORTCUT = 'wa3:shortcut';
const scName = () => { try { return localStorage.getItem(SHORTCUT) || 'WinterArc'; } catch (e) { return 'WinterArc'; } };

// Три состояния: работает / нужно действие / не поддерживается — и одна кнопка.
function state() {
  const ns = notifyState(), btn = (off = '') => `<button class="btn p" data-a="al-perm"${off}>${ic('bell')} Включить напоминания</button>`;
  if (ns === 'granted') { const far = isOn('push') && pushCfg(); return { c: 'ok', t: 'Работает', d: far ? 'Напоминания придут, даже если приложение закрыто.' : 'Напоминания приходят, пока приложение открыто или свёрнуто. Чтобы приходили и при закрытом — раздел «Для опытных» ниже.', b: '' }; }
  if (ns === 'default') return { c: 'warn', t: 'Нужно действие', d: 'Нажмите кнопку и разрешите уведомления — телефон спросит один раз.', b: btn() };
  if (ns === 'denied') return { c: 'warn', t: 'Нужно действие', d: ios() ? 'Уведомления запрещены. Откройте «Настройки» iPhone → «Уведомления» → WINTER ARC и разрешите их.' : 'Уведомления запрещены. Разрешите их для этого сайта в настройках браузера и вернитесь сюда.', b: '' };
  if (ios() && !standalone()) return { c: 'warn', t: 'Нужно действие', d: 'На iPhone напоминания работают из приложения на экране «Домой»: «Поделиться» → «На экран „Домой“». Откройте его оттуда — и кнопка заработает.', b: btn(' disabled') };
  return { c: '', t: 'Не поддерживается', d: 'Этот браузер не показывает уведомления. Пока приложение открыто, напоминание всё равно появится окном со звуком.', b: btn(' disabled') };
}
// Простая часть: состояние, одна кнопка и то, что приходит каждый день. Остальное — под «Для опытных».
export function notifySimple() {
  const n = N(), x = state(), one = dailyOf(n), row = (f, label, hint) => `<div class="nrow"><div class="grow"><b class="sm">${label}</b><div class="mu xs">${hint}</div></div>${one === f ? time(f, n[f], '') : ''}<span class="switch-w">${tgl(f, one === f, '')}</span></div>`;
  return `<div class="card"><div class="card-h"><h2>Напоминания</h2><span class="tag ${x.c}" id="n-state">${x.t}</span></div><div class="mu sm">${x.d}</div>
    <div class="row wrap" style="gap:10px;margin-top:12px">${x.b}<button class="btn${x.b ? ' ghost' : ''}" data-a="al-test">Проверить</button></div></div>
    <div class="card"><h2>Каждый день — одно на выбор</h2>
    ${row('morning', 'Утром — план', '«Сегодня 5 дел, первое в 9:00 — Тренировка»')}
    ${row('rescue', 'Вечером — если чуть-чуть не хватило', '«Осталась одна отметка, и день засчитан». Приходит, только когда это правда.')}
    ${row('evening', 'Перед сном — итог', '«Сделано 3 из 5. Отметьте, что успели»')}
    <div class="mu xs" style="margin-top:10px">После пропуска вместо него придёт предупреждение о серии. Если всё выключено, предупреждения не будет. В день обзора недели приходит только напоминание об обзоре.</div>
    <div class="mu xs" style="margin-top:6px">О делах, задачах и привычках напоминает то время, которое вы выбрали в их окне.</div></div>`;
}
export const badgeCard = () => `<div class="card"><div class="row between" style="gap:12px;flex-wrap:nowrap"><div class="grow"><b class="sm">Число на иконке</b><div class="mu xs">Сколько дел и привычек осталось сегодня. Пока приложение закрыто, обновляется, когда приходит уведомление.${!badgeCan() ? ' Этот браузер число не показывает' + (ios() && !standalone() ? ' — откройте приложение с экрана «Домой».' : '.') : ios() ? ' На iPhone нужно: Настройки (Settings) → Уведомления (Notifications) → WINTER ARC → Наклейки (Badges).' : ''}</div></div><label class="row"><span class="switch"><input type="checkbox" data-c="n-chk" data-f="badge" ${N().badge !== false ? 'checked' : ''} aria-label="Число на иконке"><span></span></span></label></div></div>`;
export function notifyMain() {
  const n = N(), st = S.cfg.settings;
  let h = '<div class="card"><h2>Как напоминать</h2>';

  h += sec('Звук в открытом приложении', `<div class="row wrap" style="gap:14px">${tgl('alarmSound', st.alarmSound, 'Звук сигнала')}
      <select class="in t" data-c="n-tone" aria-label="Мелодия">${Object.entries(TONES).map(([v, t]) => `<option value="${v}"${n.tone === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn sm" data-a="al-preview">▶ Послушать</button></div>
    <label class="fl">Громкость: <b>${Math.round(n.volume * 100)}%</b></label><input type="range" class="rng" min="5" max="100" step="5" value="${Math.round(n.volume * 100)}" data-c="n-vol" data-u="%" aria-label="Громкость">`,
    'Мелодия играет, пока приложение открыто (можно свёрнутым). Push-уведомление на iPhone приходит со стандартным звуком системы' + (isOn('iphone') ? ' — как поставить свой звук, написано ниже, в карточке «Свой звук на iPhone».' : '.'));

  h += sec('Напоминания по умолчанию', `<div class="chips">${REMIND_OPTS.map(([m, t]) => `<button type="button" class="chip ${n.defaultRemind.includes(m) ? 'on' : ''}" data-a="n-def" data-v="${m}">${t}</button>`).join('')}</div>`,
    'Сами ставятся во все новые дела и задачи со временем. В окне дела их можно поменять.');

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
    <div class="mu xs" style="margin:4px 0 10px">Приложение передаёт напоминания на ближайшие 24 часа в «Команды», а команда ставит будильники в «Часах». Сначала она убирает прежние будильники WINTER ARC (метка ${MARK}), потом ставит актуальные — будильники сделанных, удалённых и перенесённых дел исчезают сами. Будильник звонит даже в беззвучном режиме и не замолчит, пока его не выключить; звук можно поменять в «Часах» на любой, в том числе свой рингтон.</div>
    <div class="row wrap" style="gap:8px"><button class="btn sm p" data-a="n-alarms" data-v="0">⏰ Обновить будильники</button><button class="btn sm" data-a="n-alarms" data-v="1">⏰ На завтра</button>
      <label class="row sm" style="gap:6px">Команда: <input class="in t" data-c="n-sc" value="${esc(scName())}" maxlength="40" style="min-height:34px;padding:5px 8px;width:130px"></label></div>
    <div style="margin-top:12px"><label class="row sm" style="gap:10px"><span class="switch"><input type="checkbox" data-c="n-alarm-auto" ${autoOn() ? 'checked' : ''}><span></span></span>Ставить сразу при сохранении</label>
      <div class="mu xs" style="margin-top:4px">Сохранили дело с напоминанием, перенесли его или отметили «Сделано» — приложение само запустит команду. iPhone на секунду откроет «Команды»; вернитесь в приложение смахиванием. Правки, которые будильников не касаются, команду не запускают.</div></div>
    <div style="margin-top:12px"><label class="row sm" style="gap:10px"><span class="switch"><input type="checkbox" data-c="n-chk" data-f="alarmSum" ${N().alarmSum !== false ? 'checked' : ''}><span></span></span>Сводки — тоже будильником</label>
      <div class="mu xs" style="margin-top:4px">«План на сегодня», «Итог дня» и «Обзор недели». Если выключить, они придут обычным уведомлением, без будильника.</div></div>
    <div style="margin-top:12px"><b class="sm">Сами в 06:00, 12:00 и 18:00</b>
      <div class="mu xs" style="margin:4px 0 8px">Автоматизация «Команд» три раза в день обновляет будильники без вас — даже если приложение закрыто. Список команда берёт с вашего push-сервера по личной ссылке (в ней ключ: не показывайте её другим).</div>
      ${alarmsUrl() ? `<div class="row wrap" style="gap:8px"><button class="btn sm" data-a="n-alarm-url">Скопировать ссылку</button><button class="btn sm ghost" data-a="n-alarm-newurl">Сменить ссылку</button></div><div class="mu xs" style="margin-top:6px">Ссылка здесь не показывается, чтобы она не попала на скриншот. Если её кто-то увидел — смените: старая сразу перестанет работать.</div>`
        : `<div class="banner" style="margin:0">${ic('bell')}<div class="grow sm">${pushCfg() ? 'Ссылка появится после следующей отправки напоминаний на сервер — откройте приложение с интернетом.' : 'Нужен подключённый push-сервер — карточка «Push-уведомления» выше. Без него работает «Сразу при сохранении» и кнопка «Обновить будильники».'}</div></div>`}</div>
    <details style="margin-top:10px"><summary class="sm" style="cursor:pointer">Как один раз создать команду (5 минут)</summary><ol class="sm" style="margin:8px 0 0;padding-left:20px;line-height:1.6">
      <li>Приложение <b>«Команды» (Shortcuts)</b> → <b>+</b> → назовите команду <b>${esc(scName())}</b> (точно как в поле выше). Если команда уже есть — откройте её, удалите старые шаги и соберите заново.</li>
      <li><b>If</b> («Если»): <b>Shortcut Input</b> («Ввод команды») → <b>does not have any value</b> («не имеет значения»). Между If и Otherwise — <b>Get Contents of URL</b> («Получить содержимое URL») со ссылкой из блока выше. Между Otherwise и End If — <b>Text</b> («Текст»), в нём <b>Shortcut Input</b>.</li>
      <li>После End If: <b>Find Alarms</b> («Найти будильники») → <b>Add Filter</b>: <b>Label contains ${MARK}</b>. Значок скопируйте: <button class="btn sm" data-a="n-alarm-mark">Скопировать ${MARK}</button> — снежинка с клавиатуры может не подойти. Без фильтра команду не запускайте: она удалит все ваши будильники.</li>
      <li><b>If</b>: переменная <b>Alarms</b> из шага 3 → <b>has any value</b> («имеет любое значение»). Внутрь — <b>Delete Alarms</b> («Удалить будильники») с той же переменной <b>Alarms</b>.</li>
      <li>После End If: <b>Split Text</b> («Разделить текст») — <b>If Result</b> («Результат Если») от <b>самого первого</b> If, разделитель <b>New Lines</b>.</li>
      <li><b>Repeat with Each</b> («Повторить с каждым») для <b>Split Text</b>. Внутрь — <b>If</b>: <b>Repeat Item</b> («Объект повтора») <b>contains</b> <b>|</b>. Внутрь этого If добавьте шаги 7–9.</li>
      <li><b>Split Text</b>: <b>Repeat Item</b>, разделитель <b>Custom</b> («Свой») — <b>|</b>.</li>
      <li><b>Get Item from List</b> («Получить объект из списка») дважды: <b>First Item</b> (время) и <b>Last Item</b> (название) — оба из <b>Split Text</b> шага 7.</li>
      <li><b>Add Alarm</b> («Создать будильник»): время — <b>Item from List</b> от First Item, название — <b>Item from List</b> от Last Item.</li>
      <li>Готово. Нажмите здесь «Обновить будильники» — при первом запуске iPhone спросит разрешения, разрешите «Всегда» (Always Allow). На вопрос об удалении проверьте, что у всех будильников есть ${MARK}, и нажмите <b>Delete Always</b>. Если такой кнопки нет: Настройки iPhone → Приложения → Команды → Дополнения → разрешить удаление без подтверждения.</li></ol></details>
    <details style="margin-top:8px"><summary class="sm" style="cursor:pointer">Как настроить запуск в 6, 12 и 18 часов (3 минуты)</summary><ol class="sm" style="margin:8px 0 0;padding-left:20px;line-height:1.6">
      <li>«Команды» → вкладка <b>«Автоматизация» (Automation)</b> → <b>+</b> → <b>«Время суток» (Time of Day)</b> → <b>06:00</b>, <b>«Ежедневно» (Daily)</b>.</li>
      <li>Отметьте <b>«Выполнять сразу» (Run Immediately)</b>, «Уведомлять при выполнении» можно выключить → «Далее».</li>
      <li>Действие <b>«Запустить команду» (Run Shortcut)</b> → <b>${esc(scName())}</b>. Ввод не задавайте — без него команда сама заберёт список по ссылке.</li>
      <li>Повторите для <b>12:00</b> и <b>18:00</b>.</li>
      <li>Чтобы прозвеневшие будильники исчезали сразу: так же добавьте автоматизацию <b>«Будильник» (Alarm)</b> → <b>Any Alarm</b>, <b>Is Stopped</b> («остановлен») с действием <b>Run Shortcut</b> → <b>${esc(scName())}</b>, поле Input (ввод) — пустое.</li></ol>
      <div class="mu xs" style="margin-top:6px">Будильник «Часов» ставится без даты, поэтому команда ставит только то, что прозвенит в ближайшие 24 часа; остальное — следующий запуск. Если в момент запуска iPhone заблокирован, iOS может выполнить автоматизацию при разблокировке.</div></details>
    <div class="prev-sec"><b class="sm">Способ 2. Звук календаря</b>
    <div class="mu xs" style="margin-top:4px">${isOn('ics') ? 'Скачайте файл в карточке «Экспорт в календарь телефона» выше — напоминания придут из «Календаря».' : 'Нужна функция «Экспорт в календарь телефона» (сейчас убрана): с её файлом напоминания придут из «Календаря».'} Звук для них: <b>Настройки iPhone → Звуки, тактильные сигналы → Предупреждения календаря</b> → любой звук или свой рингтон. Это один звук для всего календаря.</div></div>
    <div class="prev-sec"><b class="sm">Чтобы push не терялись</b>
    <div class="mu xs" style="margin-top:4px">Настройки iPhone → Уведомления → WINTER ARC: разрешить, «Звуки» включены, стиль «Баннеры» — «Постоянно». В режиме «Фокус» добавьте WINTER ARC в разрешённые приложения.</div></div></div>`;
}

// Строки для команды iPhone: «ЧЧ:ММ|Название» для каждого будущего напоминания дня.
export function alarmLines(dayOffset = 0, now = Date.now()) {
  const k = key(addDays(today(), dayOffset)), from = Math.max(now, startAt(k, '00:00')), to = startAt(k, '23:59') + 59e3;
  const seen = new Set(), out = [];
  remindersBetween(from, to).filter(rings).forEach(r => {
    const d = new Date(r.at), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const line = hm + '|' + reminderHead(r).replace(/\s*[|\r\n]+\s*/g, ' ').replace(/^🔔 /, '').slice(0, 80);
    if (!seen.has(line)) { seen.add(line); out.push(line); }
  });
  return out.slice(0, 40);
}

/* ---------- будильники ставятся сами ----------
   Команда «Команд» сначала удаляет все будильники с меткой ❄, потом ставит переданные — так будильники
   сделанных, удалённых и перенесённых дел исчезают. Список — на ближайшие 24 часа: будильник «Часов»
   без даты звонит в ближайшее такое время, поэтому дальше суток ставить нельзя.
   (А) Автоматизация «Команд» в 6, 12 и 18 часов запускает команду без текста — та забирает список
       с push-сервера по личной ссылке (alarmsUrl, GET /alarms). Сервер отдаёт то же, что alarmEntries.
   (Б) «Сразу при сохранении»: после правки приложение само запускает команду, если будильники изменились. */
export const MARK = '❄', AUTO_KEY = 'wa3:alarm-auto', SENT_KEY = 'wa3:alarm-sent';
const hhmm2 = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
// Сводки (утренняя, итог дня, обзор недели) можно не ставить будильником: уведомления о них остаются.
const rings = r => N().alarmSum !== false || !['morning', 'evening', 'review', 'rescue', 'risk'].includes(r.kind);
export function alarmEntries(now = Date.now()) {
  const seen = new Set(), out = [], today = new Date(now).toDateString();
  remindersBetween(now + 1, now + 864e5).filter(rings).forEach(r => {
    if (r.at <= now || r.at > now + 864e5) return;
    const d = new Date(r.at), tail = d.toDateString() === today ? '' : ' · ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    const line = hhmm2(d) + '|' + MARK + ' ' + reminderHead(r).replace(/\s*[|\r\n]+\s*/g, ' ').replace(/^🔔 /, '').slice(0, 80) + tail;
    if (!seen.has(line)) { seen.add(line); out.push({ at: r.at, line }); }
  });
  return out.sort((a, b) => a.at - b.at).slice(0, 40);
}
// Текст для команды; пустой список — «-»: команда удалит старые будильники и не поставит новых.
export const alarmsText = L => L.map(e => e.line).join('\n') || '-';
// Изменились ли будильники с прошлой передачи. Само течение времени не считается: прозвеневшие выпадают,
// а в окно входят новые завтрашние — это не правка (их поставит следующий запуск по расписанию).
export function alarmsChanged(sent, cur, now = Date.now()) {
  if (!sent) return cur.length > 0;
  const a = (sent.list || []).filter(x => +x.split('|')[0] > now).sort().join('\n');
  const b = cur.filter(e => e.at <= sent.end).map(e => e.at + '|' + e.line).sort().join('\n');
  return a !== b;
}
// Личная ссылка для автоматизации: push-сервер + устройство + ключ (ключ появляется при отправке списка).
export const alarmsUrl = () => { const c = pushCfg(); return c && c.url && c.device && c.akey ? `${c.url}/alarms?d=${c.device}&k=${c.akey}` : ''; };
const autoOn = () => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch (e) { return false; } };
const readSent = () => { try { return JSON.parse(localStorage.getItem(SENT_KEY)); } catch (e) { return null; } };
function runAlarms(L, now = Date.now()) {
  try { localStorage.setItem(SENT_KEY, JSON.stringify({ end: now + 864e5, list: L.map(e => e.at + '|' + e.line) })); } catch (e) {}
  location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(scName()) + '&input=text&text=' + encodeURIComponent(alarmsText(L));
}
let autoT = 0, autoInit = false;
function autoCheck(tries = 0) {
  if (!autoOn() || !S.cfg) return;
  // Не посреди правки: открыто окно или приложение свёрнуто — попробовать чуть позже.
  if (((typeof document !== 'undefined' && document.hidden) || ($('#modal') && $('#modal').innerHTML)) && tries < 20) { autoT = setTimeout(() => autoCheck(tries + 1), 1500); return; }
  const now = Date.now(), L = alarmEntries(now);
  if (!alarmsChanged(readSent(), L, now)) return;
  toast(L.length ? `Ставлю будильники в «Часах»: ${L.length}` : 'Убираю будильники в «Часах»', 'ok');
  runAlarms(L, now);
}
export function initAutoAlarms() {
  if (autoInit) return; autoInit = true;
  onChange(kind => { if (kind === 'save' && autoOn()) { clearTimeout(autoT); autoT = setTimeout(autoCheck, 1200); } });
}

// Будильник «Часов» ставится без даты: он прозвенит в ближайшее наступление этого времени.
// Поэтому из будильников на завтра безопасно ставить только те, чьё время уже прошло сегодня
// (раньше текущей минуты) — остальные прозвенели бы ещё сегодня.
export function splitTomorrow(lines, now = Date.now()) {
  const d = new Date(now), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return { now: hm, ok: lines.filter(l => l.slice(0, 5) < hm), later: lines.filter(l => l.slice(0, 5) >= hm) };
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
    // Команда сначала убирает все будильники ${MARK}, поэтому передаётся всё на ближайшие сутки — и сегодня, и завтра.
    if (!off) { const L = alarmEntries(); toast(L.length ? `Передаю в «Команды»: ${L.length} на ближайшие сутки` : 'Будильников на ближайшие сутки нет — уберу прежние', 'ok'); return runAlarms(L); }
    if (!lines.length) { toast('На завтра напоминаний нет.'); return; }
    const sp = splitTomorrow(lines), day = fmt(addDays(today(), 1), { day: 'numeric', month: 'long' });
    if (!sp.later.length) return runAlarms(alarmEntries());
    UI.modal = { alarms: sp.ok.map(l => l + ' · ' + day) };
    openModal(`<div class="card-h"><h2>Будильники на завтра</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="stack sm"><div>Будильник в «Часах» ставится без даты и звонит в ближайшее такое время. Сейчас ${esc(sp.now)}, поэтому будильники на завтра позже ${esc(sp.now)} прозвенели бы <b>ещё сегодня</b>.</div>
      <div class="banner" style="margin:0">${ic('bell')}<div class="grow">${sp.ok.length ? `Можно поставить сейчас: ${sp.ok.length} (до ${esc(sp.now)}). ` : ''}Отложить: ${sp.later.length} — ${sp.later.slice(0, 5).map(l => esc(l.slice(0, 5))).join(', ')}${sp.later.length > 5 ? '…' : ''}. Их поставит запуск в 06:00 или кнопка «Обновить будильники» завтра. Сегодняшние будильники при этом останутся.</div></div></div>
      <div class="acts">${sp.ok.length ? `<button class="btn p" data-a="n-alarms-ok">⏰ Поставить ${sp.ok.length} сейчас</button>` : ''}<button class="btn ghost" data-a="close">${sp.ok.length ? 'Отмена' : 'Понятно'}</button></div>`);
    UI.modal = { alarms: sp.ok.map(l => l + ' · ' + day) };
  },
  'n-alarms-ok': () => { closeModal(); runAlarms(alarmEntries()); },
  'n-alarm-mark': async () => { try { await navigator.clipboard.writeText(MARK); toast('Значок скопирован', 'ok'); } catch (e) { window.prompt('Скопируйте значок:', MARK); } },
  'n-alarm-newurl': () => openModal(`<div class="card-h"><h2>Сменить ссылку?</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="mu sm" style="margin:6px 0 12px">Старая ссылка сразу перестанет работать. Скопируйте новую и вставьте её в команду <b>${esc(scName())}</b> → «Get Contents of URL». Сделайте это сразу: со старой ссылкой запуск по расписанию уберёт будильники ${MARK} и не поставит новые.</div>
      <div class="acts"><button class="btn p" data-a="n-alarm-newurl-ok">Сменить</button><button class="btn ghost" data-a="close">Отмена</button></div>`),
  'n-alarm-newurl-ok': async el => {
    if (el && el.disabled) return; if (el) el.disabled = true;
    try { await pushNewKey(); closeModal(); UI.render(); toast('Ссылка сменена. Нажмите «Скопировать ссылку» и вставьте её в команду', 'ok'); }
    catch (e) { if (el) el.disabled = false; toast('Не удалось сменить, прежняя ссылка работает. ' + (e.message || ''), 'bad'); }
  },
  'n-alarm-url': async () => { const u = alarmsUrl(); if (!u) return; try { await navigator.clipboard.writeText(u); toast('Ссылка скопирована — вставьте её в «Получить содержимое URL»', 'ok'); } catch (e) { window.prompt('Скопируйте ссылку:', u); } }
});
export const NCHANGES = {
  'n-sw': el => {
    const f = el.dataset.f, n = N();
    if (f === 'alarmSound') { S.cfg.settings.alarmSound = el.checked; if (!el.checked) restartSound(); }
    else if (f === 'quiet') { n.quietFrom = el.checked ? DEF.quietFrom : ''; n.quietTo = el.checked ? (n.quietTo || '07:00') : ''; }
    // Ежедневное уведомление одно: включили другое — прежнее молчит, но его время запоминается.
    else if (['morning', 'evening', 'rescue'].includes(f)) { if (el.checked) { n[f] = n[f] || DEF[f]; n.daily = f; } else n.daily = ''; }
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
  'n-alarm-auto': el => {
    try { el.checked ? localStorage.setItem(AUTO_KEY, '1') : localStorage.removeItem(AUTO_KEY); } catch (e) {}
    if (el.checked) { initAutoAlarms(); toast('Включено. Сейчас поставлю будильники на ближайшие сутки', 'ok'); setTimeout(() => runAlarms(alarmEntries()), 600); }
  },
  'n-sc': el => { const v = el.value.trim().slice(0, 40); try { v ? localStorage.setItem(SHORTCUT, v) : localStorage.removeItem(SHORTCUT); } catch (e) {} UI.render(); }
};

// Открытый раздел «Для опытных» не закрывается при перерисовке.
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('toggle', e => { if (e.target && e.target.id === 'n-more') UI.nMore = e.target.open; }, true);
