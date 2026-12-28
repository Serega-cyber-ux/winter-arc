// Поиск по задачам, делам, привычкам, целям, дневнику, а ещё по разделам и настройкам. Целиком на устройстве: работает без интернета.
// Выключенные функции в поиск не попадают.
import { $, esc, key, parseKey, today, fmt } from './util.js';
import { S } from './store.js';
import { isOn } from './features.js';
import { repeatText } from './recur.js';
import { taskForm } from './forms.js';
import { UI, on, ACTIONS, openModal, closeModal, catDot } from './ui.js';
import { ic } from './icons.js';

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
const day = k => { const d = parseKey(k); return fmt(d, { day: 'numeric', month: 'long', ...(d.getFullYear() === today().getFullYear() ? {} : { year: 'numeric' }) }); };
// Разделы и настройки: [название, раздел, что найти на странице (id или заголовок), слова, функция]. «+» перед разделом — под «Для опытных».
const APP = [
  ['Направления года', 'dirs', '', 'цель тело деньги навык почему важно архив', 'dirs'],
  ['Итог месяца', 'stats', 'month-card', 'пять вопросов изменение подвести месяц', 'month'],
  ['Аудит времени', 'stats', 'audit-card', 'польза удовольствие по привычке куда уходит время', 'audit'],
  ['Мой год', 'year', '', 'карта года активные дни сколько сделано по направлениям', 'year'],
  ['Я через год', 'year', 'future-card', 'будущее внешность знания финансы проекты привычки', 'future'],
  ['Письмо себе', 'year', 'letter-card', 'год назад сейчас обещания запечатать', 'letter'],
  ['Оформление', 'look', 'Оформление', 'тема темная светлая цвет фон шрифт размер текста плотность внешний вид персонализация', 'look'],
  ['Как к вам обращаться', 'look', 'Как к вам обращаться', 'имя приветствие', 'look'],
  ['Напоминания', 'notify', '', 'уведомления включить push пуш разрешить', 'notify'],
  ['Каждый день: утренний план и вечерний итог', 'notify', 'Каждый день', 'сводка утро вечер одна отметка', 'notify'],
  ['Тихие часы', '+notify', 'Тихие часы', 'не беспокоить ночь', 'notify'],
  ['Звук и громкость', '+notify', 'Звук в открытом приложении', 'мелодия сигнал', 'notify'],
  ['Сроки задач', '+notify', 'Сроки задач', 'напоминать о сроке дедлайн', 'notify'],
  ['Напоминания при закрытом приложении', '+notify', 'Push-уведомления при закрытом приложении', 'push пуш сервер', 'push'],
  ['Свой звук на iPhone', '+notify', 'Свой звук на iPhone', 'будильник команды shortcuts', 'iphone'],
  ['Экспорт в календарь', '+notify', 'Экспорт в календарь телефона', 'ics google', 'ics'],
  ['Резервные копии', 'data', 'Резервные копии', 'резервная копия скачать восстановить бэкап сохранить', ''],
  ['Профили', 'data', 'Профили', 'конфигурации переключить', ''],
  ['Загрузить свои файлы', 'data', 'Загрузить свои файлы', 'импорт расписание pdf', 'import'],
  ['Синхронизация', 'data', 'Синхронизация', 'телефон компьютер код', 'sync'],
  ['Очистка', 'data', 'Очистка', 'удалить все данные сбросить', ''],
  ['Категории', 'settings', 'Категории', 'цвета дел', ''],
  ['День и планировщик', 'settings', 'День и планировщик', 'начало конец дня запас часов', ''],
  ['Сезон: даты', 'settings', 'День и планировщик', 'начало конец сезона челлендж', 'challenge'],
  ['Функции приложения', 'settings', 'Функции приложения', 'убрать вернуть карточки простой режим', ''],
  ['Расписание', 'schedule', '', 'неделя', 'schedule'], ['Задачи', 'tasks', '', '', 'tasks'], ['Привычки', 'habits', '', '', 'habits'], ['Цели', 'goals', '', '', 'goals'],
  ['Календарь', 'calendar', '', 'месяц', 'calendar'], ['Статистика', 'stats', '', 'проценты графики', 'stats'], ['Дневник', 'journal', '', 'настроение сон', 'journal'],
  ['Трекеры', 'trackers', '', 'вес вода шаги', 'trackers'], ['Сезон', 'season', '', 'значки достижения друзья', 'challenge']
];
const MOOD = { mood: 'настроение', energy: 'энергия', sleep: 'сон', sleepH: 'часы сна' };

export function search(text) {
  const W = norm(text).split(/\s+/).filter(Boolean), c = S.cfg, T = key(today()); if (!W.length) return [];
  const hit = (...f) => { const s = norm(f.flat().join(' ')); return W.every(w => s.includes(w)); }, G = [];
  const add = (id, name, items) => { if (items.length) G.push({ id, name, items }); };
  if (isOn('tasks')) add('tasks', 'Задачи', c.tasks.filter(t => hit(t.title, (t.sub || []).map(x => x.t))).sort((a, b) => a.done - b.done || (b.doneAt || 0) - (a.doneAt || 0))
    .map(t => ({ v: t.id, title: t.title, cat: t.cat, sub: t.done ? 'выполнена' : t.plan ? day(t.plan.date) + (t.plan.start ? ', ' + t.plan.start : '') : t.due ? 'срок ' + day(t.due) : 'без плана' })));
  // Ближайшие дела — первыми, затем прошедшие от новых к старым.
  if (isOn('schedule')) add('schedule', 'Дела', [...c.events.filter(e => e.date >= T).sort((a, b) => a.date.localeCompare(b.date)).map(e => ['event', e]), ...c.schedule.map(e => ['sched', e]), ...c.events.filter(e => e.date < T).sort((a, b) => b.date.localeCompare(a.date)).map(e => ['event', e])].filter(([, e]) => hit(e.title, e.note))
    .map(([k, e]) => ({ v: e.id, k, title: e.title, cat: e.cat, sub: (k === 'event' ? day(e.date) : repeatText({ k: 'week', days: e.days })) + (e.start ? ', ' + e.start : '') })));
  if (isOn('habits')) add('habits', 'Привычки', c.habits.filter(h => hit(h.title)).map(h => ({ v: h.id, title: h.title, cat: h.cat, sub: '' })));
  if (isOn('goals')) add('goals', 'Цели', c.goals.filter(g => hit(g.title, g.note, (g.steps || []).map(s => s.t))).map(g => ({ v: g.id, title: g.title, cat: g.cat, sub: '' })));
  if (isOn('journal')) add('journal', 'Дневник', Object.keys(c.log).filter(k => (c.log[k].note || c.log[k].j) && hit(c.log[k].note, day(k), Object.keys(c.log[k].j || {}).map(f => MOOD[f]))).sort().reverse()
    .map(k => ({ v: k, title: c.log[k].note ? c.log[k].note.replace(/\s+/g, ' ').slice(0, 90) : 'Отметки самочувствия', cat: '', sub: day(k) })));
  add('app', 'Разделы и настройки', APP.map((x, i) => ({ x, i })).filter(({ x }) => (!x[4] || isOn(x[4])) && hit(x[0], x[3])).map(({ x, i }) => ({ v: String(i), title: x[0], cat: '', sub: x[2] ? TAB[x[1].replace('+', '')] || '' : 'раздел' })));
  return G;
}
const TAB = { look: 'Персонализация', notify: 'Уведомления', data: 'Данные', settings: 'Настройки' };
const N = 6;
export function searchHtml(text) {
  if (!norm(text).trim()) return '<div class="mu sm" style="padding:10px 2px">Введите слово или его часть. Поиск работает без интернета.</div>';
  const G = search(text); if (!G.length) return `<div class="mu sm" style="padding:10px 2px">Ничего не нашлось.</div>${isOn('tasks') ? `<button type="button" class="btn" data-a="s-new-task" data-v="${esc(String(text).trim().slice(0, 160))}">${ic('plus')} Создать задачу «${esc(String(text).trim().slice(0, 40))}»</button>` : ''}`;
  return G.map(g => { const all = (UI.sAll || []).includes(g.id), L = all ? g.items : g.items.slice(0, N);
    return `<div class="prev-sec"><b>${g.name}</b> <span class="mu sm">${g.items.length}</span>${L.map(x => `<button type="button" class="sres" data-a="s-open" data-g="${g.id}"${x.k ? ` data-k="${x.k}"` : ''} data-v="${esc(x.v)}">${x.cat ? catDot(x.cat) : ''}<span class="grow">${esc(x.title)}</span><span class="mu xs">${esc(x.sub)}</span></button>`).join('')}${g.items.length > L.length ? `<button type="button" class="btn sm ghost" style="margin-top:6px" data-a="s-all" data-g="${g.id}">Ещё ${g.items.length - L.length}</button>` : ''}</div>`; }).join('');
}
const show = () => { const o = $('#s-out'), i = $('#s-in'); if (o && i) o.innerHTML = searchHtml(i.value); };
on({
  'search': () => {
    UI.sAll = [];
    openModal(`<div class="card-h"><h2>Поиск</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <input class="in" id="s-in" type="search" maxlength="80" autocomplete="off" enterkeyhint="search" placeholder="Дело, заметка или настройка" aria-label="Поиск" autofocus><div id="s-out" aria-live="polite">${searchHtml('')}</div>`);
    const i = $('#s-in'); if (i && i.focus) i.focus();
  },
  's-all': el => { UI.sAll = [...(UI.sAll || []), el.dataset.g]; show(); },
  's-new-task': el => { const t = el.dataset.v; taskForm({ title: t[0].toUpperCase() + t.slice(1) }); UI.formDirty = true; },
  's-open': el => {
    const { g, k, v } = el.dataset; closeModal();
    if (g === 'app') {
      const [, tab, h] = APP[+v]; if (tab[0] === '+') UI.nMore = true;
      UI.tab = tab.replace('+', ''); UI.render();
      const e = h && [...document.querySelectorAll('#main h2, #main .prev-sec > b')].find(x => x.textContent.includes(h)), c = e && (e.closest('.prev-sec') || e.closest('.card'));
      if (c) c.scrollIntoView({ block: 'start' });
      return;
    }
    if (g === 'schedule') ACTIONS['edit-item']({ dataset: { k, v } });
    else if (g === 'journal') ACTIONS['open-day']({ dataset: { d: v } });
    else ACTIONS[{ tasks: 'edit-task', habits: 'edit-habit', goals: 'edit-goal' }[g]]({ dataset: { v } });
  }
});
document.addEventListener('input', e => { if (e.target && e.target.id === 's-in') { UI.sAll = []; show(); } });
