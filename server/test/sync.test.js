// Синхронизация на сервере: доступ по паролю, конфликт версий, эпоха, история 30 дней,
// общие «Сделано» и «Отложить» для push-устройств одного хранилища.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeD1 } from './d1mock.js';
import { fakeBrowser } from './helpers.js';

const SP = '1'.repeat(32), AU = 'a'.repeat(64), A = 'a'.repeat(32), B = 'b'.repeat(32);
const env = () => ({ DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' });
const call = async (e, path, body, method = 'POST') => { const r = await worker.fetch(new Request('https://push.test' + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), e); return { status: r.status, ...(await r.json()) }; };
const s = (e, path, extra = {}) => call(e, path, { space: SP, auth: AU, ...extra });

test('хранилище: создаётся только явно; чужой пароль не подходит', async () => {
  const e = env();
  assert.equal((await s(e, '/s/open')).status, 404);
  const o = await s(e, '/s/open', { create: true }); assert.equal(o.created, true); assert.equal(o.epoch, 1);
  assert.equal((await call(e, '/s/open', { space: SP, auth: 'b'.repeat(64) })).status, 403);
  assert.equal((await call(e, '/s/pull', { space: SP, auth: 'b'.repeat(64) })).status, 403);
  const row = e.DB.raw.prepare('SELECT auth FROM sync_spaces').get();
  assert.notEqual(row.auth, AU, 'на сервере только хэш пароля');
});
test('запись принимается, только если устройство видело её последнюю версию', async () => {
  const e = env(); await s(e, '/s/open', { create: true });
  const p1 = await s(e, '/s/push', { epoch: 1, records: [{ rid: 'r1aaaaaaaa', base: 0, blob: 'v1' }] });
  assert.deepEqual(p1.applied, [{ rid: 'r1aaaaaaaa', rev: 1 }]);
  const p2 = await s(e, '/s/push', { epoch: 1, records: [{ rid: 'r1aaaaaaaa', base: 0, blob: 'v2' }] });
  assert.equal(p2.applied.length, 0); assert.deepEqual(p2.conflicts, [{ rid: 'r1aaaaaaaa', rev: 1, blob: 'v1' }]);
  const p3 = await s(e, '/s/push', { epoch: 1, records: [{ rid: 'r1aaaaaaaa', base: 1, blob: 'v3' }, { rid: 'r2aaaaaaaa', base: 0, blob: 'w' }] });
  assert.deepEqual(p3.applied.map(x => x.rev), [2, 3]);
  const pl = await s(e, '/s/pull', { since: 1 });
  assert.deepEqual(pl.records.map(r => [r.rid, r.blob]), [['r1aaaaaaaa', 'v3'], ['r2aaaaaaaa', 'w']]);
  assert.equal(pl.rev, 3); assert.equal(pl.more, false);
});
test('новая эпоха («взять с этого устройства»): старые записи удалены, запись со старой эпохой отклоняется', async () => {
  const e = env(); await s(e, '/s/open', { create: true });
  await s(e, '/s/push', { epoch: 1, records: [{ rid: 'r1aaaaaaaa', base: 0, blob: 'v1' }] });
  const r = await s(e, '/s/reset'); assert.equal(r.epoch, 2);
  assert.equal((await s(e, '/s/push', { epoch: 1, records: [{ rid: 'r9aaaaaaaa', base: 0, blob: 'x' }] })).status, 409);
  const pl = await s(e, '/s/pull', { since: 0 }); assert.equal(pl.epoch, 2); assert.equal(pl.records.length, 0);
});
test('история: хранится 30 дней', async () => {
  const e = env(); await s(e, '/s/open', { create: true });
  await s(e, '/s/history/add', { items: [{ id: 'h1aaaaaaaa', blob: 'old' }] });
  e.DB.raw.prepare('UPDATE sync_history SET at = ?').run(Date.now() - 31 * 864e5);
  await s(e, '/s/history/add', { items: [{ id: 'h2aaaaaaaa', blob: 'new' }] });
  assert.deepEqual((await s(e, '/s/history')).items.map(x => x.id), ['h2aaaaaaaa']);
});
test('«Сделано» на одном устройстве снимает напоминание на другом; повторная синхронизация его не возвращает', async () => {
  const e = env(), now = Date.now(); await s(e, '/s/open', { create: true });
  const rem = [{ id: 'event:e1@2026-01-01T10:00-10', at: now + 3600e3, title: 'Звонок', body: '10:00' }, { id: 'habit:h1@x', at: now + 7200e3, title: 'Зарядка', body: '' }];
  for (const d of [A, B]) { await call(e, '/sync', { device: d, sub: fakeBrowser().sub, reminders: rem }, 'PUT'); await s(e, '/s/device', { device: d }); }
  await call(e, '/done', { device: A, id: rem[0].id }); // из уведомления на A
  const left = d => e.DB.raw.prepare('SELECT rid, at, snooze FROM reminders WHERE device = ?').all(d).map(r => ({ ...r }));
  assert.deepEqual(left(B).map(r => r.rid), ['habit:h1@x'], 'на B снято');
  await call(e, '/sync', { device: B, sub: fakeBrowser().sub, reminders: rem }, 'PUT'); // B ещё не знает о «Сделано»
  assert.deepEqual(left(B).map(r => r.rid), ['habit:h1@x'], 'синхронизация B его не возвращает');
  // «Отложить» на A (из приложения) — на B переносится
  const at = now + 9000e3;
  await s(e, '/s/remind', { device: A, rid: 'habit:h1@x', act: 's', at, title: 'Зарядка', body: '' });
  assert.equal(left(B)[0].at, at);
  const ract = await s(e, '/s/ract'); assert.deepEqual(ract.items.map(x => [x.rid, x.act]).sort(), [['event:e1@2026-01-01T10:00-10', 'd'], ['habit:h1@x', 's']]);
});
test('устройство без хранилища работает как раньше', async () => {
  const e = env(), now = Date.now();
  await call(e, '/sync', { device: A, sub: fakeBrowser().sub, reminders: [{ id: 'x', at: now + 6e5, title: 't', body: '' }] }, 'PUT');
  assert.equal((await call(e, '/done', { device: A, id: 'x' })).ok, true);
  assert.equal(e.DB.raw.prepare('SELECT count(*) AS n FROM reminders').get().n, 0);
});
