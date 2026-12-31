// Браузерный тест этапа 2: итог месяца, действие или подготовка, аудит времени.
// Экран 430×932, Киев. Запуск: npm run e2e:month.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8102, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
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
      quick: async t => { await p.fill('#q-in', t); await h.tap('[data-a="q-go"]'); if (await p.$('[data-a="nt-save"]')) await h.tap('[data-a="nt-save"]'); }, shot: async n => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/month-${n}.png` }); } },
      cfg: fn => p.evaluate(async src => { const s = await import('/js/store.js'), u = await import('/js/util.js'); return (0, eval)('(' + src + ')')(s.S.cfg, s, u); }, fn.toString()) };
    try { await fn(h); } catch (e) { ok(false, name + ' — ' + e.message.split('\n').slice(0, 3).join(' ')); } await c.close();
  };
  const seed = (c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)), H = (id, t) => ({ id, title: t, cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
    c.run = null; c.habits = [H('a', 'Вода'), H('b', 'Чтение'), H('c', 'Растяжка')]; c.hist = { from: '', to: '', start: d(-20) }; c.meta.lastBackup = Date.now(); c.settings.season = { start: d(-20), end: d(69) };
    for (let i = 1; i <= 20; i++) c.log[d(-i)] = { s: {}, h: i > 9 ? { a: 1, b: 1 } : { a: 1, b: 1, c: 1 } };
    c.schedule.push({ id: 's1', title: 'Работа', type: 'busy', cat: 'work', days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '13:00', note: '', from: '', until: '', skip: [], remind: null, important: false }, { id: 's2', title: 'Тренировка', type: 'activity', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '19:00', note: '', from: '', until: '', skip: [], remind: null, important: false });
    for (const k of Object.keys(c.log)) c.log[k].s.s2 = 1;
    c.tasks.push({ id: 't1', title: 'Позвонить в банк', cat: 'other', priority: 1, duration: 30, due: d(-1), goalId: '', plan: { date: d(0), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 }, { id: 't2', title: 'Купить продукты', cat: 'home', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 }); s.save(); };
  const swipe = async (p, sel, dx) => p.evaluate(([sel, dx]) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), y = r.top + r.height / 2, x = r.left + r.width / 2, t = X => new Touch({ identifier: 1, target: e, clientX: X, clientY: y }), f = (n, X) => e.dispatchEvent(new TouchEvent(n, { bubbles: true, cancelable: true, touches: n === 'touchend' ? [] : [t(X)], changedTouches: [t(X)] })); f('touchstart', x); for (let i = 1; i <= 6; i++) f('touchmove', x + dx * i / 6); f('touchend', x + dx); }, [sel, dx]);
  const dirs = c => { c.dirs = [{ id: 'd1', title: 'Тело', goal: 'g', why: 'w', measure: 'm', mine: 'yes', state: 'active', created: c.hist.start, closed: '' }, { id: 'd2', title: 'Деньги', goal: 'g', why: 'w', measure: 'm', mine: 'yes', state: 'active', created: c.hist.start, closed: '' }]; c.habits[0].dir = 'd1'; };
  const done = (c, id, title, at, extra = {}) => c.tasks.push({ id, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: true, doneAt: at, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0, ...extra });
  const prep = async cfg => { await cfg(seed); await cfg(`(c, s, u) => { (${dirs})(c); const done = ${done}, n = Date.now(); done(c, 'p1', 'Посмотреть курс по монтажу', n - 864e5); done(c, 'p2', 'Прочитать книгу о деньгах', n - 2 * 864e5); done(c, 'p3', 'Написать отчёт', n - 864e5, { due: u.key(u.addDays(u.today(), -4)) }); s.save(); }`); };
  await part('итог месяца', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await prep(cfg); await load(); ok(/Итог: декабрь/.test(await text('#month-due')), 'в последний день месяца главная предлагает итог'); await p.locator('#month-due').scrollIntoViewIfNeeded(); await shot('due');
    await tap('#month-due [data-a="mo-open"]'); const t = await text('#modal'); ok((await p.$$('#modal textarea')).length === 5, 'пять вопросов'); ok(/Засчитано \d+ из \d+/.test(t) && /Написать отчёт/.test(t), 'рядом факты месяца'); await shot('form');
    await tap('[data-a="mo-done"]'); ok(/хотя бы на один/.test(await text('#mo-err')), 'пустой итог не завершить');
    await p.fill('#mo-real', 'Встаю раньше'); await p.clock.runFor(1000); ok(await cfg(c => c.months.length === 1 && c.months[0].a.real === 'Встаю раньше'), 'набранное сохраняется само');
    await tap('#modal .card-h > [data-a="close"]'); ok(!(await has('.toast.back')), 'при закрытии нет ложного «не сохранено»'); await load(); await tap('#month-due [data-a="mo-open"]'); ok(await p.inputValue('#mo-real') === 'Встаю раньше', 'после перезапуска черновик на месте');
    await tap('[data-a="mo-done"]'); ok(/одно изменение/i.test(await text('#mo-err')), 'без одного изменения не завершить'); await shot('change'); await tap('[data-a="mo-idea"] >> nth=0'); ok((await p.inputValue('#mo-ch')).length > 5, 'готовый вариант подставляется');
    await p.fill('#mo-ch', 'Ложиться до 23:30'); await tap('[data-a="mo-done"]'); ok(!(await has('#month-due')), 'карточка итога ушла'); ok(/январь[\s\S]*Ложиться до 23:30/.test(await text('#month-change')), 'изменение видно на главной');
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="stats"]'); ok(/Декабрь 2026[\s\S]*Ложиться до 23:30/.test(await text('#month-card')), 'итог есть в «Статистике»'); await p.locator('#month-card').scrollIntoViewIfNeeded(); await shot('stats');
    await cfg((c, s, u) => { c.hist.start = '2026-11-10'; s.save(); }); await tap('#month-card [data-a="mo-open"]'); await tap('[data-a="mo-go"] >> nth=0'); ok(/Ноябрь 2026/.test(await text('#modal')), 'переход по месяцам');
    await tap('#modal .card-h > [data-a="close"]'); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="calendar"]'); const cal = await text(); ok(/декабрь 2026/i.test(cal) && !/Не удалось показать/.test(cal), 'после итога месяца «Календарь» открывается');
  }, { at: '2026-12-31T11:20:00+02:00' });
  await part('начало месяца', async ({ has, text, tap, skip, load, cfg }) => {
    await skip(); await prep(cfg); await load(); ok(/Итог: декабрь/.test(await text('#month-due')), 'в первую неделю — итог прошлого месяца'); await tap('[data-a="mo-skip"]'); ok(!(await has('#month-due')), '«Пропустить» убирает карточку'); await load(); ok(!(await has('#month-due')), 'и после перезапуска');
  }, { at: '2027-01-03T11:20:00+02:00' });
  await part('середина месяца', async ({ has, skip, load, cfg }) => { await skip(); await prep(cfg); await load(); ok(!(await has('#month-due')), 'в середине месяца итог не навязывается'); }, { at: '2026-12-15T11:20:00+02:00' });
  await part('действие или подготовка', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await prep(cfg); await load(); await tap('.tabbar [data-v="tasks"]'); const t = await text('#actprep'); ok(/1 действие/.test(t) && /подготовка: 2/.test(t), 'соотношение за неделю'); ok(/Первый шаг/.test(t) && /Позвонить в банк/.test(t), 'подготовки больше — предложен один шаг'); await shot('split');
    await tap('[data-a="task-more"] >> nth=0'); await tap('[data-a="ap-set"]'); ok(await cfg(c => c.tasks.filter(x => x.act === 'prep').length === 1), 'метку можно поправить одним нажатием'); await tap('.toast [data-a="undo-last"]'); ok(await cfg(c => !c.tasks.some(x => x.act)), 'и отменить');
    await tap('.top [data-a="new-task"]'); await p.fill('#m-title', 'Книга по финансам'); await tap('#m-act [data-v="do"]'); await shot('taskform'); await tap('[data-a="save-task"]'); await tap('[data-a="save-task"][data-notime]'); ok(await cfg(c => c.tasks.some(x => x.title === 'Книга по финансам' && x.act === 'do')), 'выбор в форме важнее названия');
    await cfg((c, s) => { c.tasks = c.tasks.filter(x => x.done); s.save(); }); await load(); await tap('.tabbar [data-v="tasks"]'); ok(/10 минут практики: Посмотреть курс/.test(await text('#actprep')), 'открытых дел нет — предложена практика'); await tap('[data-a="ap-step"]'); ok(await cfg((c, s, u) => c.tasks.some(x => !x.done && x.act === 'do' && x.plan.date === u.key(u.today()))), 'шаг попал в план на сегодня');
    await cfg((c, s) => { delete c.features.review; s.save(); }); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="stats"]'); await tap('[data-a="rv-open"]'); ok(/Действие или подготовка/.test(await text('#modal')), 'соотношение есть и в обзоре недели');
  });
  await part('аудит времени', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await prep(cfg); await load(); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="dirs"]'); await tap('[data-a="au-new"]'); await tap('[data-a="au-save"]'); ok(/хотя бы одно занятие/.test(await text('#au-err')), 'пустой аудит не сохранить');
    await tap('#au-ideas [data-v="Работа"]'); await tap('#au-ideas [data-v="Соцсети"]'); await p.fill('#au-t', 'Прогулка'); await tap('[data-a="au-own"]'); await tap('[data-a="au-save"]'); ok(/Отметьте, что это было: Работа/.test(await text('#au-err')), 'подсказывает, что не отмечено');
    await tap('.au-r >> nth=0 >> [data-k="use"]'); await tap('.au-r >> nth=1 >> [data-k="habit"]'); await tap('.au-r >> nth=2 >> [data-k="joy"]'); await p.selectOption('.au-r >> nth=1 >> select', '120'); await p.selectOption('.au-r >> nth=0 >> select', '480'); ok(/11 ч/.test(await text('#au-sum')), 'сумма считается'); await shot('audit');
    await tap('#modal .card-h [data-a="close"]'); await tap('[data-a="form-back"]'); ok((await p.$$('.au-r')).length === 3, 'случайно закрытое окно возвращается'); await tap('[data-a="au-save"]');
    const t = await text('#modal'); ok(/По привычке ушло 2 ч из 11 ч/.test(t) && /отдых, а не потеря/.test(t), 'итог дня: привычка отдельно, отдых не потеря'); await shot('audres');
    await tap('[data-a="au-give"][data-v="d1"]'); ok(await cfg(c => c.habits.some(h => h.title === 'Тело: 30 минут' && h.dir === 'd1') && c.audits[0].give.min === 30), 'часть времени отдана направлению — появилась привычка');
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="stats"]'); ok(/Вы отдали 30 мин в день: Тело/.test(await text('#audit-card')), 'видно в «Статистике»'); await p.locator('#audit-card').scrollIntoViewIfNeeded(); await shot('audstat');
    await tap('#audit-card [data-a="au-edit"]'); await tap('[data-a="au-del"]'); ok(await cfg(c => !c.audits.length), 'удаляется'); await tap('.toast [data-a="undo-last"]'); ok(await cfg(c => c.audits.length === 1), 'и возвращается отменой');
  });
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); const f = res.filter(x => x.startsWith('FAIL')).length; process.exitCode = f ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + f);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
