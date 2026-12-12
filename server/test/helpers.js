import { createECDH, randomBytes } from 'node:crypto';
import ece from 'http_ece';
import { b64u } from '../src/webpush.js';

// Подписка, как её выдал бы браузер: ключ ECDH P-256 и секрет auth.
export function fakeBrowser() {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, sub: { endpoint: 'https://push.example.com/send/abc', keys: { p256dh: b64u.enc(ecdh.getPublicKey()), auth: b64u.enc(auth) } } };
}
export const decrypt = (br, body) => ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: br.ecdh, authSecret: br.auth }).toString('utf8');

