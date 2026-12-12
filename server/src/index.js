// Push-сервер WINTER ARC для Cloudflare Workers (бесплатный тариф).
// Приложение присылает сюда подписку браузера и список ближайших напоминаний (моменты в UTC, мс),
// а сервер раз в минуту (Cron Trigger) отправляет наступившие напоминания как push-уведомления —
// они приходят и при закрытом браузере. Хранилище — Cloudflare D1 (SQLite), схема в schema.sql.
//
// Переменные окружения (wrangler secret put …): VAPID_PUBLIC, VAPID_PRIVATE (JWK), VAPID_SUBJECT (mailto:…).
// Необязательно: ALLOWED_ORIGIN — адрес приложения (например https://user.github.io), чтобы принимать запросы только с него.
import { sendPush } from './webpush.js';

const GRACE = 2 * 3600e3;          // старше — уже не отправляем
const MAX_REM = 600;               // напоминаний на устройство за один раз
const isDevice = v => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const str = (v, n) => String(v ?? '').slice(0, n);

function cors(env, req) {
  const o = req.headers.get('Origin') || '', allow = env.ALLOWED_ORIGIN || '*';
  return { 'Access-Control-Allow-Origin': allow === '*' ? '*' : (o === allow ? o : allow), 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
const json = (o, status, h) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });

function validSub(s) {
  if (!s || typeof s !== 'object' || !s.keys) return null;
  let u; try { u = new URL(s.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:') return null;
  if (typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string' || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return null;
  return { endpoint: str(s.endpoint, 1000), keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}
const cleanRem = r => (r && typeof r.id === 'string' && Number.isFinite(r.at)) ? { id: str(r.id, 200), at: Math.round(r.at), title: str(r.title, 200), body: str(r.body, 300) } : null;

async function handle(req, env) {
  const h = cors(env, req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (env.ALLOWED_ORIGIN && env.ALLOWED_ORIGIN !== '*' && req.headers.get('Origin') && req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json({ error: 'origin' }, 403, h);
  const { pathname } = new URL(req.url), now = Date.now();
  if (req.method === 'GET' && pathname === '/vapid') return json({ key: env.VAPID_PUBLIC || '' }, 200, h);
  if (req.method === 'GET' && pathname === '/') return json({ ok: true, service: 'winter-arc-push' }, 200, h);

  let b = {}; if (req.method !== 'GET') { try { b = await req.json(); } catch (e) { return json({ error: 'json' }, 400, h); } }
  if (!isDevice(b.device)) return json({ error: 'device' }, 400, h);
  const db = env.DB;

  // Полная синхронизация: подписка + все будущие напоминания устройства (отложенные на сервере сохраняются).
  if (req.method === 'PUT' && pathname === '/sync') {
    const sub = validSub(b.sub); if (!sub) return json({ error: 'subscription' }, 400, h);
    if (!Array.isArray(b.reminders) || b.reminders.length > MAX_REM) return json({ error: 'reminders' }, 400, h);
    const list = b.reminders.map(cleanRem).filter(r => r && r.at > now - 60e3);
    const st = [
      db.prepare('INSERT INTO devices (id, sub, server, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET sub = ?2, server = ?3, updated = ?4').bind(b.device, JSON.stringify(sub), str(b.server, 300), now),
      db.prepare('DELETE FROM reminders WHERE device = ?1 AND snooze = 0').bind(b.device),
      ...list.map(r => db.prepare('INSERT INTO reminders (device, rid, at, title, body, snooze) VALUES (?1, ?2, ?3, ?4, ?5, 0) ON CONFLICT(device, rid) DO UPDATE SET at = ?3, title = ?4, body = ?5, snooze = 0').bind(b.device, r.id, r.at, r.title, r.body))
    ];
    for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
    return json({ ok: true, count: list.length }, 200, h);
  }
  // «Отложить» из уведомления, когда приложение закрыто.
  if (req.method === 'POST' && pathname === '/snooze') {
    const r = cleanRem(b); if (!r || r.at > now + 864e5) return json({ error: 'reminder' }, 400, h);
    const dev = await db.prepare('SELECT id FROM devices WHERE id = ?1').bind(b.device).first();
    if (!dev) return json({ error: 'unknown device' }, 404, h);
    await db.prepare('INSERT INTO reminders (device, rid, at, title, body, snooze) VALUES (?1, ?2, ?3, ?4, ?5, 1) ON CONFLICT(device, rid) DO UPDATE SET at = ?3, title = ?4, body = ?5, snooze = 1').bind(b.device, r.id, r.at, r.title, r.body).run();
    return json({ ok: true }, 200, h);
  }
  // Напоминание выключили в приложении — не присылать его повторно.
  if (req.method === 'POST' && pathname === '/done') {
    await db.prepare('DELETE FROM reminders WHERE device = ?1 AND rid = ?2').bind(b.device, str(b.id, 200)).run();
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
  const { results } = await db.prepare('SELECT r.device, r.rid, r.at, r.title, r.body, d.sub, d.server FROM reminders r JOIN devices d ON d.id = r.device WHERE r.at <= ?1 ORDER BY r.at LIMIT 500').bind(now + 5e3).all();
  const out = { sent: 0, dropped: 0, gone: 0, retry: 0 };
  const del = r => db.prepare('DELETE FROM reminders WHERE device = ?1 AND rid = ?2').bind(r.device, r.rid).run();
  for (const r of results) {
    if (r.at < now - GRACE) { await del(r); out.dropped++; continue; }
    let status = 0;
    try {
      const payload = JSON.stringify({ id: r.rid, title: r.title, body: r.body, device: r.device, server: r.server || '' });
      status = await sendPush(JSON.parse(r.sub), payload, vapid, { fetchFn });
    } catch (e) { status = 0; }
    if (status === 404 || status === 410) { // подписка больше не действует
      await db.batch([db.prepare('DELETE FROM reminders WHERE device = ?1').bind(r.device), db.prepare('DELETE FROM devices WHERE id = ?1').bind(r.device)]); out.gone++;
    } else if (status === 429 || status >= 500 || status === 0) out.retry++; // попробуем через минуту
    else { await del(r); if (status >= 200 && status < 300) out.sent++; else out.dropped++; }
  }
  return out;
}

export default {
  fetch: (req, env) => handle(req, env).catch(e => json({ error: 'server', message: String(e && e.message || e) }, 500, cors(env, req))),
  scheduled: (event, env, ctx) => ctx.waitUntil(dispatch(env))
};
