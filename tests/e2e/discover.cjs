// Браузерный тест полезных функций на виду: кнопки на главной, «Что умеет приложение», подсказка, конец старта.
// Запуск: npm run e2e:discover. SHOTS=папка SCALE=2 — скриншоты.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8113, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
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
    if (await has('#intro')) await tap('[data-a="start-go"]'); ok(!await has('#ds-row'), n('во время старта ряда нет')); for (let i = 0; i < 4; i++) await tap('[data-a="start-skip"]'); await shot('1-start');
    ok(await has('[data-a="start-place"]') && await wide(), n('в конце старта — «Подобрать время»')); await tap('[data-a="start-place"]'); ok(await has('#pl-text'), n('помощник открылся сразу')); await tap('#modal [data-a="close"]');
    ok(await p.locator('.ds-b').count() === 4 && await wide(), n('четыре кнопки, ширина в порядке')); ok(await p.evaluate(() => [...document.querySelectorAll('.ds-b')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().height >= 44)), n('подписи не вылезают'));
    await p.evaluate(async () => { const { S, save } = await import('/js/store.js'), { UI } = await import('/js/ui.js'); S.cfg.profile.tips.push('win1'); S.cfg.habits = [{ id: 'h', title: 'Чтение 20 минут', cat: 'study', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false }]; const t = (i, title) => ({ id: 't' + i, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, next: '' }); S.cfg.tasks = ['Купить лампу', 'Записаться к врачу', 'Разобрать фото', 'Оплатить интернет', 'Позвонить маме'].map((x, i) => t(i, x)); save(); UI.render(); });
    await shot('2-glavnaya'); await tap('.ds-b[data-v="easy"]'); ok(await has('#ms-0'), n('«Нет сил» — минимум')); await tap('#modal .acts [data-a="close"]'); await tap('.ds-b[data-v="trip"]'); ok(await has('#tr-from'), n('«Отпуск» — форма')); await tap('#modal .acts [data-a="close"]');
    ok(await p.getAttribute('#nudge', 'data-f') === 'autoplan', n('подсказка к месту')); await p.evaluate(() => document.querySelector('.ds-b').offsetHeight); ok(await p.evaluate(() => document.querySelector('#nudge').getBoundingClientRect().bottom < innerHeight), n('подсказка видна без прокрутки')); await w(); await shot('3-podskazka'); await tap('#nudge [data-a="ds-no"]'); ok(!await has('#nudge'), n('«Не показывать» убирает'));
    await tap('.tabbar [data-a="more"]'); ok(await p.evaluate(() => document.querySelector('#modal .nav-btn').dataset.a === 'ds-all'), n('первый пункт в «Ещё»')); await shot('4-eshche'); await tap('#modal [data-a="ds-all"]');
    ok(await p.locator('.ds-i').count() === 9 && await wide(), n('список функций')); ok(await has('[data-i="easy"] .ds-ok') && await has('[data-i="place"] .ds-ok') && !await has('[data-i="audit"] .ds-ok'), n('галочки у знакомых')); await shot('5-spisok');
    await tap('[data-i="audit"] [data-a="ds-run"]'); ok(await has('#audit-card') && !await has('#modal .modal'), n('«Попробовать» ведёт к функции'));
    await tap('.tabbar [data-v="home"]'); await tap('.ds-b[data-v="friends"]'); ok(await has('#friends [data-a="fr-new"]'), n('«С друзьями» включает и открывает'));
    await tap('.tabbar [data-v="home"]'); await tap('.ds-all'); await tap('[data-a="ds-pins"]'); await tap('#ds-p [data-v="year"]'); ok(await p.locator('#ds-p .on').count() === 4, n('больше четырёх нельзя')); await tap('#ds-p [data-v="trip"]'); await tap('#ds-p [data-v="year"]'); await shot('6-svoi-knopki'); await tap('[data-a="ds-save"]');
    await p.reload(); await p.waitForSelector('#main .view'); await w(); ok(await has('.ds-b[data-v="year"]') && !await has('.ds-b[data-v="trip"]'), n('выбор сохранился после перезагрузки'));
    await tap('.ds-all'); await tap('[data-a="ds-pins"]'); for (const v of await p.$$eval('#ds-p .on', L => L.map(b => b.dataset.v))) await tap(`#ds-p [data-v="${v}"]`); await tap('[data-a="ds-save"]'); ok(!await has('#ds-row') && await has('[data-a="mood-on"]'), n('ряд убран, «Нет настроения» на месте'));
    await c.close();
  }
  console.log(res.join('\n')); console.log('errors:', errs.length ? errs : 'none'); console.log('CHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
  await b.close(); server.close(); process.exit(errs.length || res.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
