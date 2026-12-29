// Браузерный тест помощника «Куда поставить?»: просьба своими словами, выбор кнопками, мало места, отмена, узкий экран, без сети.
// Запуск: npm run e2e:place. SHOTS=папка SCALE=2 — скриншоты.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8112, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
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
    await p.goto(URL); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms{display:none!important}' });
    if (await has('#intro')) await tap('[data-a="start-go"]'); await tap('[data-a="start-skip-all"]');
    await p.evaluate(async () => { const { S, save } = await import('/js/store.js'); S.cfg.features = {}; S.cfg.schedule = [{ id: 'job', title: 'Работа', cat: 'work', type: 'busy', start: '09:00', end: '18:00', note: '', days: [1, 2, 3, 4, 5], from: '', until: '' }]; save(); (await import('/js/ui.js')).UI.render(); });
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="data"]'); ok(await has('#place-card'), n('карточка в «Данных»')); await shot('1-dannye');
    await tap('#place-card [data-a="place"]'); ok(await wide(), n('окно помещается по ширине')); ok(!/Claude|ключ/i.test(await text('#modal')), n('ни Claude, ни ключей'));
    await tap('[data-a="pl-talk"]'); ok(/Напишите/.test(await text('#pl-err')), n('пустая просьба — подсказка'));
    const out = []; p.on('request', r => { if (!r.url().startsWith(URL)) out.push(r.url()); }); await c.setOffline(true);
    await p.fill('#pl-text', 'Хочу подтянуть английский до лета, после работы устаю'); ok(await p.evaluate(() => { const b = document.querySelector('[data-a="pl-talk"]').getBoundingClientRect(), t = [...document.querySelectorAll('#modal .mu.xs')].find(x => /встроен/.test(x.textContent)).getBoundingClientRect(); return t.top >= b.bottom; }) && await p.isHidden('#pl-err'), n('кнопка не закрывает текст, ошибка ушла')); await shot('2-prosba'); await tap('[data-a="pl-talk"]');
    ok(await p.locator('.pl-opt').count() >= 2 && !/(?:1[7-9]|2\d):\d\d–/.test(await text('#modal')), n('варианты без интернета, вечер не предлагается')); ok(!out.length, n('запросов наружу нет')); ok(/Подтянуть английский/.test(await text('#modal')) && /Совет помощника/.test(await text('#pl-tips')), n('название и совет')); ok(await wide(), n('варианты помещаются по ширине')); await shot('3-varianty');
    await c.setOffline(false); await tap('[data-a="pl-back"]'); ok(await p.inputValue('#pl-title') === 'Подтянуть английский' && await p.inputValue('#pl-until') === '2027-06-01', n('ответы заполнены')); await tap('[data-a="pl-find"]');
    await tap('[data-a="pl-add"][data-v="0"]'); let L = await sched(); ok(L.length === 2 && L[1].remind === 10 && L[1].until === '2027-06-01', n('поставлено с напоминанием и сроком')); await shot('4-dobavleno');
    await tap('[data-a="undo-last"]'); L = await sched(); ok(L.length === 1 && L[0].id === 'job', n('отмена убрала только новое'));
    await tap('.tabbar [data-a="q-sheet"]'); await tap('#modal [data-a="place"]'); await p.fill('#pl-title', 'Гитара'); await tap('#pl-times [data-v="3"]'); await tap('#pl-part [data-v="eve"]'); ok(await p.getAttribute('#pl-part [data-v="eve"]', 'aria-pressed') === 'true', n('кнопка выбрана')); await shot('5-knopki');
    await tap('[data-a="pl-find"]'); ok(/19:\d\d|2\d:\d\d/.test(await text('.pl-opt')), n('вечером, после отдыха от работы'));
    await tap('[data-a="pl-edit"][data-v="0"]'); ok(await p.inputValue('#m-title') === 'Гитара', n('«Поправить» открывает обычную форму')); await tap('#modal [data-a="save-item"]'); L = await sched(); ok(L.length === 2 && L[1].title === 'Гитара' && L[1].days.length === 3, n('форма сохраняет'));
    await p.evaluate(async () => { const { S, save } = await import('/js/store.js'); S.cfg.schedule = [{ ...S.cfg.schedule[0], start: '07:00', end: '20:20', days: [0, 1, 2, 3, 4, 5, 6] }]; S.cfg.settings.overloadHours = 24; S.cfg.settings.dayEnd = '23:00'; save(); });
    await tap('.tabbar [data-a="q-sheet"]'); await tap('#modal [data-a="place"]'); await p.fill('#pl-title', 'Курс'); await tap('#pl-min [data-v="60"]'); await tap('#pl-times [data-v="3"]'); await tap('[data-a="pl-find"]');
    ok(/не помещается/.test(await text('#modal')) && await wide(), n('мало места: сказано прямо')); await shot('6-malo-mesta'); await tap('[data-a="pl-less"]'); ok(await has('.pl-opt'), n('вариант поменьше'));
    await tap('#modal [data-a="close"]'); await p.evaluate(async () => { (await import('/js/features.js')).setFeature('place', false); const { UI } = await import('/js/ui.js'); UI.tab = 'data'; UI.render(); }); ok(!await has('#place-card'), n('функция убирается'));
    await c.close();
  }
  console.log(res.join('\n')); console.log('errors:', errs.length ? errs : 'none'); console.log('CHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
  await b.close(); server.close(); process.exit(errs.length || res.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
