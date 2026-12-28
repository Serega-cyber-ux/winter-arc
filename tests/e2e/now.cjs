// Браузерный тест остальных пунктов «сразу» и похвалы: кольцо дня, жесты, плюс внизу, формы, задачи, уведомления, поиск, картинка.
// Экран 430×932, Киев. Запуск: npm run e2e:now.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8098, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), errs = [];
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
(async () => {
  await new Promise(r => server.listen(PORT, r)); const b = await chromium.launch();
  // Каждая часть — чистый браузер; шаг, который не нашёл свою кнопку, — провал этой проверки, а не всего теста.
  const part = async (name, fn, o = {}) => {
    const c = await b.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Kyiv', locale: 'ru-RU', userAgent: o.ua, acceptDownloads: true }), p = await c.newPage();
    p.setDefaultTimeout(1500); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    await p.addInitScript(({ perm, app }) => { window.__asked = 0; if (perm === 'none') delete window.Notification; else { let v = perm; Object.defineProperty(Notification, 'permission', { get: () => v }); Notification.requestPermission = async () => { window.__asked++; return (v = 'granted'); }; } if (app) Object.defineProperty(navigator, 'standalone', { get: () => true }); }, { perm: o.perm || 'default', app: !!o.app });
    await p.clock.install({ time: new Date(o.at || '2026-12-25T11:20:00+02:00') });
    const w = async () => { await p.clock.runFor(500); await p.waitForTimeout(100); };
    const h = { p, w, has: s => p.evaluate(s => !!document.querySelector(s), s), text: s => p.evaluate(s => (document.querySelector(s) || { innerText: '' }).innerText, s || '#main'), tap: async s => { await p.click(s); await w(); },
      load: async () => { await p.goto(URL); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms{display:none!important}' }); await w(); },
      skip: async () => { await h.load(); if (await h.has('#intro')) await h.tap('[data-a="start-go"]'); await h.tap('[data-a="start-skip-all"]'); },
      quick: async t => { await p.fill('#q-in', t); await h.tap('[data-a="q-go"]'); }, shot: async n => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/now-${n}.png` }); } },
      cfg: fn => p.evaluate(async src => { const s = await import('/js/store.js'), u = await import('/js/util.js'); return (0, eval)('(' + src + ')')(s.S.cfg, s, u); }, fn.toString()) };
    try { await fn(h); } catch (e) { ok(false, name + ' — ' + e.message.split('\n')[0]); } await c.close();
  };
  const seed = (c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)), H = (id, t) => ({ id, title: t, cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
    c.run = null; c.habits = [H('a', 'Вода'), H('b', 'Чтение'), H('c', 'Растяжка')]; c.hist = { from: '', to: '', start: d(-20) }; c.meta.lastBackup = Date.now(); c.settings.season = { start: d(-20), end: d(69) };
    for (let i = 1; i <= 20; i++) c.log[d(-i)] = { s: {}, h: i > 9 ? { a: 1, b: 1 } : { a: 1, b: 1, c: 1 } };
    c.schedule.push({ id: 's1', title: 'Работа', type: 'busy', cat: 'work', days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '13:00', note: '', from: '', until: '', skip: [], remind: null, important: false }, { id: 's2', title: 'Тренировка', type: 'activity', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '19:00', note: '', from: '', until: '', skip: [], remind: null, important: false });
    for (const k of Object.keys(c.log)) c.log[k].s.s2 = 1;
    c.tasks.push({ id: 't1', title: 'Позвонить в банк', cat: 'other', priority: 1, duration: 30, due: d(-1), goalId: '', plan: { date: d(0), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 }, { id: 't2', title: 'Купить продукты', cat: 'home', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 }); s.save(); };
  const swipe = async (p, sel, dx) => p.evaluate(([sel, dx]) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), y = r.top + r.height / 2, x = r.left + r.width / 2, t = X => new Touch({ identifier: 1, target: e, clientX: X, clientY: y }), f = (n, X) => e.dispatchEvent(new TouchEvent(n, { bubbles: true, cancelable: true, touches: n === 'touchend' ? [] : [t(X)], changedTouches: [t(X)] })); f('touchstart', x); for (let i = 1; i <= 6; i++) f('touchmove', x + dx * i / 6); f('touchend', x + dx); }, [sel, dx]);
  await part('первая победа', async ({ skip, has, text, tap, shot, p }) => {
    await skip(); ok(await has('#first-win'), '11. после старта — «Сделайте одно прямо сейчас»'); await shot('first'); await tap('[data-a="first-win"]');
    ok(await has('#party') && /Первый шаг/.test(await text('#party')), '11. сразу первый значок'); await p.evaluate(() => document.querySelector('#party') && document.querySelector('#party').click()); ok(!(await has('#first-win')), '11. второй раз не предлагается');
  });
  await part('главная', async h => { const { p, skip, cfg, load, has, text, tap, shot, w } = h;
    await skip(); await cfg(seed); await load(); await shot('home');
    ok(await has('.pline .ring.big') && /20 дней подряд/.test((await text('.pline')).replace(/\s+/g, ' ')), '15. кольцо дня и серия'); ok(await has('.pl-s.f1'), '15. огонёк после 7 дней больше');
    ok(await has('#praise') && await p.evaluate(() => document.querySelector('#praise').getBoundingClientRect().top < 450), 'похвала видна сразу, без прокрутки');
    await tap('.pl-d'); ok(/Сезон/.test(await text('h1')) && /последние 7 дней/.test(await text()), '29. «день сезона» открывает «Сезон», виден и недельный процент'); await shot('season'); await tap('.tabbar [data-v="home"]');
    await p.locator('.habit.tap').first().locator('.grow').click(); await w(); ok(await cfg((c, s, u) => c.log[u.key(u.today())].h.a === 1), '16. привычка отмечается нажатием на строку');
    const ck = '.item [data-a="tog-item"].ck[data-v="s2"]'; await tap(ck); ok(await has(ck + '.s1'), '17. нажатие — сделано'); await tap(ck); ok(!(await has(ck + '.s1')) && !(await has(ck + '.s2')), '17. ещё раз — снято, без «пропущено»');
    await swipe(p, '.item.swipe:has([data-v="s2"])', 110); await w(); ok(await has(ck + '.s1'), '17. смахнуть вправо — сделано'); await p.waitForTimeout(500);
    await swipe(p, '.item.swipe:has([data-v="s2"])', -110); await w(); await swipe(p, '.item.swipe:has([data-v="s2"])', 30); ok(await cfg((c, s, u) => c.log[u.key(u.today())].s.s2 === undefined || c.log[u.key(u.today())].s.s2 === 2), '17. смахнуть влево — «пропущено»');
    await cfg((c, s, u) => { const k = u.key(u.today()); c.log[k].s = { s2: 1 }; c.log[k].h = { a: 1, b: 1, c: 1 }; c.tasks[0].done = true; c.tasks[0].doneAt = Date.now(); s.save(); }); await load(); await shot('great');
    ok(await has('#praise.pr-great') && /молодец/i.test(await text('#praise')) && !(await has('.pr-tip')), 'похвала: всё сделано — ярко, без советов');
    const dl = p.waitForEvent('download', { timeout: 4000 }).catch(() => null); await p.evaluate(() => { navigator.canShare = undefined; }); await tap('[data-a="share-pic"]'); const f = await dl; ok(f && /winter-arc-.*\.png$/.test(f.suggestedFilename()), '32. картинка для сторис'); if (f && SHOT) await f.saveAs(SHOT + '/now-story.png');
  });
  await part('вечер', async ({ skip, cfg, load, has, text, shot }) => {
    await skip(); await cfg(seed); await cfg((c, s, u) => { for (let i = 1; i <= 9; i++) delete c.log[u.key(u.addDays(u.today(), -i))].h.c; c.log[u.key(u.today())] = { s: {}, h: { a: 1 } }; s.save(); }); await load(); await shot('low');
    const t = await text('#praise'); ok(await has('#praise.pr-low') && /молодец/i.test(t) && /поднаж/i.test(t) && await has('.pr-tip'), 'слабый день: тоже «молодец», спокойнее, «поднажать» и совет');
  }, { at: '2026-12-25T20:40:00+02:00' });
  await part('плюс и формы', async ({ p, skip, cfg, load, has, text, tap, shot, w }) => {
    await skip(); await cfg(seed); await load(); const c = await p.evaluate(() => { const r = document.querySelector('.tabbar .plus').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2); }); ok(c < 2, '78. плюс ровно посередине: ' + c);
    await tap('.tabbar .plus'); ok(await p.evaluate(() => document.activeElement.id === 'qs-in'), '78. поле сразу активно'); await shot('plus'); await p.fill('#qs-in', 'завтра 19:00 баскет'); await p.press('#qs-in', 'Enter'); await w();
    ok(!(await has('#modal .modal')) && await cfg(c => c.events.some(e => e.title === 'Баскет')), '78. запись добавлена');
    await tap('.tabbar [data-v="schedule"]'); await shot('schedule'); ok((await p.$$('#main [data-a="new-event"],#main [data-a="new-sched"]')).length === 1, '48. одна кнопка «Добавить»');
    ok(await p.evaluate(() => document.querySelector('.whead').getBoundingClientRect().height < 60 && !document.querySelector('.wzoom').offsetParent), '45. шапка в одну строку'); await tap('[data-a="wk-view"]'); ok(await p.evaluate(() => !!document.querySelector('.wzoom').offsetParent), '45. масштаб — под «Вид»');
    await tap('#main [data-a="new-event"]'); await p.fill('#m-title', 'Сон'); await tap('[data-a="m-kind"][data-v="sched"]'); await shot('form'); ok(await p.evaluate(() => { const b = [...document.querySelectorAll('#m-days button')].map(x => x.getBoundingClientRect()); return b.length === 7 && b.every(r => r.width >= 38 && Math.abs(r.width - r.height) < 2 && Math.abs(r.top - b[0].top) < 2); }), '43. дни недели — крупные кружки в один ряд');
    await p.fill('#m-start', '18:00'); await p.fill('#m-end', '08:00'); ok(/через полночь, 14 ч/.test(await text('#m-span')), '41. «через полночь, 14 ч»'); await tap('[data-a="save-item"]'); ok(await has('[data-force]'), '41. больше 12 часов — переспрашивает'); await tap('#modal [data-force]'); ok(await cfg(c => c.schedule.some(e => e.title === 'Сон')), '41. «Всё равно сохранить»');
  });
  await part('задачи', async ({ p, skip, cfg, load, has, text, tap, shot, w }) => {
    await skip(); await cfg(seed); await load(); await tap('.tabbar [data-v="tasks"]'); await shot('tasks'); ok(!(await has('.tacts')) && await p.evaluate(() => [...document.querySelectorAll('.trow')].every(e => e.offsetHeight < 80)), '51. задачи в одну строку');
    await tap('[data-a="task-more"][data-v="t2"]'); ok(await has('.tacts [data-a="plan-today"]'), '51. действия под «⋯»'); await tap('[data-a="task-more"][data-v="t2"]');
    await swipe(p, '.trow:has([data-v="t1"])', -110); await w(); ok(await cfg((c, s, u) => c.tasks[0].plan.date === u.key(u.addDays(u.today(), 1))), '51. влево — на завтра'); await p.waitForTimeout(500);
    await swipe(p, '.trow:has([data-v="t2"])', 110); await w(); ok(await cfg(c => c.tasks[1].done === true), '51. вправо — сделано');
  });
  await part('уведомления и поиск', async ({ p, skip, load, cfg, has, text, tap, shot }) => {
    await skip(); await cfg(seed); await load(); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="notify"]'); await shot('notify'); ok(/Нужно действие/.test(await text('#n-state')), '66. состояние: нужно действие'); await tap('#main [data-a="al-perm"]'); ok(/Работает/.test(await text('#n-state')), '66. после кнопки: работает');
    await p.locator('.nrow [data-f="rescue"]').first().evaluate(e => e.click()); ok(await cfg(c => c.settings.notify.rescue === '21:00'), '68. вечернее напоминание включается, 21:00');
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-a="search"]'); await p.fill('#s-in', 'тихие часы'); await tap('.sres'); ok(await p.evaluate(() => { const e = [...document.querySelectorAll('#main .prev-sec > b')].find(x => x.textContent === 'Тихие часы'), r = e && e.getBoundingClientRect(); return r && r.top >= 0 && r.top < 500 && r.height > 0; }), '72. поиск открывает нужную настройку'); await shot('quiet');
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-a="search"]'); await p.fill('#s-in', 'купить слона'); await tap('[data-a="s-new-task"]'); ok(await p.inputValue('#m-title') === 'Купить слона', '72. «Создать задачу» с этим текстом');
  }, { perm: 'default' });
  await part('трекеры, обзор, возвращение', async ({ p, skip, load, cfg, has, text, tap, shot }) => {
    await skip(); await cfg(seed); await cfg((c, s) => { c.features = {}; s.save(); }); await load(); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="trackers"]'); await shot('trackers'); ok(await has('.tpick'), '60. трекеры — на выбор'); await tap('[data-a="t-on"][data-v="water"]'); await shot('trackers2'); ok(/Вода/.test(await text()), '60. выбранный появился');
    await p.evaluate(async () => (await import('/js/ui.js')).ACTIONS['rv-open']({ dataset: {} })); await shot('review'); ok(/Привычки за неделю/.test(await text('#modal')), '56. обзор: привычки числами'); await tap('#modal [data-a="close"]');
    await cfg((c, s, u) => { for (let i = 1; i <= 6; i++) delete c.log[u.key(u.addDays(u.today(), -i))]; c.features = {}; s.save(); }); await load(); await tap('.tabbar [data-v="home"]'); await shot('back'); ok(await has('#comeback .btn.big') && !(await has('.bchoice')), '35. одна большая «Продолжить»'); await tap('[data-a="back-more"]'); ok(await has('.bchoice'), '35. остальное — по ссылке');
  });
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); const f = res.filter(x => x.startsWith('FAIL')).length; process.exitCode = f ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + f);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
