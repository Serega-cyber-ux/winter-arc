// Браузерный тест «Знакомства за минуту»: три экрана, продолжение, повтор, пример не попадает в записи.
// Запуск: npm run e2e:tour. SHOTS=папка SCALE=2 — скриншоты.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8114, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), errs = [];
(async () => {
  await new Promise(r => server.listen(PORT, r)); const b = await chromium.launch();
  for (const width of [430, 320]) {
    const c = await b.newContext({ viewport: { width, height: width === 320 ? 568 : 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: +process.env.SCALE || 1, timezoneId: 'Europe/Kyiv', locale: 'ru-RU' }), p = await c.newPage();
    p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(width + ': ' + e.message)); p.on('dialog', d => d.accept());
    await p.clock.setFixedTime(new Date('2026-12-29T12:00:00+02:00'));
    const n = m => `${width}: ${m}`, w = () => p.waitForTimeout(200), tap = async s => { await p.click(s); await w(); }, text = s => p.evaluate(s => (document.querySelector(s) || { innerText: '' }).innerText, s), has = s => p.evaluate(s => !!document.querySelector(s), s);
    const wide = () => p.evaluate(() => { const m = document.querySelector('#modal .modal'); return document.documentElement.scrollWidth <= innerWidth && (!m || m.scrollWidth <= m.clientWidth + 1); });
    const shot = async f => { if (SHOT && width === 430) await p.screenshot({ path: path.join(SHOT, f + '.png') }); };
    const sched = () => p.evaluate(async () => (await import('/js/store.js')).S.cfg.schedule);
    await p.goto(URL); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms,#toasts{display:none!important}' });
    const data = () => p.evaluate(async () => { const c = (await import('/js/store.js')).S.cfg; return JSON.stringify([c.schedule, c.events, c.habits, c.tasks, c.log, c.trips, c.run]); });
    const theme = () => p.evaluate(async () => { const t = (await import('/js/store.js')).S.cfg.theme; return t.preset + '/' + (t.overrides.accent || ''); }), vis = s => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, s);
    ok(await theme() === 'luxury/#EDEDED' && await wide(), n('первая тема — «Серебряная ночь»')); ok(width === 320 || await vis('#themes'), n('смена темы видна без прокрутки')); await p.waitForTimeout(700); await shot('t1');
    await tap('#themes [data-v="light"]'); ok(await theme() === 'light/' && await p.evaluate(() => document.documentElement.dataset.mode) === 'light', n('тема сменилась одним нажатием')); await p.waitForTimeout(500); await shot('t2');
    await tap('[data-a="theme-all"]'); await tap('#th-all [data-v="first"]'); ok(await has('#modal .modal') && await wide() && await theme() === 'luxury/#EDEDED', n('список тем')); await p.waitForTimeout(400); await shot('t3'); await tap('#modal .acts [data-a="close"]');
    await tap('#themes [data-v="aurora"]'); await p.reload(); await p.waitForSelector('#intro'); ok(await theme() === 'aurora/', n('выбор сохранился')); await tap('#themes [data-v="first"]'); await p.addStyleTag({ content: '#alarms,#toasts{display:none!important}' });
    if (await has('#intro')) await tap('[data-a="start-go"]'); for (let i = 0; i < 4; i++) await tap('[data-a="start-skip"]'); ok(!await has('[data-a="start-place"]'), n('старт короче на кнопку')); await tap('[data-a="start-next"]');
    ok(await has('#tour') && !await has('#ds-row') && await wide(), n('после старта — знакомство, без лишнего')); const was = await data(); ok(!await has('[data-a="tour-next"]'), n('сначала нажать самому')); await shot('1a');
    await tap('#tour .ck'); ok(/100%/.test(await text('#tour')) && /1 день подряд/.test(await text('#tour')), n('кольцо и серия')); await p.waitForTimeout(700); await shot('1b'); await tap('[data-a="tour-next"]');
    await p.reload(); await p.waitForSelector('#tour'); ok(/2 из 3/.test(await text('#tour')), n('после перезагрузки тот же экран')); await tap('.tabbar [data-v="tasks"]'); await tap('.tabbar [data-v="home"]'); ok(/2 из 3/.test(await text('#tour')), n('ушли в раздел и вернулись'));
    await p.addStyleTag({ content: '#alarms,#toasts{display:none!important}' }); await tap('#tour [data-a="tour-do"]'); ok(/10 минут/.test(await text('#tour')) && !/1 час/.test(await text('#tour')), n('минимум вместо часа')); await shot('2'); await tap('[data-a="tour-next"]');
    await c.setOffline(true); await tap('#tour .tr-q'); ok(/вт, чт, вс · 08:00–08:30/.test(await text('#tour')) && await wide(), n('помощник ответил без сети')); await shot('3'); await c.setOffline(false);
    ok(await data() === was, n('пример не попал в записи')); await tap('[data-a="tour-place"]'); ok(await has('#pl-text'), n('дальше — своё занятие')); await tap('#modal [data-a="close"]');
    ok(!await has('#tour') && await has('#ds-row'), n('главная')); await p.reload(); await p.waitForSelector('#main .view'); await w(); ok(!await has('#tour'), n('второй раз само не показывается'));
    await tap('.ds-all'); await tap('[data-i="tour"] [data-a="tour-start"]'); ok(/1 из 3/.test(await text('#tour')) && !await has('#modal .modal'), n('повтор из списка')); await tap('#tour .card-h [data-a="tour-end"]'); ok(!await has('#tour'), n('пропустить одним нажатием'));
    const c2 = await b.newContext({ viewport: { width, height: 932 }, serviceWorkers: 'block', locale: 'ru-RU' }), p2 = await c2.newPage(); p2.setDefaultTimeout(3000); await p2.goto(URL); await p2.click('[data-a="start-skip-all"]'); await p2.waitForSelector('#ds-row'); ok(!await p2.$('#tour'), n('пропустили всё — не навязывается')); await c2.close();
    await c.close();
  }
  console.log(res.join('\n')); console.log('errors:', errs.length ? errs : 'none'); console.log('CHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
  await b.close(); server.close(); process.exit(errs.length || res.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
