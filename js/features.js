// Функции приложения: что можно убрать и вернуть («Настройки → Функции приложения»).
// По умолчанию включено всё. Выбор хранится в конфигурации (cfg.features: { id: false }) и попадает
// в резервную копию. Убранная функция пропадает из меню, главной, форм, статистики и напоминаний,
// но её данные остаются и возвращаются при включении. Удалить данные можно отдельной кнопкой.
// «Главная», «Настройки» и «Данные» остаются всегда.
import { S } from './store.js';
import { forgetPrev } from './totals.js';

export const GROUPS = [
  ['plan', 'Планирование'], ['progress', 'Фокус и прогресс'], ['home', 'Карточки на главной'],
  ['notify', 'Уведомления'], ['comfort', 'Удобство'], ['app', 'Приложение и данные']
];

const logWipe = (c, part) => Object.values(c.log).forEach(d => { if (part === 's') d.s = {}; if (part === 'h') d.h = {}; if (d.f) d.f[part] = []; });

// id, группа, название, описание, зависимости (без них функция не работает), раздел меню,
// data — сколько записей хранится, wipe — удалить эти записи.
export const FEATURES = [
  { id: 'schedule', g: 'plan', name: 'Расписание', tab: 'schedule', desc: 'Регулярные и разовые дела, неделя по часам. Без него в плане дня остаются только задачи.',
    data: c => c.schedule.length + c.events.length, wipe: c => { c.schedule = []; c.events = []; logWipe(c, 's'); }, wipeNote: 'Отметки выполнения дел за прошлые дни тоже удалятся, и проценты прошлых дней пересчитаются.' },
  { id: 'tasks', g: 'plan', name: 'Задачи', tab: 'tasks', desc: 'Задачи со сроками, приоритетами и временем выполнения.',
    data: c => c.tasks.length, wipe: c => { c.tasks = []; c.gone = c.gone.filter(x => !x.day); } },
  { id: 'actprep', g: 'plan', name: 'Действие или подготовка', deps: ['tasks'], desc: 'Отличает дело от видео, книг и планирования, показывает соотношение за неделю. Если подготовки больше — предлагает один первый шаг.',
    data: c => c.tasks.filter(t => t.act).length, wipe: c => { c.tasks.forEach(t => { delete t.act; }); }, wipeNote: 'Задачи останутся, удалятся только ваши поправки «действие» и «подготовка».' },
  { id: 'autoplan', g: 'plan', name: 'Автопланировщик', deps: ['tasks'], desc: 'Кнопка «Распланировать»: раскладывает задачи по свободным окнам.' },
  { id: 'habits', g: 'plan', name: 'Привычки', tab: 'habits', desc: 'Ежедневные отметки, серии и процент выполнения привычек.',
    data: c => c.habits.length, wipe: c => { c.habits = []; logWipe(c, 'h'); }, wipeNote: 'Отметки привычек за прошлые дни тоже удалятся, и проценты прошлых дней пересчитаются.' },
  { id: 'goals', g: 'plan', name: 'Цели', tab: 'goals', desc: 'Цели на неделю, месяц и сезон с шагами и прогрессом.',
    data: c => c.goals.length, wipe: c => { c.goals = []; c.tasks.forEach(t => { t.goalId = ''; }); } },
  { id: 'dirs', g: 'plan', name: 'Направления', tab: 'dirs', desc: 'До трёх главных направлений года: цель, зачем это вам и как понять, что получилось. День засчитывается одним действием по любому из них.',
    data: c => c.dirs.length, wipe: c => { c.dirs = []; ['schedule', 'events', 'goals', 'habits', 'tasks'].forEach(L => c[L].forEach(x => { delete x.dir; })); }, wipeNote: 'Привычки, дела и задачи останутся, но без связи с направлением.' },
  { id: 'minimum', g: 'plan', name: 'Минимум на день', desc: 'Короткая версия привычки или дела для тяжёлого дня и кнопка «Нет настроения». Сделанный минимум засчитывает день.' },
  { id: 'quick', g: 'plan', name: 'Быстрый ввод', desc: 'Строка «завтра 19:00 тренировка, напомни за 10 мин» на главной и в задачах. Работает без интернета.' },
  { id: 'recur', g: 'plan', name: 'Повторяющиеся задачи', deps: ['tasks'], desc: '«Каждый понедельник», «каждые 3 дня», «1-го числа»: после выполнения появляется следующая. Если убрать — правило повтора у задач сохранится, но новые не появятся.' },
  { id: 'subtasks', g: 'plan', name: 'Подзадачи', deps: ['tasks'], desc: 'Чек-лист внутри задачи; прогресс считается по отмеченным пунктам.',
    data: c => c.tasks.reduce((n, t) => n + (t.sub ? t.sub.length : 0), 0), wipe: c => { c.tasks.forEach(t => { t.sub = []; }); } },
  { id: 'carry', g: 'plan', name: 'Перенос невыполненного', desc: 'Вечером — что не сделано сегодня, и задачи из «Пропущенного плана»: одной кнопкой на завтра или в свободные окна.' },
  { id: 'place', g: 'plan', name: 'Куда поставить?', deps: ['schedule'], desc: 'Помощник: находит в расписании место для нового занятия и объясняет, почему там. Понимает просьбу своими словами, работает без интернета.' },
  { id: 'templates', g: 'plan', name: 'Шаблоны дня', deps: ['schedule'], desc: '«Рабочий день», «Выходной», «Отпуск» и свои: набор дел на дату в одно касание, с отменой.',
    data: c => c.templates.length, wipe: c => { c.templates = []; c.tplUndo = null; } },
  { id: 'calendar', g: 'plan', name: 'Календарь', tab: 'calendar', desc: 'Месяц с цветом выполнения по дням и окном дня.' },

  { id: 'stats', g: 'progress', name: 'Статистика', tab: 'stats', desc: 'Выполнение по дням, дням недели, категориям и привычкам.' },
  { id: 'focus', g: 'progress', name: 'Таймер фокуса', deps: ['tasks'], desc: 'Помодоро в задаче: считает реальное время, не сбивается при сворачивании и перезапуске. В статистике — «планировал 30 мин, ушло 50».',
    data: c => Object.values(c.log).filter(d => d.fz).length, wipe: c => { Object.values(c.log).forEach(d => { delete d.fz; }); c.tasks.forEach(t => { t.spent = 0; }); c.focus.run = null; c.focus.brk = null; } },
  { id: 'review', g: 'progress', name: 'Еженедельный обзор', desc: 'Раз в неделю: что сделано, какие привычки проседают, какие цели стоят; сразу набросать план на следующую неделю.' },
  { id: 'month', g: 'progress', name: 'Итог месяца', desc: 'Пять честных вопросов, рядом факты за месяц, в конце — одно изменение на следующий. Ответы видите только вы.',
    data: c => c.months.length, wipe: c => { c.months = []; } },
  { id: 'audit', g: 'progress', name: 'Аудит времени', desc: 'Один обычный день: что было с пользой, что в удовольствие, а что по привычке. Часть привычного времени можно отдать направлению.',
    data: c => c.audits.length, wipe: c => { c.audits = []; } },
  { id: 'year', g: 'progress', name: 'Мой год', tab: 'year', desc: 'Карта года с каждым активным днём и сколько всего сделано по каждому направлению.' },
  { id: 'future', g: 'progress', name: 'Я через год', deps: ['year'], desc: 'Описание себя через 12 месяцев и от одной до трёх привычек из него. Видите только вы.',
    data: c => (c.future && Object.keys(c.future.a).length ? 1 : 0), wipe: c => { c.future = { a: {}, made: '', hab: [] }; }, wipeNote: 'Привычки, созданные из ответов, останутся.' },
  { id: 'letter', g: 'progress', name: 'Письмо себе', deps: ['year'], desc: 'Письмо, которое откроется через год, и сравнение «Год назад / сейчас». Если убрать, письма сохранятся, но об открытии приложение не напомнит.',
    data: c => c.letters.length, wipe: c => { c.letters = []; } },
  { id: 'journal', g: 'progress', name: 'Дневник дня', tab: 'journal', desc: 'Настроение, энергия, качество сна (1–5) и часы сна. Связи с выполнением — когда данных достаточно.',
    data: c => Object.values(c.log).filter(d => d.j).length, wipe: c => { Object.values(c.log).forEach(d => { delete d.j; }); } },
  { id: 'trackers', g: 'progress', name: 'Трекеры чисел', tab: 'trackers', desc: 'Вес, рост, вода, шаги, отжимания и свои: единица, график, необязательная цель. Каждый трекер убирается отдельно.',
    data: c => Object.values(c.log).filter(d => d.t).length, wipe: c => { Object.values(c.log).forEach(d => { delete d.t; }); } },
  { id: 'goalauto', g: 'progress', name: 'Прогресс целей из задач', deps: ['goals', 'tasks'], desc: 'Цель заполняется, когда выполняются привязанные к ней задачи. Шаг и задача с одинаковым названием считаются один раз.' },
  { id: 'challenge', g: 'progress', name: 'Челлендж «Winter Arc»', tab: 'season', desc: 'Сезон из трёх этапов, значки за серии и итоговая страница сезона.' },
  { id: 'friends', g: 'progress', name: 'Челлендж с друзьями', deps: ['challenge'], desc: 'Группы по ссылке в разделе «Сезон», можно быть в нескольких сразу: процент, серия, неделя и сезон друг друга; что показывать, каждый выбирает сам. Пока вы не вошли в группу, ничего не отправляется. Если убрать — цифры перестанут обновляться; чтобы стереть их с сервера, сначала выйдите из группы.' },

  { id: 'h-tiles', g: 'home', name: 'Сводка дня', desc: 'Кольцо под приветствием: процент за сегодня, серия и день сезона. Кольцо открывает статистику, день сезона — «Сезон».' },
  { id: 'h-quick', g: 'home', name: 'Быстрые кнопки', desc: 'До четырёх полезных функций под кольцом дня. Какие именно — выбираете вы в «Ещё → Что умеет приложение».' },
  { id: 'h-praise', g: 'home', name: 'Похвала и достижения', desc: 'Что у вас получилось: серия, идеальные дни, значки. Хороший день — похвала, слабый — тоже, и один совет, как поднажать.' },
  { id: 'h-streak', g: 'home', name: 'Серия под угрозой', desc: 'После пропуска — предупреждение, время до конца дня и кнопка минимального действия. После двух пропусков — срыв и новый старт.' },
  { id: 'h-next', g: 'home', name: 'Сейчас и далее', desc: 'Какое дело идёт сейчас, сколько осталось и что следующее.' },
  { id: 'h-check', g: 'home', name: 'Отметить день', desc: 'Прошедшие дела и привычки без отметки — сделано или нет в одно касание. Утром — и за вчера.' },
  { id: 'h-goals', g: 'home', name: 'Цели на главной', deps: ['goals'], desc: 'Четыре главные незавершённые цели с прогрессом.' },
  { id: 'h-habits', g: 'home', name: 'Привычки на главной', deps: ['habits'], desc: 'Отметка привычек дня прямо на главной.' },
  { id: 'h-week', g: 'home', name: 'Подсказка на неделю', deps: ['habits'], desc: 'С четверга — привычки «N раз в неделю», которые скоро будет некуда отложить.' },
  { id: 'h-prio', g: 'home', name: 'Приоритеты', desc: 'Список ваших приоритетов.',
    data: c => c.priorities.length, wipe: c => { c.priorities = []; } },
  { id: 'h-rules', g: 'home', name: 'Правила дня', desc: 'Список ваших правил на каждый день.',
    data: c => c.rules.length, wipe: c => { c.rules = []; } },
  { id: 'h-free', g: 'home', name: 'Свободное время', desc: 'Свободные окна выбранного дня.' },
  { id: 'h-journal', g: 'home', name: 'Дневник на главной', deps: ['journal'], desc: 'Оценка дня прямо на главной.' },

  { id: 'notify', g: 'notify', name: 'Напоминания', tab: 'notify', desc: 'Сигнал со звуком в открытом приложении, системные уведомления, сводки, тихие часы. Если убрать — ничего не звенит, а напоминания в делах сохраняются.' },
  { id: 'push', g: 'notify', name: 'Push при закрытом приложении', deps: ['notify'], desc: 'Уведомления с вашего сервера, когда приложение закрыто. Если убрать — сервер перестанет присылать напоминания этого устройства.' },
  { id: 'ics', g: 'notify', name: 'Экспорт в календарь телефона', deps: ['notify'], desc: 'Файл .ics с делами и напоминаниями для календаря телефона.' },
  { id: 'iphone', g: 'notify', name: 'Свой звук на iPhone', deps: ['notify'], desc: 'Будильники в «Часах» через «Команды» и подсказки про звук календаря.' },

  { id: 'look', g: 'app', name: 'Персонализация', tab: 'look', desc: 'Раздел оформления: шаблоны, цвета, шрифты, имя. Если убрать — текущее оформление останется.' },
  { id: 'import', g: 'app', name: 'Загрузка своих файлов', desc: 'Загрузка расписания, целей и привычек из файлов в разделе «Данные».' },
  { id: 'ai', g: 'app', name: 'Ключ ИИ', desc: 'Ключ Claude API для разбора сложных файлов. Сам ключ при выключении не удаляется.' }
];
export const FMAP = Object.fromEntries(FEATURES.map(f => [f.id, f]));
// Режимы нового пользователя. «Просто» — основное для ежедневной работы, остальное выключено (видно в «Настройках»).
// «Всё сразу» — всё, кроме «Свободного времени» на главной. Существующим пользователям режим не применяется.
const SIMPLE = ['year', 'future', 'letter', 'month', 'audit', 'actprep', 'dirs', 'minimum', 'h-streak', 'schedule', 'place', 'tasks', 'autoplan', 'habits', 'calendar', 'quick', 'carry', 'stats', 'challenge', 'h-tiles', 'h-quick', 'h-praise', 'h-next', 'h-check', 'h-habits', 'h-week', 'notify', 'push'];
// Выключена режимом «Просто», а не человеком.
export const offByMode = id => S.cfg.profile.mode === 'simple' && !SIMPLE.includes(id);
export function applyMode(mode) {
  const c = S.cfg; c.profile.mode = mode === 'all' ? 'all' : 'simple'; c.features = {};
  // Пришёл по приглашению друга и вошёл в группу ещё во время старта — челлендж с друзьями остаётся включённым.
  let inGroup = false; try { inGroup = !!localStorage.getItem('wa3:friends'); } catch (e) { /* нет хранилища */ }
  FEATURES.forEach(f => { if (mode === 'all' ? f.id === 'h-free' : !SIMPLE.includes(f.id) && !(f.id === 'friends' && inGroup)) c.features[f.id] = false; });
}
// Раздел меню → функция, которая его показывает. «Главная», «Данные», «Настройки» сюда не входят.
export const TAB_FEATURE = Object.fromEntries(FEATURES.filter(f => f.tab).map(f => [f.tab, f.id]));

// Включена ли функция сама по себе (без учёта зависимостей).
export const ownOn = id => !(S.cfg && S.cfg.features && S.cfg.features[id] === false);
// Работает ли функция: включена она и всё, от чего она зависит.
export const isOn = id => on_(id, {});
function on_(id, seen) {
  if (!FMAP[id]) return true;
  if (!ownOn(id) || seen[id]) return false;
  seen[id] = 1;
  return (FMAP[id].deps || []).every(d => on_(d, seen));
}
export const tabOn = tab => !TAB_FEATURE[tab] || isOn(TAB_FEATURE[tab]);
// Какие функции перестанут работать, если убрать id (сама id не входит).
export function dependents(id) {
  const out = [], walk = x => FEATURES.forEach(f => { if ((f.deps || []).includes(x) && !out.includes(f)) { out.push(f); walk(f.id); } });
  walk(id); return out.filter(f => ownOn(f.id));
}
// Чего не хватает для работы функции (включённые сами, но убранные зависимости).
export const missingDeps = id => (FMAP[id] && FMAP[id].deps || []).filter(d => !isOn(d));

export function setFeature(id, on) {
  if (!FMAP[id]) return;
  if (on) delete S.cfg.features[id]; else S.cfg.features[id] = false;
}
export const dataCount = id => (FMAP[id] && FMAP[id].data ? FMAP[id].data(S.cfg) : 0);
export function wipeData(id) { const f = FMAP[id]; if (f && f.wipe) { f.wipe(S.cfg); forgetPrev(); } }
