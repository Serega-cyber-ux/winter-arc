import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { fakeBrowser, decrypt } from './helpers.js';
import { encrypt, vapidAuth, generateVapid, b64u, normSubject, checkVapid, readPrivate } from '../src/webpush.js';

test('b64u: туда и обратно, любые длины', () => {
  for (let n = 0; n < 40; n++) { const a = randomBytes(n); assert.deepEqual(Buffer.from(b64u.dec(b64u.enc(a))), a); }
});

test('encrypt: эталонная библиотека http_ece расшифровывает наше сообщение', async () => {
  const br = fakeBrowser(), msg = JSON.stringify({ title: 'Тренировка', body: '19:00 · через 10 мин' });
  const body = await encrypt(br.sub, msg);
  assert.equal(decrypt(br, body), msg);
  // заголовок aes128gcm: salt(16) + rs=4096 + idlen=65 + ключ отправителя
  assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
  assert.equal(body[20], 65);
});

test('encrypt: каждый раз новый ключ и соль', async () => {
  const br = fakeBrowser();
  const a = await encrypt(br.sub, 'x'), b = await encrypt(br.sub, 'x');
  assert.notDeepEqual(a, b);
});

test('encrypt: неверные ключи подписки отклоняются', async () => {
  await assert.rejects(encrypt({ keys: { p256dh: 'AAAA', auth: 'AAAA' } }, 'x'));
});

test('vapidAuth: подпись ES256 проверяется публичным ключом, aud — origin push-сервиса', async () => {
  const v = await generateVapid(); v.subject = 'mailto:test@example.com';
  const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/xyz', v, Date.UTC(2027, 0, 1));
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.ok(m, h); assert.equal(m[4], v.publicKey);
  const payload = JSON.parse(new TextDecoder().decode(b64u.dec(m[2])));
  assert.equal(payload.aud, 'https://fcm.googleapis.com'); assert.equal(payload.sub, 'mailto:test@example.com');
  assert.equal(payload.exp, Date.UTC(2027, 0, 1) / 1000 + 3600);
  const pub = await crypto.subtle.importKey('raw', b64u.dec(v.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64u.dec(m[3]), new TextEncoder().encode(m[1] + '.' + m[2]));
  assert.equal(ok, true);
  assert.equal(b64u.dec(m[3]).length, 64); // r||s, как требует JWT
});

test('normSubject: просто почта и пробелы исправляются, правильное не меняется', () => {
  assert.equal(normSubject('mailto:me@gmail.com'), 'mailto:me@gmail.com');
  assert.equal(normSubject('me@gmail.com'), 'mailto:me@gmail.com');
  assert.equal(normSubject(' mailto: me@gmail.com '), 'mailto:me@gmail.com');
  assert.equal(normSubject('MAILTO:me@gmail.com'), 'mailto:me@gmail.com');
  assert.equal(normSubject('https://example.com'), 'https://example.com');
  assert.equal(normSubject(''), 'mailto:admin@example.com');
});

test('vapidAuth: в подписи sub уже исправлен', async () => {
  const v = await generateVapid(); v.subject = 'me@gmail.com';
  const h = await vapidAuth('https://web.push.apple.com/abc', v);
  const p = JSON.parse(new TextDecoder().decode(b64u.dec(h.split('.')[1])));
  assert.equal(p.sub, 'mailto:me@gmail.com'); assert.equal(p.aud, 'https://web.push.apple.com');
});

test('checkVapid: находит типичные ошибки настройки', async () => {
  const a = await generateVapid(), b = await generateVapid();
  assert.deepEqual((await checkVapid({ VAPID_PUBLIC: a.publicKey, VAPID_PRIVATE: a.privateJwk, VAPID_SUBJECT: 'mailto:me@gmail.com' })).problems, []);
  const mixed = await checkVapid({ VAPID_PUBLIC: a.publicKey, VAPID_PRIVATE: b.privateJwk, VAPID_SUBJECT: 'mailto:me@gmail.com' });
  assert.match(mixed.problems.join(' '), /не подходят друг к другу/);
  const mixedShort = await checkVapid({ VAPID_PUBLIC: a.publicKey, VAPID_PRIVATE: b.privateKey, VAPID_SUBJECT: 'mailto:me@gmail.com' });
  assert.match(mixedShort.problems.join(' '), /не подходят друг к другу/);
  const cut = await checkVapid({ VAPID_PUBLIC: a.publicKey, VAPID_PRIVATE: a.privateKey.slice(0, 20), VAPID_SUBJECT: 'x' });
  assert.match(cut.problems.join(' '), /не полностью/); assert.match(cut.problems.join(' '), /SUBJECT/);
  assert.match((await checkVapid({ VAPID_PUBLIC: a.publicKey, VAPID_SUBJECT: 'mailto:me@gmail.com' })).problems.join(' '), /не задан/);
  assert.match((await checkVapid({})).problems.join(' '), /VAPID_PUBLIC/);
});

test('readPrivate: ключ читается в любом виде, в каком его могли вставить', async () => {
  const v = await generateVapid(), j = JSON.parse(v.privateJwk);
  const forms = [
    v.privateKey, ' ' + v.privateKey + '\n', '"' + v.privateKey + '"',
    v.privateJwk, JSON.stringify(j, null, 2),
    v.privateJwk.replace(/"/g, ''),           // PowerShell съел кавычки
    v.privateJwk.replace(/"/g, '\\"'),        // кавычки экранированы
  ];
  for (const f of forms) {
    const k = readPrivate(f, v.publicKey);
    assert.ok(k, f); assert.equal(k.d, j.d); assert.equal(k.x, j.x); assert.equal(k.y, j.y);
    assert.deepEqual((await checkVapid({ VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: f, VAPID_SUBJECT: 'mailto:me@gmail.com' })).problems, [], f);
    const h = await vapidAuth('https://web.push.apple.com/x', { publicKey: v.publicKey, privateJwk: f, subject: 'mailto:me@gmail.com' });
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(h);
    const pub = await crypto.subtle.importKey('raw', b64u.dec(v.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64u.dec(m[3]), new TextEncoder().encode(m[1] + '.' + m[2])), true);
  }
  assert.equal(readPrivate('{oops', v.publicKey), null);
  assert.equal(readPrivate('', v.publicKey), null);
  assert.equal(readPrivate(j.d, ''), null);
});
