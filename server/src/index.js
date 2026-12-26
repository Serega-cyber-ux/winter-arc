// Push-сервер WINTER ARC для Cloudflare Workers (бесплатный тариф).
// Приложение присылает сюда подписку браузера и список ближайших напоминаний (моменты в UTC, мс),
// а сервер раз в минуту (Cron Trigger) отправляет наступившие напоминания как push-уведомления —
// они приходят и при закрытом браузере. Хранилище — Cloudflare D1 (SQLite), схема в schema.sql.
//
// Переменные окружения (wrangler secret put …): VAPID_PUBLIC, VAPID_PRIVATE (строка из npm run keys или JWK), VAPID_SUBJECT (mailto:…).
// Необязательно: ALLOWED_ORIGIN — адрес приложения (например https://user.github.io), чтобы принимать запросы только с него.
import { sendPush, checkVapid } from './webpush.js';
import { handleGroup, cleanGroups } from './group.js';
import { handleSync, spaceOf, remindAct, filterByActs } from './sync.js';

const GRACE = 2 * 3600e3;          // старше — уже не отправляем
const MAX_REM = 600;               // напоминаний на устройство за один раз
const isDevice = v => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const str = (v, n) => String(v ?? '').slice(0, n);

function cors(env, req) {
  const o = req.headers.get('Origin') || '', allow = env.ALLOWED_ORIGIN || '*';
  return { 'Access-Control-Allow-Origin': allow === '*' ? '*' : (o === allow ? o : allow), 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
// Журнал последней отправки на устройство — для диагностики («Настройки → Push» в приложении и GET /status).
// Таблица создаётся сама, отдельная команда для базы не нужна.
// Там же — новые столбцы для повторов (every — через сколько минут, left — сколько повторов осталось, n — сколько было):
// у серверов, развёрнутых раньше, они добавляются сами при первом запросе.
const journalReady = new WeakSet();
async function ensureJournal(db) {
  if (journalReady.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS delivery (device TEXT PRIMARY KEY, status INTEGER, info TEXT, at INTEGER, rid TEXT)').run();
  const { results } = await db.prepare('PRAGMA table_info(reminders)').all();
  const have = new Set((results || []).map(c => c.name));
  for (const col of ['every', 'left', 'n']) if (have.size && !have.has(col)) await db.prepare(`ALTER TABLE reminders ADD COLUMN "${col}" INTEGER DEFAULT 0`).run();
  // Будильники iPhone по расписанию (GET /alarms): хэш ключа ссылки и часовой пояс устройства.
  const dev = new Set(((await db.prepare('PRAGMA table_info(devices)').all()).results || []).map(c => c.name));
  for (const col of ['akey', 'tz', 'asum']) if (dev.size && !dev.has(col)) await db.prepare(`ALTER TABLE devices ADD COLUMN ${col} TEXT`).run();
  journalReady.add(db);
}
async function journal(db, device, status, info, rid, now) {
  try { await ensureJournal(db); await db.prepare('INSERT INTO delivery (device, status, info, at, rid) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(device) DO UPDATE SET status = ?2, info = ?3, at = ?4, rid = ?5').bind(device, status, String(info || '').slice(0, 300), now, rid).run(); } catch (e) {}
}
const isKey = v => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const sha = async v => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Подпись будильника — как в приложении: «Через 10 минут: Бег». В уведомлении заголовок — «⏰ Бег», а «через сколько»
// стоит первым в тексте. У отложенных и повторов (snooze) этот текст уже устарел — остаётся только название.
const SUMMARY = /^(morning|evening|review)@/;
function alarmTitle(r) {
  const t = String(r.title || ''), m = /^(⏰|🔥|⚠️|💪|📌|🔔) /u.exec(t); if (!m) return t;
  const name = t.slice(m[0].length); if (r.snooze) return name;
  if (m[1] === '🔥') return 'Сейчас: ' + name;
  const w = m[1] === '⏰' && /^(Через [^,·\n]+|Завтра в \d\d:\d\d)/.exec(String(r.body || ''));
  return w ? w[1].trim() + ': ' + name : name;
}
const zone = tz => { try { if (typeof tz === 'string' && tz.length < 64) { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } } catch (e) {} return 'UTC'; };
// Строки для команды iPhone «ЧЧ:ММ|❄ Название»: напоминания на ближайшие 24 часа, время — в поясе устройства.
// Будильник «Часов» ставится без даты и звонит в ближайшее такое время — поэтому не дальше суток.
// ❄ — метка будильников WINTER ARC: команда сначала удаляет их все, потом ставит заново (сделанные исчезают).
// Пустой список — строка «-»: команда удалит старые будильники и не создаст новых.
export function alarmText(rows, now, tz) {
  const t = zone(tz), hm = new Intl.DateTimeFormat('en-GB', { timeZone: t, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: t }), day = new Intl.DateTimeFormat('ru-RU', { timeZone: t, day: 'numeric', month: 'short' });
  const today = ymd.format(now), seen = new Set(), out = [];
  rows.filter(r => r.at > now && r.at <= now + 864e5 && !String(r.rid).startsWith('test:')).sort((a, b) => a.at - b.at).forEach(r => {
    const title = alarmTitle(r).replace(/\s*[|\r\n]+\s*/g, ' ').slice(0, 80);
    const line = hm.format(r.at) + '|❄ ' + title + (ymd.format(r.at) === today ? '' : ' · ' + day.format(r.at));
    if (!seen.has(line)) { seen.add(line); out.push(line); }
  });
  return out.slice(0, 40).join('\n') || '-';
}
const json = (o, status, h) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });

function validSub(s) {
  if (!s || typeof s !== 'object' || !s.keys) return null;
  let u; try { u = new URL(s.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:') return null;
  if (typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string' || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return null;
  return { endpoint: str(s.endpoint, 1000), keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}
const int = (v, lo, hi) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
// rep — повторять уведомление каждые every минут, всего times раз, пока его не откроют или не выключат.
const cleanRem = r => (r && typeof r.id === 'string' && Number.isFinite(r.at)) ? { id: str(r.id, 200), at: Math.round(r.at), title: str(r.title, 200), body: str(r.body, 300), every: r.rep ? int(r.rep.every, 1, 60) : 0, left: r.rep ? int(r.rep.times, 0, 10) : 0 } : null;

async function handle(req, env) {
  const h = cors(env, req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (env.ALLOWED_ORIGIN && env.ALLOWED_ORIGIN !== '*' && req.headers.get('Origin') && req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json({ error: 'origin' }, 403, h);
  const { pathname } = new URL(req.url), now = Date.now();
  if (req.method === 'GET' && pathname === '/vapid') return json({ key: env.VAPID_PUBLIC || '' }, 200, h);
  if (req.method === 'GET' && pathname === '/') return json({ ok: true, service: 'winter-arc-push' }, 200, h);
  // Проверка настроек сервера: откройте /health в браузере.
  if (req.method === 'GET' && pathname === '/health') {
    const v = await checkVapid(env);
    let db = true; try { await env.DB.prepare('SELECT 1 FROM devices LIMIT 1').all(); } catch (e) { db = false; v.problems.push('База не подключена или нет таблиц: выполните npm run db:init.'); }
    return json({ ok: v.ok && db, subject: v.subject, problems: v.problems }, 200, h);
  }
  // Состояние устройства: сколько напоминаний ждёт отправки и чем закончилась последняя отправка.
  if (req.method === 'GET' && pathname === '/status') {
    const device = new URL(req.url).searchParams.get('device');
    if (!isDevice(device)) return json({ error: 'device' }, 400, h);
    await ensureJournal(env.DB);
    const dev = await env.DB.prepare('SELECT updated FROM devices WHERE id = ?1').bind(device).first();
    const pend = await env.DB.prepare('SELECT count(*) AS n, min(at) AS next FROM reminders WHERE device = ?1').bind(device).first();
    const last = await env.DB.prepare('SELECT status, info, at, rid FROM delivery WHERE device = ?1').bind(device).first();
    return json({ known: !!dev, updated: dev ? dev.updated : 0, pending: pend ? pend.n : 0, next: pend && pend.next || 0, last: last || null, now }, 200, h);
  }

  // Будильники iPhone по расписанию: команда «Команд» забирает список по личной ссылке (ключ — только у владельца).
  if (req.method === 'GET' && pathname === '/alarms') {
    const q = new URL(req.url).searchParams, d = q.get('d'), k = q.get('k');
    const text = (t, st) => new Response(t, { status: st, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...h } });
    if (!isDevice(d) || !isKey(k)) return text('нет доступа', 403);
    await ensureJournal(env.DB);
    const dev = await env.DB.prepare('SELECT akey, tz, asum FROM devices WHERE id = ?1').bind(d).first();
    if (!dev || !dev.akey || dev.akey !== await sha(k)) return text('нет доступа', 403);
    const { results } = await env.DB.prepare('SELECT rid, at, title, body, snooze FROM reminders WHERE device = ?1 AND at > ?2 AND at <= ?3').bind(d, now, now + 864e5).all();
    return text(alarmText((results || []).filter(r => dev.asum !== '0' || !SUMMARY.test(r.rid)), now, dev.tz), 200);
  }

  let b = {}; if (req.method !== 'GET') { try { b = await req.json(); } catch (e) { return json({ error: 'json' }, 400, h); } }
  // Синхронизация между устройствами (зашифрованные записи) — см. sync.js.
  if (req.method === 'POST' && pathname.startsWith('/s/')) return handleSync(pathname, b, env.DB, (o, st) => json(o, st, h), now);
  // Челлендж с друзьями — см. group.js.
  if (req.method === 'POST' && pathname.startsWith('/g/')) return handleGroup(pathname, b || {}, env.DB, (o, st) => json(o, st, h), now);
  if (!isDevice(b.device)) return json({ error: 'device' }, 400, h);
  const db = env.DB;

  // Полная синхронизация: подписка + все будущие напоминания устройства (отложенные на сервере сохраняются).
  if (req.method === 'PUT' && pathname === '/sync') {
    const sub = validSub(b.sub); if (!sub) return json({ error: 'subscription' }, 400, h);
    if (!Array.isArray(b.reminders) || b.reminders.length > MAX_REM) return json({ error: 'reminders' }, 400, h);
    // Устройство в хранилище синхронизации: учесть «Сделано» и «Отложить», нажатые на других устройствах.
    const list = (await filterByActs(db, b.device, b.reminders.map(cleanRem).filter(Boolean), now)).filter(r => r.at > now - 60e3);
    await ensureJournal(db);
    const st = [
      db.prepare('INSERT INTO devices (id, sub, server, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET sub = ?2, server = ?3, updated = ?4').bind(b.device, JSON.stringify(sub), str(b.server, 300), now),
      db.prepare('DELETE FROM reminders WHERE device = ?1 AND snooze = 0').bind(b.device),
      // Уведомление, которое уже повторяется (snooze = 1), синхронизация не трогает: его остановит только реакция.
      ...list.map(r => db.prepare('INSERT INTO reminders (device, rid, at, title, body, snooze, every, "left", n) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, 0) ON CONFLICT(device, rid) DO UPDATE SET at = ?3, title = ?4, body = ?5, every = ?6, "left" = ?7, n = 0 WHERE snooze = 0').bind(b.device, r.id, r.at, r.title, r.body, r.every, r.left))
    ];
    // Ключ ссылки для будильников (хранится только хэш) и пояс устройства; старое приложение их не шлёт — не трогаем.
    if (isKey(b.akey)) st.push(db.prepare('UPDATE devices SET akey = ?2, tz = ?3, asum = ?4 WHERE id = ?1').bind(b.device, await sha(b.akey), zone(b.tz), b.alarmSum === false ? '0' : '1'));
    for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
    return json({ ok: true, count: list.length }, 200, h);
  }
  // «Отложить» из уведомления, когда приложение закрыто.
  if (req.method === 'POST' && pathname === '/snooze') {
    const r = cleanRem(b); if (!r || r.at > now + 864e5) return json({ error: 'reminder' }, 400, h);
    const dev = await db.prepare('SELECT id FROM devices WHERE id = ?1').bind(b.device).first();
    if (!dev) return json({ error: 'unknown device' }, 404, h);
    await ensureJournal(db);
    await db.prepare('INSERT INTO reminders (device, rid, at, title, body, snooze) VALUES (?1, ?2, ?3, ?4, ?5, 1) ON CONFLICT(device, rid) DO UPDATE SET at = ?3, title = ?4, body = ?5, snooze = 1, n = 0').bind(b.device, r.id, r.at, r.title, r.body).run();
    const sp = await spaceOf(db, b.device); if (sp) await remindAct(db, sp, b.device, { rid: r.id, act: 's', at: r.at, title: r.title, body: r.body }, now);
    return json({ ok: true }, 200, h);
  }
  // Напоминание выключили в приложении или отреагировали на уведомление — не присылать его повторно.
  if (req.method === 'POST' && pathname === '/done') {
    await db.prepare('DELETE FROM reminders WHERE device = ?1 AND rid = ?2').bind(b.device, str(b.id, 200)).run();
    // Устройство в хранилище синхронизации: на других устройствах это напоминание тоже больше не звонит.
    const sp = await spaceOf(db, b.device); if (sp && !String(b.id).startsWith('test:')) await remindAct(db, sp, b.device, { rid: str(b.id, 200), act: 'd' }, now);
    return json({ ok: true }, 200, h);
  }
  // Отключение push на устройстве: удалить подписку и все напоминания.
  if (req.method === 'DELETE' && pathname === '/device') {
    await db.batch([db.prepare('DELETE FROM reminders WHERE device = ?1').bind(b.device), db.prepare('DELETE FROM devices WHERE id = ?1').bind(b.device)]);
    return json({ ok: true }, 200, h);
  }
  return json({ error: 'not found' }, 404, h);
}

// Раз в минуту: отправить всё, что наступило.
export async function dispatch(env, now = Date.now(), fetchFn = fetch) {
  const db = env.DB, vapid = { publicKey: env.VAPID_PUBLIC, privateJwk: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT || 'mailto:admin@example.com' };
  await ensureJournal(db);
  const { results } = await db.prepare('SELECT r.device, r.rid, r.at, r.title, r.body, r.every, r."left" AS left, r.n, d.sub, d.server FROM reminders r JOIN devices d ON d.id = r.device WHERE r.at <= ?1 ORDER BY r.at LIMIT 500').bind(now + 5e3).all();
  const out = { sent: 0, dropped: 0, gone: 0, retry: 0 };
  const del = r => db.prepare('DELETE FROM reminders WHERE device = ?1 AND rid = ?2').bind(r.device, r.rid).run();
  for (const r of results) {
    if (r.at < now - GRACE) { await del(r); out.dropped++; continue; }
    let status = 0, info = '';
    try {
      const body = r.n ? `${r.body} · повтор ${r.n}` : r.body;
      const payload = JSON.stringify({ id: r.rid, title: r.title, body, device: r.device, server: r.server || '' });
      const res = await sendPush(JSON.parse(r.sub), payload, vapid, { fetchFn });
      status = res.status; info = res.text;
    } catch (e) { status = 0; info = 'Ошибка на сервере: ' + (e && e.message || e); }
    let host = ''; try { host = new URL(JSON.parse(r.sub).endpoint).host; } catch (e) {}
    console.log(JSON.stringify({ push: r.rid, to: host, status, info }));
    await journal(db, r.device, status, info, r.rid, now);
    if (status === 404 || status === 410) { // подписка больше не действует
      await db.batch([db.prepare('DELETE FROM reminders WHERE device = ?1').bind(r.device), db.prepare('DELETE FROM devices WHERE id = ?1').bind(r.device)]); out.gone++;
    } else if (status === 429 || status >= 500 || status === 0) out.retry++; // попробуем через минуту
    else if (status >= 200 && status < 300 && r.left > 0 && r.every > 0) {
      // Повтор: то же уведомление ещё раз через every минут (оно заменит прежнее на экране).
      await db.prepare('UPDATE reminders SET at = ?3, "left" = "left" - 1, n = n + 1, snooze = 1 WHERE device = ?1 AND rid = ?2').bind(r.device, r.rid, now + r.every * 60e3).run();
      out.sent++; out.repeat = (out.repeat || 0) + 1;
    }
    else { await del(r); if (status >= 200 && status < 300) out.sent++; else out.dropped++; }
  }
  return out;
}

export default {
  fetch: (req, env) => handle(req, env).catch(e => json({ error: 'server', message: String(e && e.message || e) }, 500, cors(env, req))),
  scheduled: (event, env, ctx) => {
    ctx.waitUntil(dispatch(env));
    // Раз в сутки (03:07 UTC) — удалить группы без активности 60 дней.
    const t = new Date((event && event.scheduledTime) || Date.now());
    if (t.getUTCHours() === 3 && t.getUTCMinutes() === 7) ctx.waitUntil(cleanGroups(env.DB, +t));
  }
};
