import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { fakeBrowser, decrypt } from './helpers.js';
import { encrypt, vapidAuth, generateVapid, b64u } from '../src/webpush.js';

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
  assert.equal(payload.exp, Date.UTC(2027, 0, 1) / 1000 + 12 * 3600);
  const pub = await crypto.subtle.importKey('raw', b64u.dec(v.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64u.dec(m[3]), new TextEncoder().encode(m[1] + '.' + m[2]));
  assert.equal(ok, true);
  assert.equal(b64u.dec(m[3]).length, 64); // r||s, как требует JWT
});
