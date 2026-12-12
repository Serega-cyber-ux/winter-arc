// Настройки: профиль, оформление (пресеты, описание словами, ручная настройка), день и планировщик,
// категории, ИИ, конфигурации, резервные копии и восстановление.
import { $, esc, uid, key, today, isTime, isKey, fmt, toast, downloadFile, clone } from './util.js';
import { S, save, switchTo, createConfig, deleteConfig, backupOne, backupAll, restore, restoreClashes, aiKey, emptyConfig, hasSnapshot, snapshot } from './store.js';
import { PRESETS, FONT_NAMES, analyzeStyle, tokens, applyTheme } from './themes.js';
import { UI, on, head, sw, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';
import { notifyState, setAlarmSound } from './alarm.js';
import { buildICS } from './calendar.js';
import { pushCfg, pushSupport, pushConnect, pushSync, pushDisconnect, pushTest, pushStatus, explainStatus } from './push.js';

const card = (t, body, sub = '') => `<div class="card"><div class="card-h"><div><h2>${t}</h2>${sub ? `<div class="mu xs" style="margin-top:3px">${sub}</div>` : ''}</div></div>${body}</div>`;
const fileName = () => 'winter-arc-' + (S.cfg.meta.name || 'config').replace(/[^\p{L}\d]+/gu, '-').toLowerCase().slice(0, 30) + '-' + key(today()) + '.json';

export function viewSettings() {
  const c = S.cfg, th = c.theme, t = tokens(th), st = c.settings;
  let h = head('Настройки', 'Всё хранится только на этом устройстве. Резервная копия — единственный способ перенести данные.');
  h += card('Профиль', `<div class="grid g2"><div><label class="fl" for="s-name">Ваше имя (для приветствия)</label><input class="in" id="s-name" data-c="s-name" value="${esc(c.profile.name)}" maxlength="60"></div><div><label class="fl" for="s-cfg">Название конфигурации</label><input class="in" id="s-cfg" data-c="s-cfg" value="${esc(c.meta.name)}" maxlength="60"></div></div>`);

  // Оформление
  h += card('Оформление', `<div class="theme-grid">${Object.entries(PRESETS).map(([id, p]) => `<button class="tcard ${th.preset === id ? 'on' : ''}" data-a="s-preset" data-v="${id}" style="background:${esc(p.t.bg)};color:${esc(p.t.text)};font-family:inherit"><div class="sw"><i style="background:${esc(p.t.surface2)}"></i><i style="background:${esc(p.t.accent)}"></i><i style="background:${esc(p.t.accent2)}"></i></div><b>${esc(p.name)}</b></button>`).join('')}</div>
    <label class="fl" for="s-desc">Опишите стиль словами</label><textarea class="in" id="s-desc" rows="3" placeholder="Например: светлый, спокойный, мятные акценты, округлый шрифт, без анимации">${esc(th.description)}</textarea>
    <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-a="s-desc">${ic('spark')} Подобрать по описанию</button><span class="mu xs" id="s-found">${UI.styleFound ? esc(UI.styleFound) : ''}</span></div>
    <div class="prev-sec"><b>Ручная настройка</b><div class="grid g3" style="margin-top:4px">
      <div><label class="fl" for="s-acc">Акцент</label><input class="in" type="color" id="s-acc" data-c="s-ov" data-f="accent" value="${/^#[0-9a-f]{6}$/i.test(t.accent) ? t.accent : '#E0414F'}"></div>
      <div><label class="fl" for="s-acc2">Второй акцент</label><input class="in" type="color" id="s-acc2" data-c="s-ov" data-f="accent2" value="${/^#[0-9a-f]{6}$/i.test(t.accent2) ? t.accent2 : '#F29E4C'}"></div>
      <div><label class="fl" for="s-rad">Скругление: ${t.radius}px</label><input type="range" id="s-rad" min="0" max="28" value="${t.radius}" data-c="s-ov" data-f="radius" style="width:100%"></div>
      <div><label class="fl" for="s-font">Шрифт текста</label><select class="in" id="s-font" data-c="s-ov" data-f="font">${Object.entries(FONT_NAMES).map(([v, n]) => `<option value="${v}"${t.font === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label class="fl" for="s-hfont">Шрифт заголовков</label><select class="in" id="s-hfont" data-c="s-ov" data-f="headFont">${Object.entries(FONT_NAMES).map(([v, n]) => `<option value="${v}"${t.headFont === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label class="fl" for="s-mot">Анимация</label><select class="in" id="s-mot" data-c="s-ov" data-f="motion">${[[0, 'Выключена'], [0.6, 'Спокойная'], [1, 'Обычная'], [1.3, 'Живая']].map(([v, n]) => `<option value="${v}"${Math.abs(t.motion - v) < .05 ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
    </div>
    <div class="row wrap" style="margin-top:12px;gap:18px"><label class="row sm">${sw('s-glow', !!t.glow, 's-glow')} Свечение акцентов</label><label class="row sm">${sw('s-case', t.headCase === 'uppercase', 's-case')} Заголовки заглавными</label></div>
    ${Object.keys(th.overrides).length ? `<button class="btn sm ghost" style="margin-top:12px" data-a="s-ov-reset">${ic('undo')} Сбросить ручные изменения</button>` : ''}</div>`, 'Тема хранится в конфигурации и восстанавливается вместе с резервной копией.');

  // День и планировщик
  h += card('День и планировщик', `<div class="grid g3">
    <div><label class="fl" for="s-ds">Начало дня</label><input class="in" type="time" id="s-ds" data-c="s-set" data-f="dayStart" value="${st.dayStart}"></div>
    <div><label class="fl" for="s-de">Конец дня</label><input class="in" type="time" id="s-de" data-c="s-set" data-f="dayEnd" value="${st.dayEnd}"></div>
    <div><label class="fl" for="s-mt">Задачам не больше, ч в день</label><input class="in" type="number" min="0" max="16" step="0.5" id="s-mt" data-c="s-set" data-f="maxTaskHours" value="${st.maxTaskHours}"></div>
    <div><label class="fl" for="s-bf">Запас между делами, мин</label><input class="in" type="number" min="0" max="120" step="5" id="s-bf" data-c="s-set" data-f="bufferMin" value="${st.bufferMin}"></div>
    <div><label class="fl" for="s-ov">День перегружен от, ч занятости</label><input class="in" type="number" min="1" max="24" id="s-ov" data-c="s-set" data-f="overloadHours" value="${st.overloadHours}"></div>
    <div></div>
    <div><label class="fl" for="s-ss">Сезон: начало</label><input class="in" type="date" id="s-ss" data-c="s-season" data-f="start" value="${st.season.start}"></div>
    <div><label class="fl" for="s-se">Сезон: конец</label><input class="in" type="date" id="s-se" data-c="s-season" data-f="end" value="${st.season.end}"></div>
  </div>`, 'Планировщик ставит задачи только в свободное время внутри этих границ и не забивает весь день.');

  // Категории
  h += card('Категории', `${c.categories.map(k => `<div class="lrow"><input type="color" class="in" style="width:48px;padding:4px" value="${esc(k.color)}" data-c="s-cat" data-f="color" data-v="${esc(k.id)}" aria-label="Цвет"><input class="in grow" value="${esc(k.name)}" maxlength="40" data-c="s-cat" data-f="name" data-v="${esc(k.id)}">${k.id === 'other' ? '<span style="width:38px"></span>' : `<button class="ib" data-a="s-cat-del" data-v="${esc(k.id)}" aria-label="Удалить категорию">${ic('trash')}</button>`}</div>`).join('')}
    <button class="btn sm" style="margin-top:10px" data-a="s-cat-add">${ic('plus')} Категория</button>`);

  // Напоминания
  const ns = notifyState(), ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const nsText = { granted: '<span class="tag ok">системные уведомления включены</span>', denied: '<span class="tag bad">уведомления запрещены</span> <span class="mu xs">Разрешите их для этого сайта в настройках браузера.</span>', default: `<button class="btn sm p" data-a="al-perm">${ic('bell')} Разрешить уведомления</button>`, unsupported: '<span class="tag">браузер не поддерживает системные уведомления</span>' }[ns];
  h += card('Напоминания', `<div class="mu sm">Напоминание включается в окне дела или задачи: «в момент начала», «за 10 минут» и т. д. Когда время приходит, появляется окно со звуком, которое не исчезает, пока вы не нажмёте «Выключить» или «Отложить», и системное уведомление.</div>
    <div class="row wrap" style="margin-top:12px;gap:10px">${nsText}</div>
    <div class="row wrap" style="margin-top:12px;gap:18px"><label class="row sm">${sw('s-alsound', c.settings.alarmSound, 's-alsound')} Звук сигнала</label><button class="btn sm" data-a="al-test">${ic('bell')} Проверить напоминание</button></div>
    ${ios && !standalone ? '<div class="banner" style="margin-top:12px">На iPhone и iPad системные уведомления работают, только если добавить приложение на экран «Домой» (Поделиться → На экран «Домой») и открыть его оттуда.</div>' : ''}
    <div class="mu xs" style="margin-top:10px">Важно: у приложения нет своего сервера, поэтому напоминания срабатывают, пока приложение открыто — во вкладке или как установленное приложение, можно свёрнутым. Если браузер полностью закрыт, напоминание придёт, только когда вы снова откроете приложение (в течение 2 часов после срока). В фоновой вкладке браузер может задержать сигнал до минуты.</div>`);

  // Календарь телефона
  h += card('Напоминания в календаре телефона', `<div class="mu sm">Скачайте файл и откройте его на телефоне: дела и задачи с напоминаниями попадут в календарь, и напоминать будет сам телефон — даже при закрытом приложении. Регулярные дела переносятся как повторяющиеся события.</div>
    <label class="row sm" style="margin-top:12px"><input type="checkbox" id="cal-only" checked style="width:18px;height:18px"> Только дела и задачи с напоминаниями</label>
    <div class="row wrap" style="margin-top:12px"><button class="btn p" data-a="cal-export">${ic('download')} Скачать для календаря (.ics)</button></div>
    <div class="mu xs" style="margin-top:10px"><b>iPhone:</b> откройте файл → «Добавить все». <b>Android / Google Календарь:</b> calendar.google.com → Настройки → «Импорт и экспорт» → выберите файл; затем на телефоне включите синхронизацию этого календаря. Календарь не следит за изменениями в приложении: после правок скачайте файл заново. Чтобы события не задвоились, импортируйте в отдельный календарь и перед повторным импортом очищайте его.</div>`);

  // Push-сервер
  const pc = pushCfg(), ps = pushSupport();
  h += card('Push-уведомления при закрытом приложении', `<div class="mu sm">Свой небольшой сервер присылает напоминания, даже когда браузер закрыт. Сервер разворачивается один раз бесплатно на Cloudflare — инструкция в <a href="https://github.com/Serega-cyber-ux/winter-arc/blob/main/server/README.md" target="_blank" rel="noopener">server/README.md</a>. На сервер передаются только названия и время напоминаний на 14 дней вперёд.</div>
    ${ps === 'unsupported' ? '<div class="banner" style="margin-top:12px">Этот браузер не поддерживает push-уведомления. На iPhone откройте приложение с экрана «Домой».</div>'
      : ps === 'https' ? '<div class="banner" style="margin-top:12px">Push работает, только когда приложение открыто по адресу https://.</div>'
      : pc ? `<div class="row wrap" style="margin-top:12px;gap:10px"><span class="tag ok">подключено</span><span class="mu sm">${esc(pc.url)}</span></div>
        <div class="mu xs" style="margin-top:6px">${pc.last ? 'Последняя синхронизация: ' + esc(new Date(pc.last).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : 'Ещё не синхронизировано'}</div>
        ${pc.error ? `<div class="banner bad" style="margin-top:8px">${esc(pc.error)}</div>` : ''}
        <div class="banner" id="push-st" style="margin-top:8px">Проверяю состояние на сервере…</div>
        <div class="row wrap" style="margin-top:12px"><button class="btn sm p" data-a="push-test">${ic('bell')} Проверить push</button><button class="btn sm" data-a="push-sync">Синхронизировать сейчас</button><button class="btn sm ghost" data-a="push-off">Отключить</button></div>
        <div class="mu xs" style="margin-top:8px">«Проверить push»: через минуту сервер пришлёт тестовое уведомление. Сразу закройте приложение и заблокируйте телефон — если уведомление пришло, всё работает.</div>`
      : `<div class="row wrap" style="margin-top:12px"><input class="in grow" id="push-url" type="url" placeholder="https://winter-arc-push.ваше-имя.workers.dev" style="min-width:240px"><button class="btn p" data-a="push-on">${ic('bell')} Подключить</button></div>`}`);

  // Состояние push подгружается с сервера после показа раздела.
  if (pc && ps === 'ok') setTimeout(async () => { const el = $('#push-st'); if (!el) return; try { el.textContent = explainStatus(await pushStatus()); } catch (e) { el.textContent = 'Не удалось получить состояние с сервера: ' + (e.message || e); el.classList.add('bad'); } }, 0);

  // ИИ
  const k0 = aiKey.get();
  const rem = aiKey.remembered();
  h += card('Анализ с помощью ИИ (необязательно)', `<div class="mu sm">Помогает разобрать сложные документы. Используется ваш ключ Claude API. Ключ не попадает в резервные копии, а текст файлов отправляется в Anthropic только когда вы нажимаете «Разобрать с ИИ».</div>
    <div class="row wrap" style="margin-top:10px"><input class="in grow" type="password" id="s-key" autocomplete="off" placeholder="${k0 ? 'Ключ ' + (rem ? 'сохранён' : 'до закрытия вкладки') + ': ' + esc(k0.slice(0, 7)) + '…' + esc(k0.slice(-4)) : 'sk-ant-…'}" style="min-width:220px"><button class="btn" data-a="s-key">Сохранить ключ</button>${k0 ? '<button class="btn ghost" data-a="s-key-del">Удалить ключ</button>' : ''}</div>
    <label class="row sm" style="margin-top:10px"><input type="checkbox" id="s-key-rem" ${rem ? 'checked' : ''} style="width:18px;height:18px"> Запомнить ключ на этом устройстве</label>
    <div class="mu xs" style="margin-top:6px">Без галочки ключ хранится только до закрытия вкладки. С галочкой — в памяти браузера открытым текстом: его может прочитать любой скрипт на этой странице, в том числе расширения браузера. Запрос к API идёт прямо из браузера. Используйте отдельный ключ с лимитом расходов и не включайте запоминание на чужих и общих устройствах.</div>`);

  // Конфигурации
  h += card('Конфигурации', `<div class="items">${S.root.list.map(x => `<div class="item"><span class="bd" style="background:${x.id === c.meta.id ? 'var(--accent)' : 'var(--border)'}"></span><div class="grow"><div class="tt">${esc(x.name)}</div><div class="meta"><span>изменена ${esc(new Date(x.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span>${x.id === c.meta.id ? '<span class="tag ok">активна</span>' : ''}</div></div>${x.id === c.meta.id ? '' : `<button class="btn sm" data-a="s-switch" data-v="${esc(x.id)}">Открыть</button>`}<button class="ib" data-a="s-del" data-v="${esc(x.id)}" aria-label="Удалить конфигурацию">${ic('trash')}</button></div>`).join('')}</div>
    <div class="row wrap" style="margin-top:12px"><button class="btn sm" data-a="s-new">${ic('plus')} Новая пустая</button><button class="btn sm" data-a="s-dup">${ic('layers')} Копия текущей</button></div>`, 'Например, отдельные конфигурации для разных людей или разных периодов. Переключение мгновенное, вместе с оформлением.');

  // Резервные копии
  h += card('Резервные копии', `<div class="row wrap"><button class="btn p" data-a="backup-one">${ic('download')} Скачать текущую</button>${S.root.list.length > 1 ? `<button class="btn" data-a="backup-all">${ic('download')} Скачать все (${S.root.list.length})</button>` : ''}<button class="btn" data-a="restore">${ic('upload')} Восстановить из файла</button></div>
    <div class="mu xs" style="margin-top:10px">Файл содержит расписание, цели, привычки, задачи, историю отметок, настройки и оформление. Формат версионный: копия проверяется перед загрузкой. ${c.meta.lastBackup ? 'Последняя копия: ' + esc(fmt(new Date(c.meta.lastBackup), { day: 'numeric', month: 'long' })) + '.' : 'Копий ещё не было.'}</div>`);

  h += card('Данные', `<div class="row wrap">${hasSnapshot() ? `<button class="btn" data-a="p-undo">${ic('undo')} Отменить последнюю персонализацию</button>` : ''}<button class="btn d" data-a="s-reset">${ic('trash')} Очистить текущую конфигурацию</button></div>`);
  return h;
}

/* ---------- восстановление из копии ---------- */
export function restoreDialog(res) {
  const one = res.list.length === 1, x = res.list[0], clash = restoreClashes(res);
  UI.modal = { restore: res };
  openModal(`<div class="card-h"><h2>Восстановление</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">${one ? `Конфигурация «${esc(x.meta.name)}»: занятий ${x.schedule.length}, разовых ${x.events.length}, целей ${x.goals.length}, привычек ${x.habits.length}, задач ${x.tasks.length}, дней с отметками ${Object.keys(x.log).length}. Оформление: ${esc((PRESETS[x.theme.preset] || PRESETS.cinematic).name)}.` : `Архив из ${res.list.length} конфигураций: ${res.list.map(c => '«' + esc(c.meta.name) + '»').join(', ')}.`}</div>
    <div class="acts">${one ? `<button class="btn p" data-a="rs-replace">Заменить текущую</button>` : ''}<button class="btn ${one ? '' : 'p'}" data-a="rs-add">${one ? 'Добавить как отдельную' : 'Загрузить все'}</button><button class="btn ghost" data-a="close">Отмена</button></div>
    <div class="mu xs" style="margin-top:10px">${one ? '«Заменить» перезапишет текущую конфигурацию. «Добавить» оставит текущую и создаст ещё одну.' : 'Все конфигурации из архива добавятся к существующим.'} ${clash ? `Уже есть на устройстве: ${clash} — они не будут перезаписаны, загруженные добавятся копиями с пометкой «(из копии)».` : ''}</div>`);
  UI.modal = { restore: res };
}
on({
  'cal-export': async () => {
    const only = !!($('#cal-only') && $('#cal-only').checked), r = buildICS(S.cfg, { only });
    if (!r.count) { toast(only ? 'Нет дел и задач с напоминаниями. Снимите галочку, чтобы выгрузить всё.' : 'Нечего выгружать: нет будущих дел и задач.', 'bad'); return; }
    await downloadFile('winter-arc-' + key(today()) + '.ics', r.text, 'text/calendar'); toast(`В файле событий: ${r.count}`, 'ok');
  },
  'push-on': async el => {
    const url = $('#push-url') ? $('#push-url').value : ''; el.disabled = true; el.textContent = 'Подключаю…';
    try { const n = await pushConnect(url); toast(`Push подключён. Напоминаний на сервере: ${n}`, 'ok'); }
    catch (e) { toast(e.message || String(e), 'bad'); }
    UI.render();
  },
  'push-test': async () => { try { await pushTest(); toast('Тестовое push придёт примерно через минуту. Закройте приложение и заблокируйте телефон.', 'ok'); } catch (e) { toast(e.message || String(e), 'bad'); } UI.render(); },
  'push-sync': async () => { try { const n = await pushSync(true); toast(`Синхронизировано: ${n}`, 'ok'); } catch (e) { toast(e.message || String(e), 'bad'); } UI.render(); },
  'push-off': async () => { if (!window.confirm('Отключить push-уведомления на этом устройстве?')) return; await pushDisconnect(); toast('Push отключён'); UI.render(); },
  'restore': () => $('#f-backup').click(),
  'rs-replace': () => { if (!window.confirm('Перезаписать текущую конфигурацию данными из файла?')) return; restore(UI.modal.restore, 'replace'); closeModal(); toast('Восстановлено', 'ok'); UI.tab = 'home'; UI.render(); },
  'rs-add': () => { const r = restore(UI.modal.restore, 'add'); closeModal(); toast(`Загружено конфигураций: ${r.n}${r.copies ? `, из них копиями (такие уже были): ${r.copies}` : ''}`, 'ok'); UI.tab = 'home'; UI.render(); },
  'backup-one': async () => { await downloadFile(fileName(), backupOne()); toast('Резервная копия сохранена', 'ok'); UI.render(); },
  'backup-all': async () => { await downloadFile('winter-arc-all-' + key(today()) + '.json', backupAll()); toast('Все конфигурации сохранены', 'ok'); UI.render(); }
});

/* ---------- оформление ---------- */
const setTheme = th => { S.cfg.theme = th; applyTheme(th); save(); };
on({
  's-preset': el => { setTheme({ preset: el.dataset.v, overrides: {}, description: S.cfg.theme.description }); UI.styleFound = ''; UI.render(); },
  's-desc': () => {
    const text = $('#s-desc').value.trim(); if (!text) { toast('Опишите стиль словами.'); return; }
    const r = analyzeStyle(text);
    if (!r.preset && !Object.keys(r.overrides).length) { UI.styleFound = 'Не нашёл понятных признаков стиля. Попробуйте назвать цвет, настроение (тёмный, светлый, неон, роскошь, стекло), шрифт или анимацию.'; S.cfg.theme.description = text; save(); UI.render(); return; }
    setTheme({ preset: r.preset || S.cfg.theme.preset, overrides: r.overrides, description: text });
    UI.styleFound = 'Учтено: ' + [r.preset ? 'основа «' + PRESETS[r.preset].name + '»' : '', ...r.found.filter(f => !/^Основа/.test(f))].filter(Boolean).join(', ') + '.';
    UI.render();
  },
  's-ov-reset': () => { setTheme({ ...S.cfg.theme, overrides: {} }); UI.render(); }
});

/* ---------- категории ---------- */
on({
  's-cat-add': () => { S.cfg.categories.push({ id: uid('k'), name: 'Новая категория', color: '#7C9CF5' }); save(); UI.render(); },
  's-cat-del': el => {
    const id = el.dataset.v, c = S.cfg, n = [...c.schedule, ...c.events, ...c.goals, ...c.habits, ...c.tasks].filter(x => x.cat === id).length;
    if (!window.confirm(n ? `Удалить категорию? ${n} пунктов перейдут в «Другое».` : 'Удалить категорию?')) return;
    [...c.schedule, ...c.events, ...c.goals, ...c.habits, ...c.tasks].forEach(x => { if (x.cat === id) x.cat = 'other'; });
    c.categories = c.categories.filter(k => k.id !== id); save(); UI.render();
  }
});

/* ---------- ИИ ---------- */
on({
  's-key': () => { const v = $('#s-key').value.trim(); if (!/^sk-ant-/.test(v)) { toast('Ключ Claude API начинается с «sk-ant-».', 'bad'); return; } const rem = !!($('#s-key-rem') && $('#s-key-rem').checked); if (!aiKey.set(v, rem)) { toast('Браузер не разрешил сохранить ключ.', 'bad'); return; } toast(rem ? 'Ключ сохранён на этом устройстве' : 'Ключ сохранён до закрытия вкладки', 'ok'); UI.render(); },
  's-key-del': () => { aiKey.set(''); toast('Ключ удалён'); UI.render(); }
});

/* ---------- конфигурации ---------- */
on({
  's-switch': el => { switchTo(el.dataset.v); toast('Открыта «' + S.cfg.meta.name + '»', 'ok'); UI.render(); },
  's-new': () => { const n = window.prompt('Название новой конфигурации', 'Новая конфигурация'); if (n === null) return; createConfig(n.trim().slice(0, 60) || 'Новая конфигурация'); toast('Создана пустая конфигурация', 'ok'); UI.render(); },
  's-dup': () => { createConfig((S.cfg.meta.name + ' (копия)').slice(0, 60), clone(S.cfg)); toast('Создана копия', 'ok'); UI.render(); },
  's-del': el => {
    const x = S.root.list.find(c => c.id === el.dataset.v); if (!x) return;
    if (!window.confirm(`Удалить конфигурацию «${x.name}» с этого устройства? Это нельзя отменить — сначала скачайте резервную копию, если она нужна.`)) return;
    deleteConfig(x.id); toast('Удалено'); UI.render();
  },
  's-reset': () => {
    if (!window.confirm('Очистить текущую конфигурацию: расписание, цели, привычки, задачи, историю? Оформление и настройки останутся. Перед очисткой сохранится точка отката.')) return;
    const c = S.cfg, e = emptyConfig(c.meta.name);
    snapshot();
    Object.assign(c, { schedule: [], events: [], goals: [], habits: [], tasks: [], priorities: [], rules: [], notes: '', log: {}, profile: e.profile });
    save(); toast('Конфигурация очищена. Вернуть можно кнопкой отмены выше.'); UI.render();
  }
});

/* ---------- изменения полей ---------- */
export const SCHANGES = {
  's-alsound': el => setAlarmSound(el.checked),
  's-name': el => { S.cfg.profile.name = el.value.trim().slice(0, 60); save(); },
  's-cfg': el => { S.cfg.meta.name = el.value.trim().slice(0, 60) || 'Конфигурация'; save(); UI.render(); },
  's-ov': el => {
    const f = el.dataset.f, v = ['radius', 'motion'].includes(f) ? +el.value : el.value;
    setTheme({ ...S.cfg.theme, overrides: { ...S.cfg.theme.overrides, [f]: v } }); UI.render();
  },
  's-glow': el => setTheme({ ...S.cfg.theme, overrides: { ...S.cfg.theme.overrides, glow: el.checked ? 1 : 0 } }),
  's-case': el => setTheme({ ...S.cfg.theme, overrides: { ...S.cfg.theme.overrides, headCase: el.checked ? 'uppercase' : 'none' } }),
  's-set': el => {
    const f = el.dataset.f, st = S.cfg.settings;
    if (f === 'dayStart' || f === 'dayEnd') { if (!isTime(el.value)) return; const a = f === 'dayStart' ? el.value : st.dayStart, b = f === 'dayEnd' ? el.value : st.dayEnd; if (a >= b) { toast('Конец дня должен быть позже начала.', 'bad'); el.value = st[f]; return; } st[f] = el.value; }
    else { const v = +el.value; const lim = { maxTaskHours: [0, 16], bufferMin: [0, 120], overloadHours: [1, 24] }[f]; if (!(v >= lim[0] && v <= lim[1])) { toast(`Допустимо от ${lim[0]} до ${lim[1]}.`, 'bad'); el.value = st[f]; return; } st[f] = v; }
    save(); toast('Сохранено', 'ok');
  },
  's-season': el => { const s = S.cfg.settings.season, f = el.dataset.f; if (!isKey(el.value)) return; const n = { ...s, [f]: el.value }; if (n.end < n.start) { toast('Конец сезона раньше начала.', 'bad'); el.value = s[f]; return; } S.cfg.settings.season = n; save(); toast('Сохранено', 'ok'); },
  's-cat': el => { const k = S.cfg.categories.find(x => x.id === el.dataset.v); if (!k) return; if (el.dataset.f === 'name') k.name = el.value.trim().slice(0, 40) || k.name; else k.color = el.value; save(); }
};
