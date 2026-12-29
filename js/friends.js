// Челлендж с друзьями: группа по ссылке. Сколько показывать, каждый выбирает сам (LEVELS): только процент и серию,
// ещё и цифры, или план дня с названиями. Дневник, заметки, трекеры и цели не отправляются никогда.
// Записи шифруются на устройстве ключом из ссылки.
// Групп может быть несколько сразу: в каждой свои участники, своё имя и свой показ. Группы друг о друге не знают.
// Пока человек сам не создал группу и не вошёл в неё — ни одного запроса. Участие хранится на этом устройстве
// (wa3:friends), в резервную копию не попадает: в нём пароль участника. Если включена синхронизация, другие устройства
// этого же человека получают его в зашифрованном виде и видят ту же группу под тем же участником (syncList, syncTake).
import { $, esc, key, today, addDays, parseKey, fmt, toast, plural, isKey, isTime } from './util.js';
import { S, save, onChange } from './store.js';
import { dayProgress, streak, avgOf, dayItems, dayHabits, itemState, counts } from './schedule.js';
import { season } from './progress.js';
import { isOn, setFeature } from './features.js';
import { deriveGroup, seal, unseal, randomHex } from './synccrypto.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:friends';
const MAX = 10; // групп на одном устройстве
// { cur — какая группа открыта, all — все }. До v36 здесь лежала одна группа целиком: читаем её как список из одной.
const load = () => { try { const v = JSON.parse(localStorage.getItem(LS)); if (v && Array.isArray(v.all)) return { cur: v.cur, all: v.all.filter(g => g && g.mid), bye: v.bye || [], draft: v.draft || null }; if (v && v.mid) return { cur: v.mid, all: [v], bye: [], draft: null }; } catch (e) { /* нет или испорчено */ } return { cur: '', all: [], bye: [], draft: null }; };
const store = v => { try { v.all.length || v.draft || (v.bye || []).length ? localStorage.setItem(LS, JSON.stringify(v)) : localStorage.removeItem(LS); } catch (e) { /* нет хранилища */ } };
export const groups = () => load().all;
export const group = () => { const v = load(); return v.all.find(g => g.mid === v.cur) || v.all[0] || null; }; // открытая группа
export const openGroup = mid => { const v = load(); if (v.all.some(g => g.mid === mid)) store({ ...v, cur: mid }); };
const add = st => { const v = load(); store({ ...v, cur: st.mid, all: [...v.all, st], draft: null }); return groups().some(g => g.mid === st.mid); };
const drop = st => { const v = load(); store({ ...v, all: v.all.filter(g => g.mid !== st.mid) }); };
// Изменить сохранённое, только если за время запроса человек не вышел из этой группы.
const patch = (st, x) => { const v = load(); if (v.all.some(g => g.mid === st.mid)) store({ ...v, all: v.all.map(g => (g.mid === st.mid ? { ...g, ...x } : g)) }); };

/* ---------- ссылка ---------- */
const b64 = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
export function cleanServer(v) {
  let u; try { u = new URL(String(v || '').trim()); } catch (e) { return ''; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === 'localhost')) return '';
  return (u.origin + u.pathname).replace(/\/+$/, '');
}
// Всё секретное — после «#»: эта часть адреса не отправляется на сервер сайта.
export const linkOf = st => (st && st.inv ? `${location.origin || ''}${location.pathname}#join=${st.g}.${st.inv}.${b64(st.server)}` : '');
export function parseLink(text) {
  const m = /(?:#|^|\s)join=([a-f0-9]{32})\.([a-f0-9]{64})\.([\w-]{4,400})/.exec(String(text || '').trim()); if (!m) return null;
  let server = ''; try { server = cleanServer(unb64(m[3])); } catch (e) { return null; }
  return server ? { g: m[1], inv: m[2], server } : null;
}

/* ---------- запросы ---------- */
const ERR = {
  invite: 'Ссылка больше не действует. Попросите у друга новую.', full: 'Мест нет: в группе может быть до 10 человек.', owner: 'Это может сделать только тот, кто ведёт группу.',
  device: 'Сервер ещё не обновлён. Его владельцу нужно выполнить обновление сервера.', gone: 'Вас нет в этой группе: она удалена или вас исключили.'
};
const fail = (code, msg) => Object.assign(new Error(msg || ERR[code] || 'Сервер не принял запрос. Попробуйте позже.'), { code });
// На слабой сети теряются и запросы, и ответы. Все запросы можно безопасно повторить: второго участника или группы не будет.
const AGAIN = [500, 1500], rest = ms => new Promise(r => setTimeout(r, ms));
async function api(st, path, body = {}) {
  for (let i = 0; ; i++) { try { return await once(st, path, body); } catch (e) { if (e.code !== 'offline' || i >= AGAIN.length || navigator.onLine === false) throw e; await rest(AGAIN[i]); } }
}
const noNet = () => (navigator.onLine === false ? 'Нет интернета. Обновится само, когда он появится.' : navigator.onLine ? 'Интернет есть, но сервер не отвечает. Приложение пробует ещё само. Если не проходит, выключите VPN, блокировщик рекламы или частный DNS либо смените Wi-Fi на мобильный интернет.' : 'Нет связи с сервером. Попробуйте, когда появится интернет.');
async function once(st, path, body) {
  let r, o = {};
  const ac = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(() => ac && ac.abort(), 15000);
  try {
    // text/plain — без предварительного запроса браузера: вдвое меньше шансов потеряться. Внутри всё тот же JSON.
    r = await fetch(st.server + path, { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8' }, cache: 'no-store', signal: ac ? ac.signal : undefined, body: JSON.stringify({ group: st.space, member: st.mid, auth: st.auth, ...body }) });
    const t_ = await r.text(); try { o = JSON.parse(t_) || {}; } catch (e) { /* не JSON */ }
  } catch (e) { throw fail('offline', noNet()); } finally { clearTimeout(t); }
  if (!r.ok || !o.ok) throw fail(o.error || 'server');
  return o;
}

/* ---------- что видят друзья ---------- */
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 24);
export const LEVELS = [['min', 'Только процент и серия', 'имя, процент дня и серию'], ['nums', 'Цифры', 'процент, серию, сколько дел и привычек сделано, неделю и сезон — без названий'], ['plan', 'Цифры и план дня', 'цифры и названия сегодняшних дел и привычек с отметками']];
const lvl = v => LEVELS.find(x => x[0] === v) || LEVELS[0]; // у кого не выбрано (вошли раньше) — как обещали: только процент и серия
const bytes = o => new TextEncoder().encode(JSON.stringify(o)).length;
const cut = (s, n) => [...String(s || '').replace(/\s+/g, ' ').trim()].slice(0, n).join('');
// Единственное место, где собираются данные для отправки. День отдыха и пустой день — без процента и без причины.
export function myData(name, level = 'min') {
  const T = key(today()), q = dayProgress(T), o = { n: cleanName(name), p: q.total ? Math.round(q.p * 100) : null, s: streak(), d: T };
  if (level !== 'nums' && level !== 'plan') return o;
  const days = [6, 5, 4, 3, 2, 1, 0].map(i => dayProgress(key(addDays(today(), -i)))), si = season(), H = isOn('habits') && q.total ? dayHabits(T) : [], done = h => !!((S.cfg.log[T] || {}).h || {})[h.id];
  Object.assign(o, { dn: q.done, tt: q.total, hd: H.filter(done).length, ht: H.length, w: days.map(x => (x.total ? Math.round(x.p * 100) : null)), wa: avgOf(days).p, sa: si.p, b: si.best, f: si.perfect });
  if (isOn('tasks')) { const from = +addDays(today(), -6); o.tw = S.cfg.tasks.filter(t => t.done && t.doneAt >= from).length; }
  if (level === 'plan' && q.total) {
    // Название, отметка (0 — нет, 1 — сделано, 2 — пропущено), время. Запись на сервере до 2 КБ: что не поместилось — числом.
    const L = [...dayItems(T).filter(counts).map(i => [cut(i.title, 32), itemState(T, i), i.start || '']), ...H.map(h => [cut(h.title, 32), done(h) ? 1 : 0, ''])];
    o.i = L.slice(0, 20); while (o.i.length && bytes(o) > 1300) o.i.pop();
    o.m = L.length - o.i.length;
  }
  return o;
}
// Чужие данные проверяем: приложение друга могло прислать что угодно.
export function cleanData(o) {
  if (!o || typeof o !== 'object') return null;
  const n = (v, hi = 9999) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.round(v))) : 0), pc = v => (Number.isFinite(v) ? n(v, 100) : null);
  const r = { n: cleanName(o.n) || 'Участник', p: pc(o.p), s: n(o.s), d: isKey(o.d) ? o.d : '' };
  if (typeof o.g === 'string') r.g = cut(o.g, 24);
  if (Array.isArray(o.w)) Object.assign(r, { more: true, dn: n(o.dn), tt: n(o.tt), hd: n(o.hd), ht: n(o.ht), w: [...o.w.slice(0, 7).map(pc)], wa: pc(o.wa), sa: pc(o.sa), b: n(o.b), f: n(o.f), tw: Number.isFinite(o.tw) ? n(o.tw) : null });
  if (Array.isArray(o.i)) { r.i = o.i.slice(0, 20).filter(Array.isArray).map(x => [cut(x[0], 32), [0, 1, 2].includes(x[1]) ? x[1] : 0, isTime(x[2]) ? x[2] : '']); r.m = n(o.m); }
  return r;
}
// Название группы едет зашифрованным в записи ведущего.
const blobOf = async st => { const K = await deriveGroup(st.g), d = { ...myData(st.name, st.lvl), ...(st.owner && st.title ? { g: st.title } : {}) }; return { blob: await seal(K, st.mid, d), sent: JSON.stringify(d) }; };
const fresh = async (p, name, level) => { const K = await deriveGroup(p.g); return { server: p.server, g: p.g, inv: '', space: K.space, mid: randomHex(16), auth: randomHex(32), name: cleanName(name), lvl: lvl(level)[0], cfg: S.cfg.meta.id, owner: false, wait: true, list: [], seen: [], last: 0, sent: '', err: '' }; };

/* ---------- одно участие на все устройства человека ---------- */
const FKEY = 'f/', SHARE = ['server', 'g', 'space', 'mid', 'auth', 'name', 'lvl', 'cfg', 'title', 'inv', 'until', 'owner', 'wait'];
const pick = g => Object.fromEntries(SHARE.map(k => [k, g[k] ?? (k === 'until' ? 0 : k === 'owner' || k === 'wait' ? false : '')]));
export const syncList = () => groups().map(g => [FKEY + g.g, pick(g)]);
const rank = g => (g.gone ? -1 : g.owner ? 2 : g.wait ? 0 : 1);
// L — что есть после обмена, gone — из каких групп вышли на другом устройстве, had — что было здесь в его начале.
// Вошли с двух устройств отдельно — остаётся один участник: ведущий, затем принятый; лишний выходит из группы сам.
export function syncTake(L, gone = [], had = new Set()) {
  const v = load(); let fresh_ = false; const was = JSON.stringify(v), bye = g => { if (!g.owner) v.bye.push({ server: g.server, space: g.space, mid: g.mid, auth: g.auth }); };
  v.all = v.all.filter(g => !gone.includes(FKEY + g.g));
  for (const [k, x] of L) {
    if (!x || !x.mid || !x.g || !x.auth || cleanServer(x.server) !== x.server) continue;
    const i = v.all.findIndex(g => g.g === x.g), me = v.all[i];
    if (!me) { if (had.has(k)) continue; v.all.push({ ...pick(x), list: [], seen: [], last: 0, sent: '', err: '' }); fresh_ = true; } // had: вышли здесь, пока шёл обмен
    else if (me.mid === x.mid) v.all[i] = { ...me, ...pick(x) };
    else if (rank(me) > rank(x)) bye(x);
    else { bye(me); v.all[i] = { ...pick(x), list: [], seen: [], last: 0, sent: '', err: '' }; if (v.cur === me.mid) v.cur = x.mid; }
  }
  if (JSON.stringify(v) === was) return;
  store(v); if (fresh_) turnOn(); soon(300);
}
const turnOn = () => { if (isOn('friends')) return; setFeature('challenge', true); setFeature('friends', true); save(); };
async function sayBye() { for (const x of load().bye) { try { await api(x, '/g/leave'); } catch (e) { if (e.code !== 'gone') continue; } const v = load(); store({ ...v, bye: v.bye.filter(b => b.mid !== x.mid) }); } }

const NOSAVE = 'Устройство не сохранило группу: закончилась память или запрещено хранение. Освободите место и повторите.';
const room = () => { if (groups().length >= MAX) throw fail('have', `Можно быть не больше чем в ${MAX} группах. Выйдите из одной и повторите.`); };
export async function createGroup(server, name, level, title = '') {
  room();
  const s = cleanServer(server); if (!s) throw fail('url', 'Введите адрес сервера: он начинается с https://');
  if (!cleanName(name)) throw fail('name', 'Введите имя.');
  const st = { ...await fresh({ g: randomHex(16), server: s }, name, level), owner: true, title: cut(title, 24) }, b = await blobOf(st), inv = randomHex(32), r = await api(st, '/g/create', { invite: inv, blob: b.blob });
  if (!add({ ...st, inv, until: r.until, wait: false, sent: b.sent })) { await api(st, '/g/delete').catch(() => {}); throw fail('store', NOSAVE); }
  save(); await now();
}
export async function joinGroup(link, name, level) {
  const p = parseLink(link); if (!p) throw fail('link', 'Ссылка-приглашение неполная. Скопируйте её целиком.');
  if (groups().some(g => g.g === p.g)) throw fail('have', 'Вы уже в этой группе.');
  room();
  if (!cleanName(name)) throw fail('name', 'Введите имя.');
  // Ответ сервера мог потеряться, а заявка — дойти. Повтор идёт под тем же участником, второго не появится.
  const d = load().draft, old = !!d && d.g === p.g && d.server === p.server, st = { ...await fresh(p, name, level), ...(old ? { mid: d.mid, auth: d.auth } : {}) }, b = await blobOf(st);
  store({ ...load(), draft: { g: p.g, server: p.server, mid: st.mid, auth: st.auth } });
  try { await api(st, '/g/join', { invite: p.inv, blob: b.blob }); } catch (e) { if (!['offline', 'server'].includes(e.code)) store({ ...load(), draft: null }); throw e; }
  if (!add({ ...st, sent: old ? '' : b.sent })) { await api(st, '/g/leave').catch(() => {}); throw fail('store', NOSAVE); }
  setFeature('challenge', true); setFeature('friends', true); save(); await now();
}
// Выйти: сначала сервер подтверждает удаление, и только потом группа забывается здесь.
export async function leaveGroup(all = false) {
  const st = group(); if (!st) return;
  try { await api(st, all ? '/g/delete' : '/g/leave'); } catch (e) { if (e.code !== 'gone') throw e; }
  drop(st); save();
}
export async function newInvite() { const st = group(), inv = randomHex(32), r = await api(st, '/g/invite', { invite: inv }); patch(st, { inv, until: r.until }); }
// Что показывать друзьям. Меньше — прежняя запись на сервере сразу заменяется.
export async function setLevel(v) { const st = group(); if (!st) return; if (foreign(st)) throw fail('cfg', 'Откройте профиль, с которым вошли в группу, и повторите.'); if (busy) await busy; const nl = lvl(v)[0], b = await blobOf({ ...st, lvl: nl });
  patch(st, { lvl: nl }); // сразу: обновление, начавшееся в это время, не отправит прежний показ
  try { await api(st, '/g/put', { blob: b.blob }); } catch (e) { patch(st, { lvl: st.lvl }); throw e; }
  patch(st, { sent: b.sent }); await now(); }
export async function renameGroup(title) { const st = group(); if (!st || !st.owner) return; patch(st, { title: cut(title, 24) }); await now(); }
export async function decide(id, yes) { const st = group(); await api(st, yes ? '/g/ok' : '/g/kick', { id }); await now(); }

// Отправить свои цифры, если они изменились. Считается только та конфигурация, с которой вошли в группу.
const foreign = st => S.cfg.meta.id !== st.cfg && S.root.list.some(c => c.id === st.cfg);
async function publish(st) {
  if (foreign(st)) return;
  const b = await blobOf(st); if (b.sent === st.sent) return;
  await api(st, '/g/put', { blob: b.blob }); patch(st, { sent: b.sent });
}
let busy = null;
export const refresh = () => (busy = busy || doRefresh().finally(() => { busy = null; }));
const now = async () => { if (busy) await busy; await refresh(); }; // после своего действия — обязательно свежий список
const doRefresh = async () => { if (isOn('friends')) await sayBye(); if (isOn('friends')) await Promise.all(groups().filter(g => !g.gone).map(refreshOne)); };
async function refreshOne(st) {
  try {
    // Не ушли свои цифры — список всё равно спрашиваем: приняли ли заявку, важнее.
    let bad = ''; try { await publish(st); } catch (e) { if (e.code === 'gone') throw e; if (e.code !== 'offline') bad = e.message; }
    const r = await api(st, '/g/list'), K = await deriveGroup(st.g), list = [];
    for (const m of r.members || []) { let d = null; try { d = cleanData(await unseal(K, m.id, m.blob)); } catch (e) { /* запись не читается */ } list.push({ id: m.id, me: m.id === st.mid, owner: !!m.owner, ok: !!m.ok, upd: +m.upd || 0, ...(d || { n: 'Участник', p: null, s: 0, d: '' }) }); }
    const fresh_ = list.filter(m => !m.ok && !(st.seen || []).includes(m.id));
    const boss = list.find(m => m.owner), title = r.owner || !boss ? st.title || '' : boss.g || '', T = titleOf({ ...st, title, list });
    if (st.wait && !r.wait) toast(`Вас приняли в группу «${T}»`, 'ok');
    fresh_.forEach(m => toast(`${m.n} просит войти в группу «${T}»: «Сезон» → «Друзья»`));
    patch(st, { ...(r.owner ? {} : { title }), wait: !!r.wait, owner: !!r.owner, list, last: Date.now(), err: bad, until: r.owner ? r.until : 0, seen: list.filter(m => !m.ok).map(m => m.id), ...(r.owner ? {} : { inv: '' }) });
  } catch (e) { patch(st, { err: e.message, gone: e.code === 'gone' }); if (e.code === 'offline') soon(20e3); }
}

// Без названия группу узнают по участникам.
export const titleOf = st => st.title || cut((st.list || []).filter(m => m.ok && !m.me).map(m => m.n).join(', '), 24) || (st.wait ? 'Заявка' : 'Новая группа');

/* ---------- карточка в «Сезоне» ---------- */
const srvDefault = () => { for (const [k, f] of [['wa3:push', 'url'], ['wa3:sync', 'server']]) try { const v = JSON.parse(localStorage.getItem(k)); if (v && v[f]) return v[f]; } catch (e) { /* нет */ } return (group() || {}).server || S.cfg.srv || ''; };
const short = k => fmt(parseKey(k), { day: 'numeric', month: 'short' });
const PRIV = 'Сколько показывать друзьям, каждый выбирает сам. Дневник, заметки, цели и трекеры не отправляются никогда.';
// В карточке и в окне — разные id: окно открывается поверх карточки.
const levelIn = cur => `<label class="fl" for="${cur ? 'fr-see' : 'fr-lvl'}">Что видят друзья</label><select class="in" id="${cur ? 'fr-see' : 'fr-lvl'}"${cur ? ' data-c="fr-lvl"' : ''}>${LEVELS.map(([v, n]) => `<option value="${v}"${v === (cur || 'nums') ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
const LEVEL_NOTE = '<div class="mu xs" style="margin-top:4px">«Цифры» — без названий дел. «План дня» — ещё и названия сегодняшних дел и привычек. Поменять можно в любой момент.</div>';
const nameIn = () => `<label class="fl" for="fr-name">Ваше имя для друзей</label><input class="in" id="fr-name" maxlength="24" autocomplete="off" value="${esc((group() || {}).name || S.cfg.profile.name || '')}">${levelIn('')}${LEVEL_NOTE}`;
const agoTxt = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 2 ? 'только что' : m < 60 ? m + ' мин назад' : m < 1440 ? Math.round(m / 60) + ' ч назад' : fmt(new Date(t), { day: 'numeric', month: 'short' }); };
// Подробности участника — то, что он сам разрешил показывать.
function details(m, old) {
  const upd = m.upd ? `<div class="mu xs">Обновлено: ${esc(agoTxt(m.upd))}</div>` : '';
  if (!m.more) return `<div class="fr-d"><div class="mu sm">${m.me ? 'Вы показываете только процент и серию. Изменить — ниже, «Что видят друзья».' : 'Показывает только процент и серию.'}</div>${upd}</div>`;
  const P = v => (v === null ? '—' : v + '%'), box = (v, n) => `<div><b>${v}</b><span class="mu xs">${n}</span></div>`, end = isKey(m.d) ? parseKey(m.d) : today();
  const bars = m.w.map((v, i) => { const d = addDays(end, i - m.w.length + 1), t = fmt(d, { weekday: 'short' }); return `<div title="${esc(t)}: ${P(v)}"><span class="fr-b"><i style="height:${v || 0}%"></i></span><span class="mu xs">${esc(t)}</span></div>`; }).join('');
  const plan = m.i ? `<div class="fr-p"><b class="sm">${old ? 'План за ' + esc(short(m.d)) : 'План на сегодня'}</b>${m.i.length ? m.i.map(([t, s, h]) => `<div class="row sm" style="gap:8px"><span class="fr-s ${s === 1 ? 'ok' : ''}" aria-label="${['не отмечено', 'сделано', 'пропущено'][s]}">${s === 1 ? ic('check') : s === 2 ? '–' : ''}</span><span class="grow">${esc(t)}</span><span class="mu xs">${h}</span></div>`).join('') : '<div class="mu sm">Дел нет.</div>'}${m.m ? `<div class="mu xs">и ещё ${m.m}</div>` : ''}</div>` : '';
  return `<div class="fr-d"><div class="fr-g">${box(`${m.dn} из ${m.tt}`, old ? 'сделано' : 'сделано сегодня')}${m.ht ? box(`${m.hd} из ${m.ht}`, 'привычки') : ''}${box(P(m.wa), 'неделя')}${box(P(m.sa), 'сезон')}${box(m.b, 'лучшая серия')}${box(m.f, plural(m.f, 'идеальный день', 'идеальных дня', 'идеальных дней'))}${m.tw === null ? '' : box(m.tw, 'задач за 7 дней')}</div><div class="fr-w">${bars}</div>${plan}${upd}</div>`;
}
// Второе устройство узнаёт о группе только через синхронизацию.
const ELSE = () => { let s = false; try { s = !!(JSON.parse(localStorage.getItem('wa3:sync')) || {}).on; } catch (e) { /* нет */ } return s ? 'Уже вошли на другом устройстве? Откройте там приложение — группа появится и здесь.' : 'Уже вошли на другом устройстве или в браузере? Не входите второй раз: включите синхронизацию, и группа появится здесь. <button class="btn sm ghost" data-a="go" data-v="data" data-s="sync" style="display:flex;margin-top:8px">Открыть синхронизацию</button>'; };
const low = s => String(s).trim().toLowerCase();
export function friendsCard() {
  if (!isOn('friends')) return '';
  const st = group(), H = '<div class="card" id="friends"><div class="card-h"><h2>Друзья</h2>';
  if (!st) return H + `</div><div class="mu sm">Челлендж на двоих и больше, до 10 человек. ${PRIV}</div>
    <div class="acts"><button class="btn" data-a="fr-new">${ic('plus')} Создать группу</button><button class="btn ghost" data-a="fr-have">У меня есть ссылка</button></div><div class="mu xs" style="margin-top:12px">${ELSE()}</div></div>`;
  const T = key(today()), M = (st.list || []).filter(m => m.ok), W = (st.list || []).filter(m => !m.ok), err = st.err ? `<div class="mu xs" style="margin-top:8px">${esc(st.err)}</div>` : '';
  const out = `<button class="btn sm ghost" data-a="fr-leave">Выйти и удалить мои данные</button>`;
  // Группы: открыта одна, но обновляются все; число — заявки, которые ждут ответа.
  const G = groups(), tabs = `<div class="chips fr-t">${G.map(g => { const n = (g.list || []).filter(m => !m.ok).length, c = g.mid === st.mid; return `<button class="chip ${c ? 'on' : ''}" data-a="fr-tab" data-v="${esc(g.mid)}" aria-pressed="${c}">${esc(titleOf(g))}${n ? ` <span class="tag ok" aria-label="заявок: ${n}">${n}</span>` : ''}</button>`; }).join('')}<button class="chip" data-a="fr-add">${ic('plus')} Ещё группа</button></div>`;
  if (st.gone) return H + `</div>${tabs}<div class="sm">${esc(ERR.gone)}</div><div class="acts"><button class="btn" data-a="fr-forget">Понятно</button></div></div>`;
  if (st.wait) return H + `</div>${tabs}<div class="sm">Заявка отправлена. Когда друг её подтвердит, здесь появятся участники. Второй раз входить не нужно.</div>${err}<div class="row wrap uacts"><button class="btn sm" data-a="fr-now">${ic('sync')} Проверить</button>${out}</div></div>`;
  // Сегодняшние цифры — выше; у кого данные за прошлый день, это подписано.
  const live = m => (m.d >= T ? 1 : 0), SORT = [['p', 'Сегодня'], ['wa', 'Неделя'], ['sa', 'Сезон']], by = SORT.some(x => x[0] === UI.frSort) && M.some(m => m.more) ? UI.frSort || 'p' : 'p';
  const num = m => (by === 'p' ? m.p : m.more ? m[by] : null), L = [...M].sort((a, b) => (by === 'p' ? live(b) - live(a) : 0) || (num(b) ?? -1) - (num(a) ?? -1) || b.s - a.s);
  const sort = M.some(m => m.more) ? `<div class="chips" style="margin-bottom:6px">${SORT.map(([v, n]) => `<button class="chip ${by === v ? 'on' : ''}" data-a="fr-sort" data-v="${v}" aria-pressed="${by === v}">${n}</button>`).join('')}</div>` : '';
  const older = m => st.owner && [...M, ...W].some(x => x.id !== m.id && low(x.n) === low(m.n) && (x.upd > m.upd || (x.upd === m.upd && M.concat(W).indexOf(x) > M.concat(W).indexOf(m))));
  const row = m => { const open = (UI.frOpen || []).includes(m.id), old = m.d && m.d < T;
    return `<div class="fr"><div class="row" style="gap:8px"><button type="button" class="fr-h" data-a="fr-open" data-v="${esc(m.id)}" aria-expanded="${open}"><span class="grow"><span>${esc(m.n)}${m.me ? ' <span class="tag ok">это вы</span>' : older(m) ? ' <span class="tag warn">обновлялась раньше</span>' : ''}</span><span class="mu xs">${old ? 'данные за ' + esc(short(m.d)) : m.more && m.tt ? `сделано ${m.dn} из ${m.tt}` : 'сегодня'} · серия ${m.s} ${plural(m.s, 'день', 'дня', 'дней')}</span></span><b>${num(m) === null ? '—' : num(m) + '%'}</b><span class="mu">${ic('right')}</span></button>${st.owner && !m.me ? `<button class="ib" data-a="fr-kick" data-v="${esc(m.id)}" data-n="${esc(m.n)}" aria-label="Исключить: ${esc(m.n)}">${ic('x')}</button>` : ''}</div>
      <div class="bar"><i style="width:${num(m) || 0}%"></i></div>${open ? details(m, old) : ''}</div>`; };
  const ask = W.map(m => `<div class="habit"><div class="grow"><b>${esc(m.n)}</b> просит войти</div><button class="btn sm" data-a="fr-ok" data-v="${esc(m.id)}">${ic('check')} Принять</button><button class="btn sm ghost" data-a="fr-no" data-v="${esc(m.id)}">Отклонить</button></div>`).join('');
  const names = [...M, ...W].map(m => low(m.n)), dup = st.owner && [...M, ...W].find((m, i) => names.indexOf(low(m.n)) !== i);
  const twins = dup ? `<div class="banner" id="fr-twins" style="margin:12px 0 0"><div class="grow sm">«${esc(dup.n)}» в группе дважды. Обычно так бывает, когда из-за плохой связи вход повторили. Если это один человек, уберите крестиком запись с пометкой «обновлялась раньше».</div></div>` : '';
  const alive = st.inv && st.until > Date.now();
  const inv = !st.owner ? '' : `<div class="prev-sec"><b>Приглашение</b><div class="mu xs" style="margin:4px 0 8px">${alive ? `Ссылка действует до ${esc(fmt(new Date(st.until), { day: 'numeric', month: 'long' }))}. Войти по ней можно только после вашего подтверждения.` : 'Действующей ссылки нет.'}</div>
    <div class="row wrap">${alive ? `<button class="btn sm" data-a="fr-share">${ic('upload')} Отправить ссылку</button>` : ''}<button class="btn sm ghost" data-a="fr-invite">${alive ? 'Сменить ссылку' : 'Создать ссылку'}</button><button class="btn sm ghost" data-a="fr-title">${ic('edit')} Название группы</button></div></div>`;
  return H + `<button class="ib" data-a="fr-now" aria-label="Обновить">${ic('sync')}</button></div>${tabs}${ask}${sort}${L.map(row).join('')}${twins}${err}${inv}<div class="mu xs" style="margin-top:10px">${PRIV} Ваши цифры отправляет это устройство.${G.length > 1 ? ' Выбор ниже — только для этой группы. Участники других групп её не видят.' : ''}</div>${levelIn(lvl(st.lvl)[0])}<div class="row wrap uacts">${out}${st.owner && M.length > 1 ? '<button class="btn sm ghost" data-a="fr-delete">Удалить группу для всех</button>' : ''}</div></div>`;
}
const top = t => `<div class="card-h"><h2>${t}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>`;
const errB = '<div id="fr-err" class="sm" role="alert" style="margin-top:8px"></div>';
export function joinDialog(link = '') {
  const p = parseLink(link), have = p && groups().find(g => g.g === p.g);
  if (have) { openGroup(have.mid); turnOn(); UI.tab = 'season'; UI.scrollTo = 'friends'; toast(`Вы уже в группе «${titleOf(have)}».`); UI.render(); return; }
  // На iPhone ссылка открывается в Safari, а у приложения с экрана «Домой» данные свои.
  const safari = p && /iPhone|iPad/.test(navigator.userAgent || '') && !navigator.standalone;
  openModal(`${top('Челлендж с друзьями')}<div class="mu sm">${PRIV}</div>
    ${safari ? `<div class="banner" style="margin-top:10px"><div class="grow">Если WINTER ARC стоит на экране «Домой», скопируйте ссылку, откройте приложение там и вставьте её: «Сезон» → «Друзья» → «У меня есть ссылка». Если войти здесь, в самом приложении группы не будет.</div></div>` : ''}
    <label class="fl" for="fr-link">Ссылка-приглашение</label><input class="in" id="fr-link" value="${esc(link)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://…#join=…">
    ${nameIn()}${p ? `<div class="mu xs" style="margin-top:6px">Сервер группы: ${esc(new URL(p.server).host)}</div>` : ''}${errB}<div class="acts">${safari ? `<button class="btn p" data-a="fr-copy">Скопировать ссылку</button><button class="btn" data-a="fr-join">Войти здесь, в браузере</button>` : `<button class="btn p" data-a="fr-join">${ic('check')} Попросить войти</button>`}<button class="btn ghost" data-a="close">Отмена</button></div>`);
}
const val = id => (($(id) || {}).value || '').trim();
const again = () => { if (!($('#modal') || {}).innerHTML) UI.render(); };
const run = async (el, fn, done = '') => {
  if (el) el.disabled = true;
  try { await fn(); if (done) toast(done, 'ok'); return true; }
  catch (e) { const b = $('#fr-err'); if (b) b.textContent = e.message; else toast(e.message, 'bad'); return false; }
  finally { if (el) el.disabled = false; again(); }
};
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Ссылка скопирована', 'ok'); } catch (e) { window.prompt('Скопируйте ссылку', t); } };
on({
  'fr-new': () => openModal(`${top('Новая группа')}<div class="mu sm">${PRIV}</div><label class="fl" for="fr-ttl">Название группы</label><input class="in" id="fr-ttl" maxlength="24" autocomplete="off" placeholder="Например, Спортзал">${nameIn()}<label class="fl" for="fr-srv">Адрес сервера</label><input class="in" id="fr-srv" value="${esc(srvDefault())}" placeholder="https://…workers.dev" inputmode="url" autocomplete="off"><div class="mu xs" style="margin-top:4px">Тот же сервер, что для push и синхронизации. Его адрес будет в ссылке, которую получат друзья.</div>${errB}<div class="acts"><button class="btn p" data-a="fr-create">${ic('check')} Создать</button><button class="btn ghost" data-a="close">Отмена</button></div>`),
  'fr-sort': el => { UI.frSort = el.dataset.v; UI.render(); },
  'fr-open': el => { const L = UI.frOpen || [], v = el.dataset.v; UI.frOpen = L.includes(v) ? L.filter(x => x !== v) : [...L, v]; UI.render(); },
  'fr-have': () => joinDialog(),
  'fr-tab': el => { openGroup(el.dataset.v); UI.render(); },
  'fr-add': () => openModal(`${top('Ещё одна группа')}<div class="mu sm">Нынешние группы останутся. Участники разных групп друг друга не видят.</div><div class="acts"><button class="btn p" data-a="fr-new">${ic('plus')} Создать группу</button><button class="btn" data-a="fr-have">У меня есть ссылка</button></div>`),
  'fr-title': () => openModal(`${top('Название группы')}<label class="fl" for="fr-ttl">Его увидят все участники</label><input class="in" id="fr-ttl" maxlength="24" autocomplete="off" value="${esc((group() || {}).title || '')}">${errB}<div class="acts"><button class="btn p" data-a="fr-rename">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`),
  'fr-rename': el => run(el, async () => { await renameGroup(val('#fr-ttl')); closeModal(); }, 'Название сохранено'),
  'fr-create': el => run(el, async () => { await createGroup(val('#fr-srv'), val('#fr-name'), val('#fr-lvl'), val('#fr-ttl')); closeModal(); }, 'Группа создана. Отправьте друзьям ссылку.'),
  'fr-join': el => run(el, async () => { await joinGroup(val('#fr-link'), val('#fr-name'), val('#fr-lvl')); closeModal(); UI.tab = 'season'; }, 'Заявка отправлена'),
  'fr-copy': () => copy(val('#fr-link')),
  'fr-share': () => { const url = linkOf(group()); if (navigator.share) navigator.share({ title: 'WINTER ARC', text: 'Присоединяйся к моему челленджу', url }).catch(e => { if (e.name !== 'AbortError') copy(url); }); else copy(url); },
  'fr-invite': el => { if (linkOf(group()) && !window.confirm('Старая ссылка перестанет работать. Создать новую?')) return; return run(el, newInvite, 'Новая ссылка готова'); },
  'fr-ok': el => run(el, () => decide(el.dataset.v, true), 'Принято'),
  'fr-no': el => run(el, () => decide(el.dataset.v, false), 'Отклонено'),
  'fr-kick': el => { if (window.confirm(`Исключить «${el.dataset.n}»? Данные этого участника удалятся, старая ссылка перестанет работать.`)) return run(el, () => decide(el.dataset.v, false), 'Участник исключён'); },
  'fr-leave': el => { if (window.confirm(`Выйти из группы «${titleOf(group())}» и удалить из неё ваши данные?`)) return run(el, () => leaveGroup(), 'Вы вышли, данные удалены с сервера'); },
  'fr-delete': el => { if (window.confirm(`Удалить группу «${titleOf(group())}» для всех участников?`)) return run(el, () => leaveGroup(true), 'Группа удалена'); },
  'fr-forget': () => { drop(group()); UI.render(); },
  'fr-now': el => run(el, refresh)
});

export const FCHANGES = { 'fr-lvl': el => run(el, () => setLevel(el.value), 'Друзья увидят: ' + lvl(el.value)[2]) };

/* ---------- когда обновлять ---------- */
let timer = 0;
const soon = ms => { if (!group()) return; clearTimeout(timer); timer = setTimeout(() => refresh().then(() => { if (UI.tab === 'season') again(); }), ms); };
function openLink() {
  if (!/^#join=/.test(location.hash || '')) return;
  const link = location.href; history.replaceState(null, '', location.pathname + location.search); // секрет не остаётся в адресе
  if (parseLink(link)) joinDialog(link); else toast('Ссылка-приглашение неполная. Попросите прислать её ещё раз.', 'bad');
}
export function initFriends() {
  onChange(kind => { if (kind === 'save') soon(4000); if (kind === 'sync') soon(1500); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
  window.addEventListener('online', () => soon(500)); window.addEventListener('hashchange', openLink);
  setInterval(() => { if (document.visibilityState === 'visible' && UI.tab === 'season') soon(0); }, 60e3);
  soon(1500); openLink();
}
