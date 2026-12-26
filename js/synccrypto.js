// Шифрование синхронизации на устройстве (WebCrypto). Из кода синхронизации выводятся:
// номер хранилища (space), пароль записи (auth, сервер хранит только его хэш), ключ AES-GCM 256
// для содержимого и ключ HMAC для номеров записей. Код и ключи на сервер не отправляются.
// Код: 20 знаков алфавита Crockford base32 (100 бит случайности): WA-XXXX-XXXX-XXXX-XXXX-XXXX.
const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const sub = () => globalThis.crypto.subtle;
const te = new TextEncoder(), td = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64 = u => { let s = ''; u.forEach(x => { s += String.fromCharCode(x); }); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export function newCode() {
  const r = globalThis.crypto.getRandomValues(new Uint8Array(20));
  return formatCode([...r].map(x => ALPH[x & 31]).join(''));
}
export const formatCode = raw => 'WA-' + raw.match(/.{4}/g).join('-');
// Код в любом виде: строчные, пробелы, без «WA-»; O → 0, I и L → 1, U не бывает.
export function parseCode(s) {
  let t = String(s || '').toUpperCase().replace(/[\s\-_.]/g, '');
  if (t.startsWith('WA') && t.length === 22) t = t.slice(2);
  t = t.replace(/O/g, '0').replace(/[IL]/g, '1');
  return t.length === 20 && [...t].every(c => ALPH.includes(c)) ? t : null;
}

export async function deriveKeys(code) {
  const raw = parseCode(code); if (!raw) throw new Error('Код синхронизации введён неверно.');
  const base = await sub().importKey('raw', te.encode(raw), 'HKDF', false, ['deriveBits']);
  const bits = async (info, n) => new Uint8Array(await sub().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('winter-arc-sync-v1'), info: te.encode(info) }, base, n * 8));
  const space = hex(await bits('space', 16)), auth = hex(await bits('auth', 32));
  const enc = await sub().importKey('raw', await bits('enc', 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const mac = await sub().importKey('raw', await bits('rid', 32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return { space, auth, enc, mac };
}
// Группа друзей: из случайного секрета ссылки (32 hex) — номер группы и ключ шифра.
export async function deriveGroup(secret) {
  const base = await sub().importKey('raw', te.encode(secret), 'HKDF', false, ['deriveBits']);
  const bits = async (info, n) => new Uint8Array(await sub().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('winter-arc-group-v1'), info: te.encode(info) }, base, n * 8));
  return { space: hex(await bits('group', 16)), enc: await sub().importKey('raw', await bits('enc', 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
export const randomHex = n => hex(globalThis.crypto.getRandomValues(new Uint8Array(n)));
// Номер записи на сервере: по нему нельзя узнать, что это за запись.
export async function ridOf(K, key) { return hex(await sub().sign('HMAC', K.mac, te.encode(key))).slice(0, 32); }
export const randomId = () => hex(globalThis.crypto.getRandomValues(new Uint8Array(12)));
// Зашифровать: случайный IV на каждую запись; номер записи и хранилище — в AAD, чтобы записи нельзя было подменить местами.
export async function seal(K, rid, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(K.space + '/' + rid) }, K.enc, te.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64(out);
}
export async function unseal(K, rid, blob) {
  const u = unb64(blob);
  const pt = await sub().decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: te.encode(K.space + '/' + rid) }, K.enc, u.slice(12));
  return JSON.parse(td.decode(pt));
}
