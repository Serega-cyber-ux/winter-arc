import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { dispatch } from '../src/index.js';
import { generateVapid } from '../src/webpush.js';
import { makeD1 } from './d1mock.js';
import { fakeBrowser, decrypt } from './helpers.js';

const DEV = 'a'.repeat(32);
async function setup(extra = {}) {
  const v = await generateVapid();
  return { DB: makeD1(), VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateJwk, VAPID_SUBJECT: 'mailto:t@example.com', ...extra };
}
const call = (env, method, path, body, origin) => worker.fetch(new Request('https://push.test' + path, { method, headers: { 'content-type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
// Поддельный push-сервис: запоминает запросы и отвечает заданным статусом.
const pushService = (status = 201) => { const got = []; const fn = async (url, init) => { got.push({ url, init }); return new Response(null, { status }); }; fn.got = got; return fn; };

test('GET /vapid отдаёт публичный ключ, CORS разрешён', async () => {
  const env = await setup();
  const r = await call(env, 'GET', '/vapid');
  assert.equal(r.status, 200); assert.equal((await r.json()).key, env.VAPID_PUBLIC);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal((await call(env, 'OPTIONS', '/sync')).status, 204);
});

test('sync → наступило время → уходит зашифрованный push, который браузер расшифрует', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  const r = await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, server: 'https://push.test', reminders: [
    { id: 'a', at: now + 60e3, title: 'Тренировка', body: '19:00' }, { id: 'old', at: now - 3600e3, title: 'прошлое', body: '' }] });
  assert.equal(r.status, 200); assert.equal((await r.json()).count, 1); // прошедшие не сохраняются
  const ps = pushService();
  assert.deepEqual(await dispatch(env, now, ps), { sent: 0, dropped: 0, gone: 0, retry: 0 }); // ещё рано
  assert.deepEqual(await dispatch(env, now + 60e3, ps), { sent: 1, dropped: 0, gone: 0, retry: 0 });
  assert.equal(ps.got.length, 1);
  const req = ps.got[0];
  assert.equal(req.url, br.sub.endpoint);
  assert.equal(req.init.headers['Content-Encoding'], 'aes128gcm');
  assert.match(req.init.headers.Authorization, /^vapid t=.+, k=/);
  const msg = JSON.parse(decrypt(br, req.init.body));
  assert.deepEqual(msg, { id: 'a', title: 'Тренировка', body: '19:00', device: DEV, server: 'https://push.test' });
  assert.deepEqual(await dispatch(env, now + 120e3, ps), { sent: 0, dropped: 0, gone: 0, retry: 0 }); // второй раз не шлём
});

test('повторная синхронизация заменяет список, но сохраняет отложенные из уведомления', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now + 60e3, title: 'A', body: '' }] });
  assert.equal((await call(env, 'POST', '/snooze', { device: DEV, id: 's', at: now + 600e3, title: 'Отложено', body: '' })).status, 200);
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'b', at: now + 120e3, title: 'B', body: '' }] });
  const rows = env.DB.raw.prepare('SELECT rid, snooze FROM reminders ORDER BY rid').all().map(r => [r.rid, r.snooze]);
  assert.deepEqual(rows, [['b', 0], ['s', 1]]);
});

test('/done удаляет напоминание, /device — всё устройство', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now + 60e3, title: 'A', body: '' }, { id: 'b', at: now + 60e3, title: 'B', body: '' }] });
  await call(env, 'POST', '/done', { device: DEV, id: 'a' });
  assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM reminders').get().n, 1);
  await call(env, 'DELETE', '/device', { device: DEV });
  assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM reminders').get().n, 0);
  assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM devices').get().n, 0);
});

test('подписка больше не действует (410) — устройство удаляется', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '' }] });
  assert.equal((await dispatch(env, now, pushService(410))).gone, 1);
  assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM devices').get().n, 0);
});

test('ошибка push-сервиса (503) — повтор через минуту; слишком старое — выбрасывается', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '' }] });
  assert.equal((await dispatch(env, now, pushService(503))).retry, 1);
  assert.equal((await dispatch(env, now + 60e3, pushService(201))).sent, 1);
  await call(env, 'POST', '/snooze', { device: DEV, id: 'z', at: now + 60e3, title: 'Z', body: '' });
  assert.equal((await dispatch(env, now + 3 * 3600e3, pushService(201))).dropped, 1);
});

test('проверка входных данных', async () => {
  const env = await setup(), br = fakeBrowser();
  assert.equal((await call(env, 'PUT', '/sync', { device: 'bad', sub: br.sub, reminders: [] })).status, 400);
  assert.equal((await call(env, 'PUT', '/sync', { device: DEV, sub: { ...br.sub, endpoint: 'http://insecure' }, reminders: [] })).status, 400);
  assert.equal((await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: new Array(601).fill({ id: 'x', at: 1 }) })).status, 400);
  assert.equal((await call(env, 'POST', '/snooze', { device: 'b'.repeat(32), id: 'x', at: Date.now() + 1e3 })).status, 404);
  assert.equal((await call(env, 'GET', '/nothing')).status, 400);
});

test('ALLOWED_ORIGIN: чужой сайт получает 403', async () => {
  const env = await setup({ ALLOWED_ORIGIN: 'https://me.github.io' }), br = fakeBrowser();
  assert.equal((await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [] }, 'https://evil.example')).status, 403);
  const ok = await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [] }, 'https://me.github.io');
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://me.github.io');
});

test('/health показывает проблемы настройки', async () => {
  const good = await setup();
  assert.deepEqual(await (await call(good, 'GET', '/health')).json(), { ok: true, subject: 'mailto:t@example.com', problems: [] });
  const bad = await setup({ VAPID_PRIVATE: '{oops', VAPID_SUBJECT: '' });
  const r = await (await call(bad, 'GET', '/health')).json();
  assert.equal(r.ok, false); assert.equal(r.problems.length, 2);
});

test('/status: ожидающие напоминания и результат последней отправки (в т.ч. отказ Apple)', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '' }, { id: 'b', at: now + 600e3, title: 'B', body: '' }] });
  let st = await (await call(env, 'GET', '/status?device=' + DEV)).json();
  assert.equal(st.known, true); assert.equal(st.pending, 2); assert.equal(st.last, null);
  const apple = async () => new Response('{"reason":"BadJwtToken"}', { status: 403 });
  assert.equal((await dispatch(env, now, apple)).dropped, 1);
  st = await (await call(env, 'GET', '/status?device=' + DEV)).json();
  assert.equal(st.pending, 1); assert.equal(st.last.status, 403); assert.match(st.last.info, /BadJwtToken/); assert.equal(st.last.rid, 'a');
  assert.equal((await call(env, 'GET', '/status?device=bad')).status, 400);
  assert.equal((await (await call(env, 'GET', '/status?device=' + 'c'.repeat(32))).json()).known, false);
});

test('ошибка на сервере (испорченный ключ) попадает в журнал и повторяется', async () => {
  const env = await setup({ VAPID_PRIVATE: '{oops' }), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '' }] });
  assert.equal((await dispatch(env, now, pushService())).retry, 1);
  const st = await (await call(env, 'GET', '/status?device=' + DEV)).json();
  assert.equal(st.last.status, 0); assert.match(st.last.info, /Ошибка на сервере/);
});

test('повтор: уведомление приходит снова, пока не отреагируют; реакция останавливает повторы', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, server: 'https://push.test', reminders: [{ id: 'r', at: now, title: 'Тренировка', body: '19:00', rep: { every: 5, times: 2 } }] });
  let ps = pushService();
  assert.equal((await dispatch(env, now, ps)).sent, 1);
  assert.equal(JSON.parse(decrypt(br, new Uint8Array(await new Response(ps.got[0].init.body).arrayBuffer()))).body, '19:00');
  // Синхронизация без этого напоминания (оно в прошлом) не останавливает повтор.
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [] });
  assert.equal((await dispatch(env, now + 4 * 60e3, pushService())).sent, 0);
  ps = pushService();
  assert.equal((await dispatch(env, now + 5 * 60e3, ps)).sent, 1);
  assert.equal(JSON.parse(decrypt(br, new Uint8Array(await new Response(ps.got[0].init.body).arrayBuffer()))).body, '19:00 · повтор 1');
  assert.equal((await dispatch(env, now + 10 * 60e3, pushService())).sent, 1);  // повтор 2 — последний
  assert.equal((await dispatch(env, now + 15 * 60e3, pushService())).sent, 0);
  // С реакцией: после /done повторов нет.
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 's', at: now + 20 * 60e3, title: 'X', body: '', rep: { every: 5, times: 3 } }] });
  assert.equal((await dispatch(env, now + 20 * 60e3, pushService())).sent, 1);
  await call(env, 'POST', '/done', { device: DEV, id: 's' });
  assert.equal((await dispatch(env, now + 25 * 60e3, pushService())).sent, 0);
});

test('без rep уведомление отправляется один раз; неверные rep обрезаются', async () => {
  const env = await setup(), br = fakeBrowser(), now = Date.now();
  await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '' }, { id: 'b', at: now, title: 'B', body: '', rep: { every: 999, times: 99 } }] });
  const row = env.DB.raw.prepare('SELECT every, "left" AS l FROM reminders WHERE rid = ?').get('b');
  assert.deepEqual({ ...row }, { every: 60, l: 10 });
  assert.equal((await dispatch(env, now, pushService())).sent, 2);
  assert.equal(env.DB.raw.prepare('SELECT count(*) AS n FROM reminders').get().n, 1);
});

test('сервер со старой базой (без столбцов повтора) обновляет её сам', async () => {
  const old = `CREATE TABLE devices (id TEXT PRIMARY KEY, sub TEXT NOT NULL, server TEXT, updated INTEGER);
    CREATE TABLE reminders (device TEXT NOT NULL, rid TEXT NOT NULL, at INTEGER NOT NULL, title TEXT, body TEXT, snooze INTEGER DEFAULT 0, PRIMARY KEY (device, rid));`;
  const v = await generateVapid(), env = { DB: makeD1(old), VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateJwk, VAPID_SUBJECT: 'mailto:t@example.com' };
  const br = fakeBrowser(), now = Date.now();
  assert.equal((await call(env, 'PUT', '/sync', { device: DEV, sub: br.sub, reminders: [{ id: 'a', at: now, title: 'A', body: '', rep: { every: 5, times: 1 } }] })).status, 200);
  assert.equal((await dispatch(env, now, pushService())).repeat, 1);
  assert.equal((await dispatch(env, now + 5 * 60e3, pushService())).sent, 1);
});
