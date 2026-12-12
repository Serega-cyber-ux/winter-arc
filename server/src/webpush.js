// Web Push без зависимостей, только WebCrypto (работает в Cloudflare Workers и в Node 20+):
// шифрование содержимого aes128gcm (RFC 8291 / RFC 8188) и подпись VAPID (RFC 8292).

const te = new TextEncoder();
export const b64u = {
  enc(buf) { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { const s = String(str).replace(/-/g, '+').replace(/_/g, '/'); const p = s + '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(p), c => c.charCodeAt(0)); }
};
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; a.forEach(x => { out.set(x, o); o += x.length; }); return out; };

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

// Шифрование сообщения для подписки браузера. opts.salt и opts.asKeys — только для тестов.
export async function encrypt(sub, payload, opts = {}) {
  const ua = b64u.dec(sub.keys.p256dh), auth = b64u.dec(sub.keys.auth);
  if (ua.length !== 65 || auth.length < 16) throw new Error('bad subscription keys');
  const as = opts.asKeys || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(te.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const data = typeof payload === 'string' ? te.encode(payload) : payload;
  const plain = cat(data, new Uint8Array([2])); // 0x02 — разделитель последней (единственной) записи
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const rs = 4096, head = new Uint8Array(21); head.set(salt, 0); new DataView(head.buffer).setUint32(16, rs); head[20] = asPub.length;
  return cat(head, asPub, ct);
}

// Подпись VAPID: JWT ES256 для origin push-сервиса браузера.
export async function vapidAuth(endpoint, vapid, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const h = b64u.enc(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64u.enc(te.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })));
  const key = await crypto.subtle.importKey('jwk', typeof vapid.privateJwk === 'string' ? JSON.parse(vapid.privateJwk) : vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(h + '.' + p));
  return `vapid t=${h}.${p}.${b64u.enc(sig)}, k=${vapid.publicKey}`;
}

// Отправка. Возвращает статус ответа push-сервиса (201 — принято, 404/410 — подписки больше нет).
export async function sendPush(sub, payload, vapid, { ttl = 3600, fetchFn = fetch } = {}) {
  const body = await encrypt(sub, payload);
  const r = await fetchFn(sub.endpoint, {
    method: 'POST', body,
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high', Authorization: await vapidAuth(sub.endpoint, vapid) }
  });
  return r.status;
}

// Новая пара ключей VAPID: publicKey — для браузера, privateJwk — секрет сервера.
export async function generateVapid() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { publicKey: b64u.enc(await crypto.subtle.exportKey('raw', k.publicKey)), privateJwk: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)) };
}
