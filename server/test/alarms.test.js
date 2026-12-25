// Будильники iPhone по расписанию (автоматизация «Команд» в 6, 12 и 18 часов): команда сама забирает список
// с сервера — GET /alarms?d=устройство&k=ключ. Строки «ЧЧ:ММ|❄ Название» на ближайшие 24 часа, время — местное.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeD1 } from './d1mock.js';
import { fakeBrowser } from './helpers.js';

const DEV = 'b'.repeat(32), KEY = 'c'.repeat(32);
const env = () => ({ DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' });
const call = (E, method, path, body) => worker.fetch(new Request('https://push.test' + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), E);
const hm = (at, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
const day = (at, tz) => new Intl.DateTimeFormat('ru-RU', { timeZone: tz, day: 'numeric', month: 'short' }).format(at);
const ymd = (at, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(at);

async function synced(reminders, extra = {}) {
  const E = env();
  const r = await call(E, 'PUT', '/sync', { device: DEV, sub: fakeBrowser().sub, akey: KEY, tz: 'Europe/Kyiv', reminders, ...extra });
  assert.equal(r.status, 200);
  return E;
}

test('ближайшие 24 часа, местное время, метка ❄; прошедшее, дальше суток и проверка push не попадают', async () => {
  const now = Date.now(), m = 60e3;
  const E = await synced([
    { id: 'sched:s1@x-10', at: now + 30 * m, title: 'Через 10 минут: Тренировка', body: '' },
    { id: 'task:t1@x-0', at: now + 20 * 60 * m, title: 'Сейчас: Отчёт | важно', body: '' },
    { id: 'far', at: now + 25 * 60 * m, title: 'Через 1 час: Далеко', body: '' },
    { id: 'test:push', at: now + 5 * m, title: 'Проверка push WINTER ARC', body: '' }]);
  const r = await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/plain/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const t1 = now + 30 * m, t2 = now + 20 * 60 * m, tz = 'Europe/Kyiv';
  const tail = at => ymd(at, tz) === ymd(now, tz) ? '' : ' · ' + day(at, tz);
  assert.equal(await r.text(), [`${hm(t1, tz)}|❄ Через 10 минут: Тренировка${tail(t1)}`, `${hm(t2, tz)}|❄ Сейчас: Отчёт важно${tail(t2)}`].join('\n'));
});

test('без ключа, с чужим ключом или для неизвестного устройства — отказ, названия не видны', async () => {
  const E = await synced([{ id: 'a', at: Date.now() + 60e3, title: 'Секретное дело', body: '' }]);
  for (const q of [`d=${DEV}`, `d=${DEV}&k=${'d'.repeat(32)}`, `d=${'e'.repeat(32)}&k=${KEY}`, `d=zzz&k=${KEY}`]) {
    const r = await call(E, 'GET', '/alarms?' + q);
    assert.equal(r.status, 403, q); assert.doesNotMatch(await r.text(), /Секретное/);
  }
  assert.doesNotMatch(JSON.stringify(E.DB.raw.prepare('SELECT * FROM devices').all()), new RegExp(KEY), 'ключ хранится только как хэш');
});

test('сделанное снято (/done или новая синхронизация без него) — будильника больше нет; пустой список — строка «-»', async () => {
  const now = Date.now();
  const E = await synced([{ id: 'a', at: now + 60e3, title: 'Сейчас: A', body: '' }, { id: 'b', at: now + 120e3, title: 'Сейчас: B', body: '' }]);
  await call(E, 'POST', '/done', { device: DEV, id: 'a' });
  assert.match(await (await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).text(), /^\d\d:\d\d\|❄ Сейчас: B$/);
  await call(E, 'PUT', '/sync', { device: DEV, sub: fakeBrowser().sub, akey: KEY, tz: 'Europe/Kyiv', reminders: [] });
  assert.equal(await (await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).text(), '-', 'команда удалит старые будильники и не создаст новых');
});

test('неизвестный часовой пояс — UTC; синхронизация без ключа (старое приложение) прежний ключ не стирает', async () => {
  const now = Date.now(), at = now + 3600e3;
  const E = await synced([{ id: 'a', at, title: 'Сейчас: A', body: '' }], { tz: 'Mars/Olympus' });
  assert.match(await (await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).text(), new RegExp('^' + hm(at, 'UTC')));
  await call(E, 'PUT', '/sync', { device: DEV, sub: fakeBrowser().sub, reminders: [{ id: 'a', at, title: 'Сейчас: A', body: '' }] });
  assert.equal((await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).status, 200);
});

test('сервер со старой базой (без столбцов ключа и пояса) обновляет её сам', async () => {
  const E = { ...env(), DB: makeD1('CREATE TABLE devices (id TEXT PRIMARY KEY, sub TEXT NOT NULL, server TEXT, updated INTEGER); CREATE TABLE reminders (device TEXT NOT NULL, rid TEXT NOT NULL, at INTEGER NOT NULL, title TEXT, body TEXT, snooze INTEGER DEFAULT 0, PRIMARY KEY (device, rid));') };
  const r = await call(E, 'PUT', '/sync', { device: DEV, sub: fakeBrowser().sub, akey: KEY, tz: 'Europe/Kyiv', reminders: [{ id: 'a', at: Date.now() + 60e3, title: 'Сейчас: A', body: '' }] });
  assert.equal(r.status, 200);
  assert.equal((await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).status, 200);
});

test('сменили ссылку в приложении: новый ключ работает, старая ссылка — отказ', async () => {
  const E = await synced([{ id: 'a', at: Date.now() + 60e3, title: 'Сейчас: A', body: '' }]), K2 = 'f'.repeat(32);
  await call(E, 'PUT', '/sync', { device: DEV, sub: fakeBrowser().sub, akey: K2, tz: 'Europe/Kyiv', reminders: [{ id: 'a', at: Date.now() + 60e3, title: 'Сейчас: A', body: '' }] });
  assert.equal((await call(E, 'GET', `/alarms?d=${DEV}&k=${KEY}`)).status, 403);
  const r = await call(E, 'GET', `/alarms?d=${DEV}&k=${K2}`); assert.equal(r.status, 200); assert.match(await r.text(), /❄ Сейчас: A/);
});
