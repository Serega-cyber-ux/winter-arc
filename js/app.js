// Точка входа: загрузка данных, тема, навигация, маршрутизация разделов и делегирование событий.
import { $, esc, toast, readFileText } from './util.js';
import { S, boot, onChange, readBackup, legacyData } from './store.js';
import { applyTheme } from './themes.js';
import { UI, ACTIONS, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';
import { viewHome, viewSchedule, viewCalendar, viewGoals, viewHabits, viewTasks, viewStats } from './views.js';
import { CHANGES } from './forms.js';
import { PCHANGES, addPersonFiles, legacyToDraft } from './personalize.js';
import { SCHANGES, restoreDialog } from './settings.js';
import { viewNotify, viewLook, viewData, viewSettings } from './sections.js';
import { initAlarms } from './alarm.js';
import { initPush } from './push.js';

// Разделы по группам: «Планирование» — ежедневное, «Приложение» — уведомления, внешний вид, данные, настройки.
const TABS = [
  ['home', 'Главная', 'home', viewHome, 'plan'], ['schedule', 'Расписание', 'week', viewSchedule, 'plan'], ['tasks', 'Задачи', 'task', viewTasks, 'plan'],
  ['habits', 'Привычки', 'habit', viewHabits, 'plan'], ['goals', 'Цели', 'goal', viewGoals, 'plan'], ['calendar', 'Календарь', 'cal', viewCalendar, 'plan'],
  ['stats', 'Статистика', 'stats', viewStats, 'plan'],
  ['notify', 'Уведомления', 'bell', viewNotify, 'app'], ['look', 'Персонализация', 'palette', viewLook, 'app'],
  ['data', 'Данные', 'db', viewData, 'app'], ['settings', 'Настройки', 'gear', viewSettings, 'app']
];
const GROUPS = [['plan', 'Планирование'], ['app', 'Приложение']];
const navBtn = ([id, n, i]) => `<button class="nav-btn ${UI.tab === id ? 'on' : ''}" data-a="go" data-v="${id}">${ic(i)}<span>${n}</span></button>`;
const grouped = list => GROUPS.map(([g, name]) => { const L = list.filter(t => t[4] === g); return L.length ? `<div class="nav-grp">${name}</div>${L.map(navBtn).join('')}` : ''; }).join('');
const MOBILE = ['home', 'schedule', 'tasks', 'habits'];
const ALL_CHANGES = { ...CHANGES, ...PCHANGES, ...SCHANGES };

function nav() {
  $('#side').innerHTML = `<div class="brand">WINTER ARC</div><div class="brand-sub">система дисциплины и прогресса</div>
    ${grouped(TABS)}
    <div class="grow"></div><div class="cfg-pill" data-a="go" data-v="data" data-s="cfgs" title="Конфигурации">Конфигурация<b>${esc(S.cfg.meta.name)}</b></div>`;
  const more = !MOBILE.includes(UI.tab);
  $('#tabbar').innerHTML = TABS.filter(t => MOBILE.includes(t[0])).map(([id, n, i]) => `<button class="${UI.tab === id ? 'on' : ''}" data-a="go" data-v="${id}">${ic(i)}<span>${n}</span></button>`).join('') + `<button class="${more ? 'on' : ''}" data-a="more">${ic('more')}<span>Ещё</span></button>`;
}

function render() {
  const t = TABS.find(x => x[0] === UI.tab) || TABS[0];
  nav();
  const m = $('#main'), y = window.scrollY, same = m.dataset.tab === t[0];
  try { m.innerHTML = `<div class="view ${same ? 'still' : ''}">${t[3]()}</div>`; }
  catch (e) { console.error(e); m.innerHTML = `<div class="card"><div class="banner bad">Не удалось показать раздел: ${esc(e.message)}</div></div>`; }
  if (same) window.scrollTo(0, y); else window.scrollTo(0, 0);
  // Переход сразу к нужной карточке раздела (например, плашка «Конфигурация» → «Данные → Конфигурации»).
  if (UI.scrollTo) { const el = document.getElementById(UI.scrollTo); UI.scrollTo = ''; if (el) el.scrollIntoView({ block: 'start' }); }
  m.dataset.tab = t[0];
  document.title = t[1] + ' · WINTER ARC';
}
UI.render = render;

on({
  'go': el => { UI.tab = el.dataset.v; UI.scrollTo = el.dataset.s || ''; closeModal(); render(); },
  'more': () => openModal(`<div class="card-h"><h2>Разделы</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div>${grouped(TABS.filter(t => !MOBILE.includes(t[0])))}</div>`),
  'legacy-import': () => { try { legacyToDraft(legacyData()); } catch (e) { toast('Не удалось прочитать старые данные: ' + e.message, 'bad'); } },
  'legacy-hide': () => { UI.legacyHidden = true; try { sessionStorage.setItem('wa3:legacy-hidden', '1'); } catch (e) {} render(); }
});

/* ---------- делегирование событий ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const fn = ACTIONS[el.dataset.a]; if (!fn) return;
  if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
  try { const r = fn(el, e); if (r && r.catch) r.catch(err => toast(err.message || String(err), 'bad')); }
  catch (err) { console.error(err); toast(err.message || String(err), 'bad'); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-c]'); if (!el) return;
  const fn = ALL_CHANGES[el.dataset.c]; if (!fn) return;
  try { fn(el, e); } catch (err) { console.error(err); toast(err.message || String(err), 'bad'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').innerHTML) closeModal(); });

/* ---------- файлы: резервные копии и импорт ---------- */
$('#f-backup').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const res = readBackup(await readFileText(f));
    if (!res) { toast('Это не резервная копия WINTER ARC. Такие файлы загружаются через «Данные → Импорт из файлов».', 'bad'); addPersonFiles([f]); UI.tab = 'data'; render(); return; }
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
  UI.tab = 'data'; addPersonFiles(L);
});

/* ---------- запуск ---------- */
onChange(kind => { if (kind === 'switch') { applyTheme(S.cfg.theme); UI.draft = null; } });
(async () => {
  const { restored } = await boot();
  try { UI.legacyHidden = !!sessionStorage.getItem('wa3:legacy-hidden'); } catch (e) {}
  applyTheme(S.cfg.theme);
  render();
  if (restored) toast('Данные восстановлены из резервного хранилища браузера.', 'ok');
  initAlarms();
  initPush();
  // Перерисовка при смене дня, если вкладка открыта долго.
  let day = new Date().toDateString();
  setInterval(() => { const d = new Date().toDateString(); if (d !== day) { day = d; if (!$('#modal').innerHTML) render(); } }, 60000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
