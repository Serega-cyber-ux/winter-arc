// Точка входа: загрузка данных, тема, навигация, маршрутизация разделов и делегирование событий.
import { $, esc, toast, readFileText } from './util.js';
import { initBadge } from './badge.js';
import { S, boot, save, onChange, readBackup, legacyData } from './store.js';
import { applyTheme } from './themes.js';
import { UI, ACTIONS, on, openModal, closeModal, dismissModal, scroller } from './ui.js';
import { ic } from './icons.js';
import { viewHome, viewSchedule, viewCalendar, viewGoals, viewHabits, viewTasks, viewStats, afterSchedule, schedN, isLow } from './views.js';
import { CHANGES } from './forms.js';
import { PCHANGES, addPersonFiles, legacyToDraft } from './personalize.js';
import { SCHANGES, restoreDialog } from './settings.js';
import { viewNotify, viewLook, viewData, viewSettings } from './sections.js';
import { initAlarms } from './alarm.js';
import { initPush } from './push.js';
import { initAutoAlarms } from './notifysettings.js';
import { canQuick } from './planning.js';
import { nowNextInner } from './daycheck.js';
import './search.js';
import { initUpdate, updateBar } from './update.js';
import { initFriends, FCHANGES } from './friends.js';
import { viewJournal, viewTrackers, viewSeason, initFocus, renderFocusBar } from './progressui.js';
import { tabOn, isOn } from './features.js';
import { freezePast, trackMoves, keepRun } from './schedule.js';
import { keepBadges } from './progress.js';
import { initSync } from './syncapp.js';
import { withParty } from './party.js';
import { viewDirs } from './dirs.js';
import { auditLink, AUCHANGES } from './audit.js';
import { allBtn, noteUse } from './discover.js';
import { viewYear } from './year.js';
import { leftToday } from './streakui.js';
import { askBar, introInstall } from './asks.js';
import { autoFinale } from './finale.js';
import './share.js';
import { animate, noteMark } from './motion.js';

// Разделы по группам: «Планирование» — ежедневное, «Прогресс» — статистика, дневник, трекеры, сезон,
// «Приложение» — уведомления, внешний вид, данные, настройки.
const TABS = [
  ['home', 'Главная', 'home', viewHome, 'plan'], ['schedule', 'Расписание', 'week', viewSchedule, 'plan'], ['tasks', 'Задачи', 'task', viewTasks, 'plan'],
  ['habits', 'Привычки', 'habit', viewHabits, 'plan'], ['goals', 'Цели', 'goal', viewGoals, 'plan'], ['dirs', 'Направления', 'flag', () => viewDirs() + auditLink(), 'plan'], ['calendar', 'Календарь', 'cal', viewCalendar, 'plan'],
  ['stats', 'Статистика', 'stats', viewStats, 'progress'], ['year', 'Мой год', 'layers', viewYear, 'progress'], ['journal', 'Дневник', 'book', viewJournal, 'progress'],
  ['trackers', 'Трекеры', 'chart', viewTrackers, 'progress'], ['season', 'Сезон', 'trophy', viewSeason, 'progress'],
  ['notify', 'Уведомления', 'bell', viewNotify, 'app'], ['look', 'Персонализация', 'palette', viewLook, 'app'],
  ['data', 'Данные', 'db', viewData, 'app'], ['settings', 'Настройки', 'gear', viewSettings, 'app']
];
const GROUPS = [['plan', 'Планирование'], ['progress', 'Прогресс'], ['app', 'Приложение']];
// Убранные функции не показываются в меню. «Главная», «Данные», «Настройки» есть всегда.
const tabs = () => TABS.filter(t => tabOn(t[0]));
// Короткие подписи для узкого меню (телефон горизонтально).
const SHORT = { notify: 'Уведомл.', look: 'Вид', dirs: 'Напр.' };
const findBtn = `<button class="nav-btn" data-a="search" title="Поиск" aria-label="Поиск">${ic('search')}<span data-s="Поиск">Поиск</span></button>`;
const navBtn = ([id, n, i]) => `<button class="nav-btn ${UI.tab === id ? 'on' : ''}" data-a="go" data-v="${id}" title="${n}" aria-label="${n}">${ic(i)}<span data-s="${SHORT[id] || n}">${n}</span></button>`;
const grouped = list => GROUPS.map(([g, name]) => { const L = list.filter(t => t[4] === g); return L.length ? `<div class="nav-grp">${name}</div>${L.map(navBtn).join('')}` : ''; }).join('');
// Нижняя панель телефона: «Главная» и два первых включённых раздела планирования, посередине — большой плюс, остальное — в «Ещё».
// Без быстрого ввода плюса нет, и разделов снова три.
const MOBILE_ORDER = ['home', 'schedule', 'tasks', 'habits', 'goals', 'calendar', 'stats'];
const mobile = () => MOBILE_ORDER.filter(tabOn).slice(0, canQuick() ? 3 : 4);
const ALL_CHANGES = { ...CHANGES, ...PCHANGES, ...SCHANGES, ...FCHANGES, ...AUCHANGES };

function nav() {
  $('#side').innerHTML = `<div class="brand">WINTER ARC</div><div class="brand-sub">система дисциплины и прогресса</div>
    ${findBtn}${allBtn()}${grouped(tabs())}
    <div class="grow"></div><div class="cfg-pill" data-a="go" data-v="data" data-s="cfgs" title="Профили">Профиль<b>${esc(S.cfg.meta.name)}</b></div>`;
  const M = mobile(), more = !M.includes(UI.tab);
  const B = tabs().filter(t => M.includes(t[0])).map(([id, n, i]) => `<button class="${UI.tab === id ? 'on' : ''}" data-a="go" data-v="${id}">${ic(i)}<span>${n}</span></button>`);
  if (canQuick()) B.splice(2, 0, `<button class="plus" data-a="q-sheet" aria-label="Добавить дело или задачу">${ic('plus')}</button>`);
  $('#tabbar').innerHTML = B.join('') + `<button class="${more ? 'on' : ''}" data-a="more">${ic('more')}<span>Ещё</span></button>`;
}

function render() {
  if (!tabOn(UI.tab)) UI.tab = 'home';
  const t = TABS.find(x => x[0] === UI.tab) || TABS[0];
  nav();
  const m = $('#main'), sc = scroller(), y = sc.scrollTop, same = m.dataset.tab === t[0];
  try { m.innerHTML = `<div class="view ${same ? 'still' : ''}">${updateBar()}${askBar()}${t[3]()}</div>`; }
  catch (e) { console.error(e); m.innerHTML = `<div class="card"><div class="banner bad">Не удалось показать раздел: ${esc(e.message)}</div></div>`; }
  sc.scrollTop = same ? y : 0;
  // Переход сразу к нужной карточке раздела (например, плашка «Конфигурация» → «Данные → Конфигурации»).
  if (UI.scrollTo) { const el = document.getElementById(UI.scrollTo); UI.scrollTo = ''; if (el) el.scrollIntoView({ block: 'start' }); }
  m.dataset.tab = t[0];
  animate(m, t[0]);
  if (t[0] === 'schedule') afterSchedule(same);
  renderFocusBar();
  document.title = t[1] + ' · WINTER ARC';
}
UI.render = render;
UI.introInstall = introInstall;

on({
  'go': el => { UI.tab = el.dataset.v; UI.scrollTo = el.dataset.s || ''; closeModal(); render(); },
  'more': () => openModal(`<div class="card-h"><h2>Разделы</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div>${allBtn()}${findBtn}${grouped(tabs().filter(t => !mobile().includes(t[0])))}</div>`),
  'legacy-import': () => { try { legacyToDraft(legacyData()); } catch (e) { toast('Не удалось прочитать старые данные: ' + e.message, 'bad'); } },
  'legacy-hide': () => { UI.legacyHidden = true; try { sessionStorage.setItem('wa3:legacy-hidden', '1'); } catch (e) {} render(); }
});

/* ---------- делегирование событий ---------- */
// Перед любым действием прошедшие дни фиксируются: правка привычки или расписания сразу после полуночи
// не должна задеть вчерашний день.
// Заодно запоминаются даты дел до действия — чтобы перенос учёлся в итоге дня (schedule.js trackMoves).
const keepHistory = (first = false) => { try { const r = keepRun(), f = freezePast(), b = (f || first === true) && keepBadges(); if (r || f || b) save(); trackMoves(); } catch (e) { console.error(e); } };
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const fn = ACTIONS[el.dataset.a]; if (!fn) return;
  keepHistory(); noteMark(el); noteUse(el.dataset.a);
  if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
  try { const r = withParty(el.dataset.a, () => fn(el, e)); if (r && r.catch) r.catch(err => toast(err.message || String(err), 'bad')); }
  catch (err) { console.error(err); toast(err.message || String(err), 'bad'); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-c]'); if (!el) return;
  const fn = ALL_CHANGES[el.dataset.c]; if (!fn) return;
  keepHistory();
  try { fn(el, e); } catch (err) { console.error(err); toast(err.message || String(err), 'bad'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').innerHTML) dismissModal(); });

/* ---------- поворот экрана ---------- */
// При повороте страница не перерисовывается: открытое окно и введённый текст остаются как есть.
// Сохраняем место прокрутки: запоминаем карточку у верха экрана (и в окне — поле или верхний элемент)
// и после смены раскладки возвращаем её на то же место.
const ANCH = '.card, .item, .stat, .habit, .banner, .top, .prev-sec, .fl, .in, .md, .wh';
const pick = (root, top) => { const r = root ? root.getBoundingClientRect() : { left: 0, width: innerWidth }; for (let y = top + 4; y < top + 160; y += 12) { const e = document.elementFromPoint(r.left + Math.min(r.width / 2, 120), y); const a = e && e.closest(ANCH); if (a && (!root || root.contains(a))) return { el: a, y: a.getBoundingClientRect().top - top }; } return null; };
let anch = { w: innerWidth, page: null, modal: null };
const remember = () => {
  if (innerWidth !== anch.w) return; // раскладка уже меняется — не перезаписываем
  const mm = $('#modal .modal');
  anch = { w: innerWidth, page: $('#modal').innerHTML ? anch.page : pick(null, 0), modal: mm ? pick(mm, mm.getBoundingClientRect().top) : null };
};
let rq = 0; const later = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; remember(); }); };
window.addEventListener('scroll', later, { passive: true });
document.addEventListener('scroll', e => { if (e.target && (e.target.id === 'main' || (e.target.classList && e.target.classList.contains('modal')))) later(); }, { capture: true, passive: true });
let lastN = 0;
const relayout = () => {
  if (innerWidth === anch.w) return;
  const a = anch; anch = { ...a, w: innerWidth };
  // Расписание: на узком экране по умолчанию 3 дня, на широком — неделя.
  const nk = schedN() + (isLow() ? 'l' : '');
  if (UI.tab === 'schedule' && nk !== lastN) render();
  lastN = nk;
  requestAnimationFrame(() => {
    if (a.page && a.page.el.isConnected) scroller().scrollTop += a.page.el.getBoundingClientRect().top - a.page.y;
    const mm = $('#modal .modal'), f = document.activeElement;
    if (mm && f && mm.contains(f) && /INPUT|TEXTAREA|SELECT/.test(f.tagName)) f.scrollIntoView({ block: 'center' });
    else if (mm && a.modal && a.modal.el.isConnected) mm.scrollTop += a.modal.el.getBoundingClientRect().top - mm.getBoundingClientRect().top - a.modal.y;
    remember();
  });
};
window.addEventListener('resize', relayout);
window.addEventListener('orientationchange', () => setTimeout(relayout, 120));

/* ---------- файлы: резервные копии и импорт ---------- */
$('#f-backup').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const res = readBackup(await readFileText(f));
    if (!res) {
      if (!isOn('import')) { toast('Это не резервная копия WINTER ARC.', 'bad'); return; }
      toast('Это не резервная копия WINTER ARC. Такие файлы загружаются через «Данные → Загрузить свои файлы».', 'bad'); addPersonFiles([f]); UI.tab = 'data'; render(); return;
    }
    restoreDialog(res);
  } catch (err) { toast(err.message, 'bad'); }
});
$('#f-person').addEventListener('change', e => { const L = [...e.target.files]; e.target.value = ''; if (L.length) addPersonFiles(L); });
// Перетаскивание файлов: на зону загрузки или в любое место окна (откроется «Данные → Импорт из файлов»).
let dragN = 0;
window.addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragN++; const d = $('#p-drop'); if (d) d.classList.add('on'); } });
window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; const d = $('#p-drop'); if (d) d.classList.remove('on'); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault(); dragN = 0;
  const L = e.dataTransfer && [...e.dataTransfer.files]; if (!L || !L.length) return;
  if (!isOn('import')) { toast('Загрузка своих файлов убрана. Вернуть: «Настройки» → «Функции приложения».'); return; }
  UI.tab = 'data'; addPersonFiles(L);
});

/* ---------- запуск ---------- */
onChange(kind => { if (kind === 'switch') { UI.startActive = false; UI.startStep = 0; applyTheme(S.cfg.theme); UI.draft = null; keepHistory(true); } });
(async () => {
  const { restored } = await boot();
  keepHistory(true);
  try { UI.legacyHidden = !!sessionStorage.getItem('wa3:legacy-hidden'); } catch (e) {}
  applyTheme(S.cfg.theme);
  render(); lastN = schedN() + (isLow() ? 'l' : ''); remember();
  if (restored) toast('Данные восстановлены из резервного хранилища браузера.', 'ok');
  initAlarms();
  initAutoAlarms(); // будильники iPhone сразу при сохранении — если включено в «Уведомлениях»
  initPush();
  initBadge(); // число на иконке
  initSync(); // выключена по умолчанию: без кода ни одного запроса
  initFocus();
  initFriends(); // без группы — ни одного запроса
  autoFinale();
  // Перерисовка при смене дня, если вкладка открыта долго.
  let day = new Date().toDateString();
  setInterval(() => { const d = new Date().toDateString(); if (d !== day) { day = d; keepHistory(); if (!$('#modal').innerHTML) { render(); autoFinale(); } return; } const n = $('#nownext'); if (n) n.innerHTML = nowNextInner(); const t = $('[data-left]'); if (t) t.textContent = leftToday(); }, 60000);
  // localhost — тоже защищённый адрес: так офлайн-режим проверяется тестом (npm run e2e:offline).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  initUpdate();
})();
