// Челлендж с друзьями на сервере: приглашение, подтверждение, права, выход и удаление, лимиты.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { cleanGroups, MAX_MEMBERS, IDLE_MS } from '../src/group.js';
import { makeD1 } from './d1mock.js';

const G = '1'.repeat(32), INV = 'e'.repeat(64), id = n => String(n).padStart(32, '0'), au = n => String(n).padStart(64, 'a');
const world = () => { const env = { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' };
  const c = async (n, path, extra = {}) => { const r = await worker.fetch(new Request('https://x.test/g/' + path, { method: 'POST', body: JSON.stringify({ group: G, member: id(n), auth: au(n), ...extra }) }), env); return { status: r.status, ...(await r.json()) }; };
  return { env, c, sql: q => env.DB.raw.prepare(q).all() }; };
const start = async () => { const w = world(); await w.c(1, 'create', { invite: INV, blob: 'b1' }); return w; };

test('войти можно только по ссылке и после подтверждения; до него не видно никого', async () => {
  const { c, sql } = await start();
  assert.equal((await c(2, 'join', { invite: 'f'.repeat(64), blob: 'b2' })).status, 403);
  assert.equal((await c(2, 'list')).status, 404);
  assert.deepEqual((({ wait, status }) => ({ wait, status }))(await c(2, 'join', { invite: INV, blob: 'b2' })), { wait: true, status: 200 });
  let l = await c(2, 'list'); assert.equal(l.wait, true); assert.equal(l.members, undefined);
  assert.equal((await c(2, 'ok', { id: id(2) })).status, 403, 'сам себя не примешь');
  await c(1, 'ok', { id: id(2) }); l = await c(2, 'list'); assert.deepEqual(l.members.map(m => m.blob), ['b1', 'b2']); assert.equal(l.owner, false); assert.equal(l.until, undefined);
  assert.equal((await c(2, 'list', { auth: au(9) })).status, 404, 'чужой пароль');
  assert.equal((await c(2, 'kick', { id: id(1) })).status, 403); assert.equal((await c(2, 'delete')).status, 403); assert.equal((await c(2, 'invite', { invite: INV })).status, 403);
  const dump = JSON.stringify(sql('SELECT * FROM grp')) + JSON.stringify(sql('SELECT * FROM grp_members')); assert.ok(!dump.includes(INV) && !dump.includes(au(1)), 'хранятся только хэши');
});
test('заявку видит только тот, кто ведёт группу', async () => {
  const { c } = await start(); await c(2, 'join', { invite: INV, blob: 'b2' }); await c(1, 'ok', { id: id(2) }); await c(3, 'join', { invite: INV, blob: 'b3' });
  assert.equal((await c(1, 'list')).members.length, 3); assert.equal((await c(2, 'list')).members.length, 2);
});
test('исключение: доступ пропадает, старая ссылка не работает, новая работает', async () => {
  const { c } = await start(); await c(2, 'join', { invite: INV, blob: 'b' }); await c(1, 'ok', { id: id(2) }); await c(1, 'kick', { id: id(2) });
  assert.equal((await c(2, 'list')).status, 404); assert.equal((await c(2, 'put', { blob: 'z' })).status, 404); assert.equal((await c(2, 'join', { invite: INV, blob: 'b' })).status, 403);
  const n = 'c'.repeat(64); await c(1, 'invite', { invite: n }); assert.equal((await c(3, 'join', { invite: n, blob: 'b' })).status, 200); assert.equal((await c(4, 'join', { invite: INV, blob: 'b' })).status, 403);
});
test('ссылка живёт 7 дней', async () => { const { c, env } = await start(); env.DB.raw.exec('UPDATE grp SET until = 1'); assert.equal((await c(2, 'join', { invite: INV, blob: 'b' })).status, 403); });
test('выход сразу удаляет запись; группу ведёт следующий, без участников она удаляется', async () => {
  const { c, sql } = await start(); await c(2, 'join', { invite: INV, blob: 'b2' }); await c(1, 'ok', { id: id(2) });
  await c(1, 'leave'); assert.deepEqual(sql('SELECT id FROM grp_members').map(r => r.id), [id(2)]); assert.equal((await c(2, 'list')).owner, true);
  assert.equal((await c(3, 'join', { invite: INV, blob: 'b' })).status, 403, 'ссылка ушедшего не действует');
  await c(2, 'leave'); assert.equal(sql('SELECT * FROM grp').length + sql('SELECT * FROM grp_members').length, 0);
});
test('не больше 10 человек, запись не больше 2 КБ, чужую группу нельзя перезаписать', async () => {
  const { c } = await start(); for (let i = 2; i <= MAX_MEMBERS; i++) assert.equal((await c(i, 'join', { invite: INV, blob: 'b' })).status, 200);
  assert.equal((await c(11, 'join', { invite: INV, blob: 'b' })).error, 'full'); assert.equal((await c(1, 'put', { blob: 'x'.repeat(2049) })).status, 400);
  assert.equal((await c(12, 'create', { invite: INV, blob: 'b' })).status, 409); assert.equal((await c(1, 'list', { group: 'нет' })).status, 400);
});
test('60 дней без активности — группа удаляется; активная остаётся', async () => {
  const { env, sql } = await start(); await cleanGroups(env.DB, Date.now() + IDLE_MS - 1e6); assert.equal(sql('SELECT * FROM grp').length, 1);
  const w = []; worker.scheduled({ scheduledTime: Date.UTC(2099, 0, 1, 3, 7) }, env, { waitUntil: p => w.push(p) }); await Promise.all(w); assert.equal(sql('SELECT * FROM grp').length + sql('SELECT * FROM grp_members').length, 0);
});
