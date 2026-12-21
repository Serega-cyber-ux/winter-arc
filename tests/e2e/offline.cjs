// Браузерный тест: приложение открывается без интернета (настоящий service worker, Chromium).
// 1) Сети нет совсем (авиарежим) — открывается сохранённая копия, данные на месте.
// 2) «Сеть есть, но ответа нет» (слабый LTE, Wi-Fi без интернета): запросы висят — приложение всё равно
//    открывается из сохранённой копии за несколько секунд, а не ждёт сеть бесконечно.
// Запуск: npm run e2e:offline. Это Chromium, а не iPhone: Safari ведёт себя похоже, но не во всём.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8091, URL = `http://localhost:${PORT}/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
let mode = 'ok'; const hung = [];
const server = http.createServer((q, s) => {
  if (mode === 'hang') { hung.push(s); return; } // соединение есть, ответа нет
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(s);
});
const res = []; const ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m);
const ready = (p, ms) => p.waitForFunction(() => document.querySelector('#tabbar') && document.querySelector('#main') && document.querySelector('#main').textContent.includes('Офлайн-проверка'), null, { timeout: ms }).then(() => true, () => false);

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  // Своя задача — проверить, что и данные на месте.
  await p.evaluate(async () => { const st = await import('/js/store.js'); const c = st.emptyConfig('e2e'); c.tasks.push({ id: 'off1', title: 'Офлайн-проверка', cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0 }); localStorage.clear(); localStorage.setItem('wa3:root', JSON.stringify({ active: c.meta.id, list: [{ id: c.meta.id, name: 'e2e', updated: 1 }] })); localStorage.setItem('wa3:p:' + c.meta.id, JSON.stringify(c)); });
  await p.reload();
  const sw = await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)).catch(() => false);
  ok(sw, 'service worker установлен');
  await p.reload(); await p.evaluate(() => { const e = document.createElement('button'); e.dataset.a = 'go'; e.dataset.v = 'tasks'; document.body.append(e); e.click(); e.remove(); });
  const go = () => p.evaluate(() => { const e = document.createElement('button'); e.dataset.a = 'go'; e.dataset.v = 'tasks'; document.body.append(e); e.click(); e.remove(); });
  ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'страница под управлением service worker');
  ok(await ready(p, 5000) || (await go(), await ready(p, 3000)), 'с сетью: задача видна');

  // 1. Сети нет совсем.
  await ctx.setOffline(true);
  let t = Date.now(); await p.reload().catch(() => {}); await go().catch(() => {});
  ok(await ready(p, 8000), `без сети: приложение открылось, данные на месте (${Date.now() - t} мс)`);
  await ctx.setOffline(false);
  // Сеть вернулась: снова сначала сеть (обновления приходят сразу).
  await p.reload(); await p.waitForTimeout(500); await p.reload(); await go();
  ok(await ready(p, 5000), 'сеть вернулась: приложение работает');

  // 2. Сеть «есть», но сервер не отвечает.
  mode = 'hang'; t = Date.now();
  await p.reload({ timeout: 20000 }).catch(() => {}); await go().catch(() => {});
  const fast = await ready(p, 9000), ms = Date.now() - t;
  ok(fast && ms < 9000, `сеть без ответа: приложение открылось из сохранённой копии за ${ms} мс (нужно меньше 9 с)`);
  ok(ms >= 2500, 'сначала приложение ждало сеть (чтобы обновления приходили сразу), а не сразу взяло копию');
  mode = 'ok'; hung.splice(0).forEach(s => { try { s.destroy(); } catch (e) {} });

  ok(!errs.length, 'ошибок JS нет' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); server.close();
  console.log(res.join('\n')); const fails = res.filter(r => r.startsWith('FAIL')).length; console.log('CHECKS:', res.length, 'FAILS:', fails);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
