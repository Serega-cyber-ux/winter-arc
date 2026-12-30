// Модель синхронизации: конфигурации раскладываются на отдельные записи и собираются обратно.
// Сравнивается каждая запись отдельно: дело, задача, привычка, цель, отметка за день, запись дневника…
// Своё на каждом устройстве (на сервер не уходит): оформление, звук и громкость, включены ли напоминания
// и push на этом устройстве, идущий таймер фокуса, отмена шаблона. Ключ ИИ и так хранится отдельно от данных.
//
// Ключ записи — путь: c/<конфигурация> (сама конфигурация: название), c/<id>/k/<поле>, c/<id>/i/<список>/<id>,
// c/<id>/l/<день>/<поле>[/<id>]. Плюс f/<группа> (участие в группе друзей), d/<устройство> (название устройства и его push) и x/join (подключение).
export const LOCAL_FEATURES = ['notify', 'push', 'iphone'];
export const COLLS = ['schedule', 'events', 'goals', 'habits', 'tasks', 'dirs', 'months', 'audits', 'letters', 'gone', 'trips'];
const SINGLE = ['profile', 'categories', 'priorities', 'rules', 'notes', 'templates', 'trackers', 'review', 'hist', 'run', 'future', 'srv'];
const LOG_MAP = ['s', 'h', 't', 'fz', 'mv', 'bg', 'm']; // поля дня с отдельной записью на каждый пункт
const LOG_ONE = ['note', 'j', 'f', 'off', 'ok', 'low', 'tr'];
const E = encodeURIComponent, D = decodeURIComponent;

// Синхронизируемые настройки: всё, кроме звука и громкости.
function sharedSettings(s) {
  const o = JSON.parse(JSON.stringify(s)); delete o.alarmSound;
  if (o.notify) { delete o.notify.tone; delete o.notify.volume; }
  return o;
}
export function flatten(c, out = new Map()) {
  const P = 'c/' + E(c.meta.id);
  out.set(P, { name: c.meta.name, created: c.meta.created });
  SINGLE.forEach(f => { if (c[f] !== undefined && c[f] !== null) out.set(`${P}/k/${f}`, c[f]); });
  out.set(`${P}/k/settings`, sharedSettings(c.settings));
  out.set(`${P}/k/focus`, { work: c.focus.work, rest: c.focus.rest });
  const fe = {}; Object.keys(c.features || {}).forEach(k => { if (!LOCAL_FEATURES.includes(k)) fe[k] = c.features[k]; });
  out.set(`${P}/k/features`, fe);
  COLLS.forEach(L => (c[L] || []).forEach(x => out.set(`${P}/i/${L}/${E(x.id)}`, x)));
  Object.keys(c.log || {}).forEach(k => {
    const d = c.log[k];
    LOG_MAP.forEach(f => Object.keys(d[f] || {}).forEach(id => out.set(`${P}/l/${k}/${f}/${E(id)}`, d[f][id])));
    LOG_ONE.forEach(f => { if (d[f] !== undefined && d[f] !== null && d[f] !== '') out.set(`${P}/l/${k}/${f}`, d[f]); });
  });
  return out;
}
// Конфигурация из записей. local — её версия на этом устройстве (или null): оттуда берутся своё для устройства
// и порядок списков; новые пункты добавляются в конец.
export function unflatten(cid, map, local, base) {
  const P = 'c/' + E(cid), meta = map.get(P);
  const c = local ? JSON.parse(JSON.stringify(local)) : base();
  c.meta = { ...c.meta, id: cid, name: meta.name, created: meta.created || c.meta.created };
  const lsettings = c.settings, lfeat = c.features || {};
  const items = {}; COLLS.forEach(L => { items[L] = new Map(); });
  const log = {};
  for (const [k, v] of map) {
    if (!k.startsWith(P + '/')) continue;
    const [kind, a, b, cc] = k.slice(P.length + 1).split('/');
    if (kind === 'k') c[a] = v;
    else if (kind === 'i' && items[a]) items[a].set(D(b), v);
    else if (kind === 'l') {
      const d = log[a] || (log[a] = { s: {}, h: {} });
      if (cc !== undefined) (d[b] || (d[b] = {}))[D(cc)] = v; else d[b] = v;
    }
  }
  // Настройки: общие с сервера, звук и громкость — свои.
  const s = c.settings && typeof c.settings === 'object' ? c.settings : {};
  c.settings = { ...s, alarmSound: lsettings ? lsettings.alarmSound : s.alarmSound, notify: { ...(s.notify || {}), tone: lsettings && lsettings.notify ? lsettings.notify.tone : undefined, volume: lsettings && lsettings.notify ? lsettings.notify.volume : undefined } };
  const fe = { ...(c.features || {}) }; Object.keys(fe).forEach(k => { if (LOCAL_FEATURES.includes(k)) delete fe[k]; });
  LOCAL_FEATURES.forEach(k => { if (lfeat[k] === false) fe[k] = false; });
  c.features = fe;
  const lf = local ? local.focus : null, f = c.focus || {};
  c.focus = { run: lf ? lf.run : null, brk: lf ? lf.brk : null, work: f.work, rest: f.rest };
  COLLS.forEach(L => {
    const m = items[L], order = local ? (local[L] || []).map(x => x.id).filter(id => m.has(id)) : [];
    const seen = new Set(order);
    c[L] = [...order, ...[...m.keys()].filter(id => !seen.has(id))].map(id => m.get(id));
  });
  c.log = log;
  return c;
}
// Знает ли эта версия приложения такую запись. Незнакомую (от более новой версии на другом устройстве) она хранит,
// но не показывает — и не должна считать её удалённой только потому, что в конфигурации её нет.
export function known(k) {
  const p = k.split('/'); if (p[0] !== 'c' || p.length === 2) return true;
  return p[2] === 'i' ? COLLS.includes(p[3]) : p[2] === 'l' ? LOG_MAP.includes(p[4]) || LOG_ONE.includes(p[4]) : p[2] === 'k' ? [...SINGLE, 'settings', 'focus', 'features'].includes(p[3]) : false;
}
export const cidOf = key => (key.startsWith('c/') ? D(key.split('/')[1]) : null);
// Сама конфигурация и пункты списков — «сущности»: удаление побеждает изменение, сделанное без знания о нём.
export const isEntity = key => /^c\/[^/]+$/.test(key) || /^c\/[^/]+\/i\//.test(key);

// Какая версия записи побеждает. g — поколение: на 1 больше последней версии, которую видело устройство.
// Большее поколение значит «видел больше» и побеждает. При равном поколении (одновременные изменения):
// для сущностей удаление побеждает; иначе — более позднее время t (часы устройства с поправкой по серверу
// и логическим счётчиком), затем номер устройства. Проигравшая версия всегда уходит в историю.
export function wins(a, b, key) {
  if (a.g !== b.g) return a.g > b.g;
  if (isEntity(key) && (a.v === null) !== (b.v === null)) return a.v === null;
  if (a.t !== b.t) return a.t > b.t;
  return String(a.d) > String(b.d);
}
// Гибридные часы: не меньше последнего увиденного + 1 — время не идёт назад, даже если часы устройства отстают.
export const hlc = (now, last) => Math.max(Math.round(now), (last || 0) + 1);

// Короткий хэш значения — чтобы найти, что изменилось на устройстве с прошлой синхронизации.
export function hashOf(v) {
  const s = JSON.stringify(v ?? null); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Что где лежит: для выбора при первом подключении.
const N = { schedule: 'регулярных дел', events: 'разовых дел', tasks: 'задач', habits: 'привычек', goals: 'целей', dirs: 'направлений', months: 'итогов месяца', audits: 'разобранных дней', letters: 'писем себе' };
export function summary(map) {
  const cfg = {};
  for (const [k, v] of map) {
    if (!k.startsWith('c/') || v === null) continue;
    const id = cidOf(k), x = cfg[id] || (cfg[id] = { name: '', n: {}, days: new Set() });
    const parts = k.split('/');
    if (parts.length === 2) x.name = v.name;
    else if (parts[2] === 'i') x.n[parts[3]] = (x.n[parts[3]] || 0) + 1;
    else if (parts[2] === 'l') x.days.add(parts[3]);
  }
  return Object.entries(cfg).filter(([, x]) => x.name).map(([id, x]) => ({ id, name: x.name, days: x.days.size, counts: Object.keys(N).filter(k => x.n[k]).map(k => `${x.n[k]} ${N[k]}`) }));
}
export const hasData = sm => sm.some(x => x.counts.length || x.days);

// Описание записи для истории: что это и в какой конфигурации.
const KIND = { schedule: 'Регулярное дело', events: 'Разовое дело', tasks: 'Задача', habits: 'Привычка', goals: 'Цель', dirs: 'Направление', months: 'Итог месяца', audits: 'Аудит времени', letters: 'Письмо себе', trips: 'Отпуск', gone: 'Сделанное раньше' };
const FIELD = { profile: 'Профиль', categories: 'Категории', priorities: 'Приоритеты', rules: 'Правила дня', notes: 'Заметки', templates: 'Шаблоны дня', trackers: 'Трекеры', run: 'Серия', future: 'Я через год', srv: 'Адрес сервера', review: 'Обзор недели', hist: 'История дней', settings: 'Настройки', focus: 'Таймер фокуса', features: 'Функции' };
const DAYF = { s: 'отметка дела', h: 'отметка привычки', t: 'трекер', fz: 'время фокуса', mv: 'перенос', bg: 'значок', m: 'минимум', ok: 'день засчитан', low: 'минимальный день', tr: 'отпуск', note: 'заметка дня', j: 'дневник', f: 'снимок дня', off: 'отдых, болезнь или нет данных' };
export function describe(key, v) {
  if (key.startsWith('d/')) return 'Устройство';
  const p = key.split('/');
  if (p.length === 2) return 'Конфигурация «' + ((v && v.name) || '') + '»';
  if (p[2] === 'k') return FIELD[p[3]] || p[3];
  if (p[2] === 'i') return (KIND[p[3]] || p[3]) + (v && v.title ? ' «' + v.title + '»' : '');
  if (p[2] === 'l') return (DAYF[p[4]] || p[4]) + ' · ' + p[3].split('-').reverse().join('.');
  return key;
}
