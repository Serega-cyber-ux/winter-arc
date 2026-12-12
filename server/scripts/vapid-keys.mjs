// Создаёт пару ключей VAPID и печатает команды, которыми их нужно сохранить в секреты Cloudflare.
import { generateVapid } from '../src/webpush.js';
const k = await generateVapid();
console.log('Публичный ключ (VAPID_PUBLIC):\n' + k.publicKey + '\n');
console.log('Приватный ключ (VAPID_PRIVATE) — никому не показывайте и не коммитьте:\n' + k.privateKey + '\n');
console.log('Оба ключа — одна строка без пробелов и кавычек. Копируйте целиком.\n');
console.log('Сохраните их в Cloudflare командами (значение вставить, когда спросит):');
console.log('  npx wrangler secret put VAPID_PUBLIC');
console.log('  npx wrangler secret put VAPID_PRIVATE');
console.log('  npx wrangler secret put VAPID_SUBJECT   (например: mailto:ваш@email)');
