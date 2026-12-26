// Челлендж с друзьями: группа по ссылке, где видны только имя, процент дня и серия.
// Записи шифруются на устройстве ключом из ссылки; названия дел, привычек и дневник никуда не отправляются.
// Пока человек сам не создал группу и не вошёл в неё — ни одного запроса. Участие хранится на этом устройстве
// (wa3:friends), в резервную копию и синхронизацию не попадает: в нём пароль участника.
import { $, esc, key, today, parseKey, fmt, toast, plural, isKey } from './util.js';
import { S, save, onChange } from './store.js';
import { dayProgress, streak } from './schedule.js';
import { isOn, setFeature } from './features.js';
import { deriveGroup, seal, unseal, randomHex } from './synccrypto.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:friends';
export const group = () => { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } };
const put = s => { try { s ? localStorage.setItem(LS, JSON.stringify(s)) : localStorage.removeItem(LS); } catch (e) { /* нет хранилища */ } };
// Изменить сохранённое, только если за время запроса человек не вышел и не сменил группу.
const patch = (st, x) => { const c = group(); if (c && c.mid === st.mid) put({ ...c, ...x }); };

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
async function api(st, path, body = {}) {
  let r, o = {};
  const ac = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(() => ac && ac.abort(), 15000);
  try {
    r = await fetch(st.server + path, { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: ac ? ac.signal : undefined, body: JSON.stringify({ group: st.space, member: st.mid, auth: st.auth, ...body }) });
    o = await r.json().catch(() => ({}));
  } catch (e) { throw fail('offline', 'Нет связи с сервером. Попробуйте, когда появится интернет.'); } finally { clearTimeout(t); }
  if (!r.ok || !o.ok) throw fail(o.error || 'server');
  return o;
}

/* ---------- что видят друзья ---------- */
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 24);
// Единственное место, где собираются данные для отправки. День отдыха и пустой день — без процента и без причины.
export function myData(name) { const q = dayProgress(key(today())); return { n: cleanName(name), p: q.total ? Math.round(q.p * 100) : null, s: streak(), d: key(today()) }; }
const cleanData = o => { const n = v => (Number.isFinite(v) ? Math.round(v) : 0); return o && typeof o === 'object' ? { n: cleanName(o.n) || 'Участник', p: Number.isFinite(o.p) ? Math.max(0, Math.min(100, n(o.p))) : null, s: Math.max(0, Math.min(9999, n(o.s))), d: isKey(o.d) ? o.d : '' } : null; };
const blobOf = async st => { const K = await deriveGroup(st.g), d = myData(st.name); return { blob: await seal(K, st.mid, d), sent: JSON.stringify(d) }; };
const fresh = async (p, name) => { const K = await deriveGroup(p.g); return { server: p.server, g: p.g, inv: '', space: K.space, mid: randomHex(16), auth: randomHex(32), name: cleanName(name), cfg: S.cfg.meta.id, owner: false, wait: true, list: [], seen: [], last: 0, sent: '', err: '' }; };

export async function createGroup(server, name) {
  if (group()) throw fail('have', 'Вы уже в группе.');
  const s = cleanServer(server); if (!s) throw fail('url', 'Введите адрес сервера: он начинается с https://');
  if (!cleanName(name)) throw fail('name', 'Введите имя.');
  const st = await fresh({ g: randomHex(16), server: s }, name), b = await blobOf(st), inv = randomHex(32), r = await api(st, '/g/create', { invite: inv, blob: b.blob });
  put({ ...st, inv, until: r.until, owner: true, wait: false, sent: b.sent }); await refresh();
}
export async function joinGroup(link, name) {
  if (group()) throw fail('have', 'Вы уже в группе. Сначала выйдите из неё.');
  const p = parseLink(link); if (!p) throw fail('link', 'Ссылка-приглашение неполная. Скопируйте её целиком.');
  if (!cleanName(name)) throw fail('name', 'Введите имя.');
  const st = await fresh(p, name), b = await blobOf(st); await api(st, '/g/join', { invite: p.inv, blob: b.blob });
  put({ ...st, sent: b.sent }); setFeature('challenge', true); setFeature('friends', true); save(); await refresh();
}
// Выйти: сначала сервер подтверждает удаление, и только потом группа забывается здесь.
export async function leaveGroup(all = false) {
  const st = group(); if (!st) return;
  try { await api(st, all ? '/g/delete' : '/g/leave'); } catch (e) { if (e.code !== 'gone') throw e; }
  put(null);
}
export async function newInvite() { const st = group(), inv = randomHex(32), r = await api(st, '/g/invite', { invite: inv }); patch(st, { inv, until: r.until }); }
export async function decide(id, yes) { const st = group(); await api(st, yes ? '/g/ok' : '/g/kick', { id }); await refresh(); }

// Отправить свои цифры, если они изменились. Считается только та конфигурация, с которой вошли в группу.
async function publish(st) {
  if (S.cfg.meta.id !== st.cfg && S.root.list.some(c => c.id === st.cfg)) return;
  const b = await blobOf(st); if (b.sent === st.sent) return;
  await api(st, '/g/put', { blob: b.blob }); patch(st, { sent: b.sent });
}
let busy = null;
export const refresh = () => (busy = busy || doRefresh().finally(() => { busy = null; }));
async function doRefresh() {
  const st = group(); if (!st || !isOn('friends')) return;
  try {
    await publish(st);
    const r = await api(st, '/g/list'), K = await deriveGroup(st.g), list = [];
    for (const m of r.members || []) { let d = null; try { d = cleanData(await unseal(K, m.id, m.blob)); } catch (e) { /* запись не читается */ } list.push({ id: m.id, me: m.id === st.mid, owner: !!m.owner, ok: !!m.ok, ...(d || { n: 'Участник', p: null, s: 0, d: '' }) }); }
    const fresh_ = list.filter(m => !m.ok && !(st.seen || []).includes(m.id));
    if (st.wait && !r.wait) toast('Вас приняли в челлендж', 'ok');
    fresh_.forEach(m => toast(`${m.n} просит войти в челлендж: «Сезон» → «Друзья»`));
    patch(st, { wait: !!r.wait, owner: !!r.owner, list, last: Date.now(), err: '', until: r.owner ? r.until : 0, seen: list.filter(m => !m.ok).map(m => m.id), ...(r.owner ? {} : { inv: '' }) });
  } catch (e) { patch(st, { err: e.message, gone: e.code === 'gone' }); }
}

/* ---------- карточка в «Сезоне» ---------- */
const srvDefault = () => { for (const [k, f] of [['wa3:push', 'url'], ['wa3:sync', 'server']]) try { const v = JSON.parse(localStorage.getItem(k)); if (v && v[f]) return v[f]; } catch (e) { /* нет */ } return ''; };
const short = k => fmt(parseKey(k), { day: 'numeric', month: 'short' });
const PRIV = 'Друзья видят только имя, процент дня и серию. Названия дел, привычки и дневник не отправляются.';
const nameIn = () => `<label class="fl" for="fr-name">Ваше имя для друзей</label><input class="in" id="fr-name" maxlength="24" autocomplete="off" value="${esc(S.cfg.profile.name || '')}">`;
export function friendsCard() {
  if (!isOn('friends')) return '';
  const st = group(), H = '<div class="card" id="friends"><div class="card-h"><h2>Друзья</h2>';
  if (!st) return H + `</div><div class="mu sm">Челлендж на двоих и больше, до 10 человек. ${PRIV}</div>
    <div class="acts"><button class="btn" data-a="fr-new">${ic('plus')} Создать группу</button><button class="btn ghost" data-a="fr-have">У меня есть ссылка</button></div></div>`;
  const T = key(today()), M = (st.list || []).filter(m => m.ok), W = (st.list || []).filter(m => !m.ok), err = st.err ? `<div class="mu xs" style="margin-top:8px">${esc(st.err)}</div>` : '';
  const out = `<button class="btn sm ghost" data-a="fr-leave">Выйти и удалить мои данные</button>`;
  if (st.gone) return H + `</div><div class="sm">${esc(ERR.gone)}</div><div class="acts"><button class="btn" data-a="fr-forget">Понятно</button></div></div>`;
  if (st.wait) return H + `</div><div class="sm">Заявка отправлена. Когда друг её подтвердит, здесь появятся участники.</div>${err}<div class="row wrap uacts"><button class="btn sm" data-a="fr-now">${ic('sync')} Проверить</button>${out}</div></div>`;
  // Сегодняшние цифры — выше; у кого данные за прошлый день, это подписано.
  const live = m => (m.d >= T ? 1 : 0), L = [...M].sort((a, b) => live(b) - live(a) || (b.p ?? -1) - (a.p ?? -1) || b.s - a.s);
  const row = m => `<div class="habit"><div class="grow"><div>${esc(m.n)}${m.me ? ' <span class="tag ok">это вы</span>' : ''}</div><div class="mu xs">серия ${m.s} ${plural(m.s, 'день', 'дня', 'дней')}${m.d && m.d < T ? ' · данные за ' + esc(short(m.d)) : ''}</div></div><b>${m.p === null ? '—' : m.p + '%'}</b>${st.owner && !m.me ? `<button class="ib" data-a="fr-kick" data-v="${esc(m.id)}" data-n="${esc(m.n)}" aria-label="Исключить: ${esc(m.n)}">${ic('x')}</button>` : ''}</div>`;
  const ask = W.map(m => `<div class="habit"><div class="grow"><b>${esc(m.n)}</b> просит войти</div><button class="btn sm" data-a="fr-ok" data-v="${esc(m.id)}">${ic('check')} Принять</button><button class="btn sm ghost" data-a="fr-no" data-v="${esc(m.id)}">Отклонить</button></div>`).join('');
  const alive = st.inv && st.until > Date.now();
  const inv = !st.owner ? '' : `<div class="prev-sec"><b>Приглашение</b><div class="mu xs" style="margin:4px 0 8px">${alive ? `Ссылка действует до ${esc(fmt(new Date(st.until), { day: 'numeric', month: 'long' }))}. Войти по ней можно только после вашего подтверждения.` : 'Действующей ссылки нет.'}</div>
    <div class="row wrap">${alive ? `<button class="btn sm" data-a="fr-share">${ic('upload')} Отправить ссылку</button>` : ''}<button class="btn sm ghost" data-a="fr-invite">${alive ? 'Сменить ссылку' : 'Создать ссылку'}</button></div></div>`;
  return H + `<button class="ib" data-a="fr-now" aria-label="Обновить">${ic('sync')}</button></div>${ask}${L.map(row).join('')}${err}${inv}<div class="mu xs" style="margin-top:10px">${PRIV} Ваши цифры отправляет это устройство.</div><div class="row wrap uacts">${out}${st.owner && M.length > 1 ? '<button class="btn sm ghost" data-a="fr-delete">Удалить группу для всех</button>' : ''}</div></div>`;
}
const top = t => `<div class="card-h"><h2>${t}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>`;
const errB = '<div id="fr-err" class="sm" role="alert" style="margin-top:8px"></div>';
export function joinDialog(link = '') {
  const p = parseLink(link), st = group();
  if (st) { toast('Вы уже в группе. Чтобы войти в другую, сначала выйдите: «Сезон» → «Друзья».'); return; }
  // На iPhone ссылка открывается в Safari, а у приложения с экрана «Домой» данные свои.
  const safari = p && /iPhone|iPad/.test(navigator.userAgent || '') && !navigator.standalone;
  openModal(`${top('Челлендж с друзьями')}<div class="mu sm">${PRIV}</div>
    ${safari ? `<div class="banner" style="margin-top:10px"><div class="grow">Если WINTER ARC стоит на экране «Домой», скопируйте ссылку, откройте приложение там и вставьте её: «Сезон» → «Друзья» → «У меня есть ссылка».</div><button class="btn sm" data-a="fr-copy">Скопировать</button></div>` : ''}
    <label class="fl" for="fr-link">Ссылка-приглашение</label><input class="in" id="fr-link" value="${esc(link)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://…#join=…">
    ${nameIn()}${p ? `<div class="mu xs" style="margin-top:6px">Сервер группы: ${esc(new URL(p.server).host)}</div>` : ''}${errB}<div class="acts"><button class="btn p" data-a="fr-join">${ic('check')} Попросить войти</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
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
  'fr-new': () => openModal(`${top('Новая группа')}<div class="mu sm">${PRIV}</div>${nameIn()}<label class="fl" for="fr-srv">Адрес сервера</label><input class="in" id="fr-srv" value="${esc(srvDefault())}" placeholder="https://…workers.dev" inputmode="url" autocomplete="off"><div class="mu xs" style="margin-top:4px">Тот же сервер, что для push и синхронизации. Его адрес будет в ссылке, которую получат друзья.</div>${errB}<div class="acts"><button class="btn p" data-a="fr-create">${ic('check')} Создать</button><button class="btn ghost" data-a="close">Отмена</button></div>`),
  'fr-have': () => joinDialog(),
  'fr-create': el => run(el, async () => { await createGroup(val('#fr-srv'), val('#fr-name')); closeModal(); }, 'Группа создана. Отправьте друзьям ссылку.'),
  'fr-join': el => run(el, async () => { await joinGroup(val('#fr-link'), val('#fr-name')); closeModal(); UI.tab = 'season'; }, 'Заявка отправлена'),
  'fr-copy': () => copy(val('#fr-link')),
  'fr-share': () => { const url = linkOf(group()); if (navigator.share) navigator.share({ title: 'WINTER ARC', text: 'Присоединяйся к моему челленджу', url }).catch(e => { if (e.name !== 'AbortError') copy(url); }); else copy(url); },
  'fr-invite': el => { if (linkOf(group()) && !window.confirm('Старая ссылка перестанет работать. Создать новую?')) return; return run(el, newInvite, 'Новая ссылка готова'); },
  'fr-ok': el => run(el, () => decide(el.dataset.v, true), 'Принято'),
  'fr-no': el => run(el, () => decide(el.dataset.v, false), 'Отклонено'),
  'fr-kick': el => { if (window.confirm(`Исключить «${el.dataset.n}»? Данные этого участника удалятся, старая ссылка перестанет работать.`)) return run(el, () => decide(el.dataset.v, false), 'Участник исключён'); },
  'fr-leave': el => { if (window.confirm('Выйти из группы и удалить ваши данные с сервера?')) return run(el, () => leaveGroup(), 'Вы вышли, данные удалены с сервера'); },
  'fr-delete': el => { if (window.confirm('Удалить группу для всех участников?')) return run(el, () => leaveGroup(true), 'Группа удалена'); },
  'fr-forget': () => { put(null); UI.render(); },
  'fr-now': el => run(el, refresh)
});

/* ---------- когда обновлять ---------- */
let timer = 0;
const soon = ms => { if (!group()) return; clearTimeout(timer); timer = setTimeout(() => refresh().then(() => { if (UI.tab === 'season') again(); }), ms); };
function openLink() {
  if (!/^#join=/.test(location.hash || '')) return;
  const link = location.href; history.replaceState(null, '', location.pathname + location.search); // секрет не остаётся в адресе
  if (parseLink(link)) joinDialog(link); else toast('Ссылка-приглашение неполная. Попросите прислать её ещё раз.', 'bad');
}
export function initFriends() {
  onChange(kind => { if (kind === 'save') soon(4000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
  window.addEventListener('online', () => soon(500)); window.addEventListener('hashchange', openLink);
  setInterval(() => { if (document.visibilityState === 'visible' && UI.tab === 'season') soon(0); }, 60e3);
  soon(1500); openLink();
}
