// Браузерный тест обновления: приложение развернули, вышла новая версия — «Обновить сейчас» включает её;
// офлайн-копии других приложений на том же адресе не трогаем. Запуск: npm run e2e:update.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8096, URL = `http://localhost:${PORT}/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let next = false;
const server = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  let b = fs.readFileSync(f); if (next && /(^|\/)(sw|screeninfo)\.js$/.test(f)) b = Buffer.from(b.toString().replace(/(wa-pro-|APP_VERSION = ')v\d+/, '$1v999'));
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); s.end(b); // как на GitHub Pages: браузер вправе 10 минут не спрашивать сервер
});
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch(), errs = [], ctx = await b.newContext({ viewport: { width: 430, height: 932 } }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL); await p.evaluate(async () => { const c = await caches.open('iron-budget:release:1'); await c.put('/iron/x', new Response('чужое')); await caches.open('wa-pro-v1'); await navigator.serviceWorker.ready; });
  await p.click('[data-a="start-skip-all"]'); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.reload(); await p.waitForSelector('#main .view');
  const settings = async () => { await p.evaluate(() => { const e = document.createElement('button'); e.dataset.a = 'go'; e.dataset.v = 'settings'; document.body.append(e); e.click(); e.remove(); }); return p.innerText('#version'); };
  const cur = (await settings()).match(/v\d+/)[0]; ok(!!cur, 'версия видна в «Настройках»: ' + cur);
  ok(await p.locator('#update').count() === 0, 'новой версии нет — плашки нет');
  await p.click('[data-a="upd-check"]'); await p.waitForTimeout(500); ok(await p.locator('#update').count() === 0, '«Проверить обновления»: всё новое');
  next = true; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.locator('#update').waitFor({ timeout: 8000 }); ok(/v999/.test(await p.innerText('#update')), 'развернули приложение — предлагает обновиться');
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/upd.png' });
  await p.click('[data-a="upd-now"]'); await p.waitForTimeout(1500); await p.waitForSelector('#main .view'); ok(/v999/.test(await settings()) && await p.locator('#update').count() === 0, '«Обновить сейчас» включает новую версию');
  ok(await p.evaluate(async () => (await import(performance.getEntriesByType('resource').map(r => r.name).find(n => /js\/store\.js/.test(n)))).S.cfg.profile.tips.includes('start')), 'данные на месте');
  const names = await p.evaluate(() => caches.keys()); ok(names.includes('iron-budget:release:1') && !names.includes('wa-pro-v1') && names.includes('wa-pro-v999'), 'копия другого приложения цела, свои старые убраны: ' + names.join(', '));
  await ctx.setOffline(true); await p.reload(); ok(/v999/.test(await settings()), 'без сети открывается новая версия');
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); process.exitCode = res.some(x => x.startsWith('FAIL')) ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
})().catch(e => { console.log(res.join('\n')); console.error(e.message); process.exit(1); });
