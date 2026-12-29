// Браузерный тест: привычка «N раз в неделю», отпуск, адрес сервера не теряется, страница по видимой части экрана.
// Экран 430×932, Киев. Запуск: npm run e2e:week.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8104, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), errs = [], SRV = 'https://push.example.workers.dev';
(async () => {
  await new Promise(r => server.listen(PORT, r)); const b = await chromium.launch();
  // app: высота экрана iPhone — приложение открыто с экрана «Домой»; h — сколько из неё видно.
  const part = async (name, fn, o = {}) => {
    const c = await b.newContext({ viewport: { width: o.width || 430, height: o.h || 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: +process.env.SCALE || 1, timezoneId: 'Europe/Kyiv', locale: 'ru-RU' }), p = await c.newPage();
    p.setDefaultTimeout(1500); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    await p.addInitScript(({ app, push, badge }) => {
      if (badge) { window.__badge = 0; Navigator.prototype.setAppBadge = async n => { window.__badge = n; }; Navigator.prototype.clearAppBadge = async () => { window.__badge = 0; }; }
      if (app) { Object.defineProperty(navigator, 'standalone', { get: () => true }); Object.defineProperty(screen, 'height', { get: () => app }); }
      if (push) { let sub = null; Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true }); Object.defineProperty(navigator, 'serviceWorker', { get: () => ({ ready: Promise.resolve({ pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = { endpoint: 'https://push.test/1', options: {}, toJSON: () => ({ endpoint: 'https://push.test/1', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => true }) } }), register: () => new Promise(() => {}), addEventListener() {}, getRegistration: async () => null }) }); Object.defineProperty(window, 'Notification', { value: class { static get permission() { return 'granted'; } static requestPermission() { return Promise.resolve('granted'); } } }); }
    }, { app: o.app, push: o.push, badge: o.badge });
    // Push работает только по https — та же папка по адресу https://app.test; свой сервер — поддельный.
    const base = o.push ? 'https://app.test/' : URL, calls = [];
    if (o.push) {
      await c.route('https://app.test/**', r => { const f = path.join(ROOT, new (require('url').URL)(r.request().url()).pathname.replace(/\/$/, '/index.html')); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); });
      await c.route(SRV + '/**', r => { calls.push(r.request().url()); return r.fulfill({ json: { key: 'AAAA', ok: true, count: 1 }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }); });
    }
    if (o.at) await p.clock.setFixedTime(new Date(o.at));
    const w = async () => { await p.waitForTimeout(150); await p.evaluate(() => { const x = document.getElementById('party'); if (x) x.remove(); }); };
    const h = { p, w, has: s => p.evaluate(s => !!document.querySelector(s), s), text: s => p.evaluate(s => (document.querySelector(s) || { innerText: '' }).innerText, s), tap: async s => { await p.click(s); await w(); },
      load: async () => { await p.goto(base); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms{display:none!important}' }); await w(); },
      skip: async () => { await h.load(); if (await h.has('#intro')) await h.tap('[data-a="start-go"]'); await h.tap('[data-a="start-skip-all"]'); },
      go: async v => { if (await h.has(`.tabbar [data-v="${v}"]`)) return h.tap(`.tabbar [data-v="${v}"]`); await h.tap('.tabbar [data-a="more"]'); await h.tap(`#modal [data-v="${v}"]`); },
      shot: async n => { if (SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOT}/week-${n}.png` }); } },
      cfg: (fn, arg) => p.evaluate(async ([src, arg]) => { const s = await import('/js/store.js'), u = await import('/js/util.js'); return (0, eval)('(' + src + ')')(s.S.cfg, s, u, arg); }, [fn.toString(), arg]) };
    try { await fn(h); } catch (e) { ok(false, name + ' — ' + e.message.split('\n').slice(0, 3).join(' ')); } await c.close();
  };
  const bar = p => p.evaluate(() => { const r = document.querySelector('#tabbar').getBoundingClientRect(); return { b: Math.round(r.bottom), vh: innerHeight, meta: document.querySelector('meta[name=viewport]').content }; });

  await part('привычка на неделю', async ({ p, has, text, tap, skip, load, go, cfg, shot }) => {
    await skip(); await go('habits'); await tap('[data-a="new-habit"]'); await p.fill('#m-title', 'Тренировка'); ok(await p.isVisible('#m-days') && !(await p.isVisible('#h-weekn')), 'сначала — по дням недели, как раньше');
    await p.selectOption('#m-week', '3'); ok(!(await p.isVisible('#m-days')) && await p.isVisible('#h-weekn'), 'выбрали «3 раза» — дни не спрашивает'); await shot('form'); await tap('[data-a="save-habit"]');
    ok(await cfg((c, s, u) => c.habits.length === 1 && c.habits[0].week === 3 && c.habits[0].since === u.key(u.today())), 'сохранилось');
    // Как будто привычка заведена три недели назад.
    await cfg((c, s, u) => { const d = u.key(u.addDays(u.today(), -21)); c.habits[0].since = d; c.hist.start = d; c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false }); s.save(); });
    await load(); await go('habits'); ok(/3 раза в неделю/.test(await text('#main')) && /0 из 3 за неделю/.test(await text('#main')), 'в списке видно, сколько сделано за неделю');
    await go('home'); ok(/0 из 3 за неделю/.test(await text('#home-habits')), 'на главной тоже'); await p.locator('#home-habits').scrollIntoViewIfNeeded(); await tap('#home-habits button[data-a="tog-habit"] >> nth=0'); ok(/1 из 3 за неделю/.test(await text('#home-habits')), 'отметка засчитана в неделю'); await shot('home');
    await tap('#home-habits button[data-a="tog-habit"] >> nth=0'); ok(/0 из 3/.test(await text('#home-habits')), 'отметка снимается');
    await go('habits'); await shot('list'); await tap('[data-a="edit-habit"] >> nth=0'); ok(await p.inputValue('#m-week') === '3', 'в форме — та же частота'); await p.selectOption('#m-week', ''); await tap('[data-a="save-habit"]'); ok(await cfg(c => !('week' in c.habits[0]) && !('since' in c.habits[0]) && c.habits[0].days.length === 7), 'можно вернуться к дням недели');
  });

  await part('адрес сервера', async ({ p, has, text, tap, skip, load, go, cfg, shot }) => {
    await skip(); await cfg(c => { c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '21:00', important: false }); }); await p.evaluate(u => localStorage.setItem('wa3:push', JSON.stringify({ url: u, device: 'd', akey: 'k', last: Date.now() })), SRV); await cfg((c, s) => s.save());
    await load(); ok(await cfg(c => c.srv) === SRV, 'адрес уже подключённого сервера записан в данные'); ok(/отключились/.test(await text('#ask-push')), 'браузер забыл подписку — главная говорит об этом'); await tap('[data-a="ask-push-on"]'); await p.waitForTimeout(300); ok(!(await has('#ask-push')), 'пока подключено — не спрашивает'); ok(!(await cfg(c => JSON.stringify(c).includes('"akey"'))), 'ключ устройства в данные не попал');
    await p.evaluate(() => localStorage.removeItem('wa3:push')); await load(); ok(/не подключено/.test(await text('#ask-push')), 'подключение пропало — главная говорит об этом'); await p.locator('#ask-push').scrollIntoViewIfNeeded(); await shot('lost');
    await go('notify'); ok(await p.inputValue('#push-url') === SRV, 'адрес уже стоит в поле');
    await go('home'); await tap('[data-a="ask-push-on"]'); await p.waitForTimeout(300); ok(!(await has('#ask-push')) && await p.evaluate(u => (JSON.parse(localStorage.getItem('wa3:push')) || {}).url === u, SRV), 'одно нажатие — снова подключено');
    await p.evaluate(() => localStorage.removeItem('wa3:push')); await load(); await tap('[data-a="ask-push-no"]'); await load(); ok(!(await has('#ask-push')), '«Не здесь» — больше не спрашивает'); await go('notify'); ok(await p.inputValue('#push-url') === SRV, 'а адрес остаётся');
  }, { push: true });

  await part('окно короче экрана', async ({ p, skip, shot }) => {
    await skip(); await p.waitForTimeout(700); const x = await bar(p); ok(x.vh === 873 && x.b === 873, `iPhone показывает 873 из 932: панель видна целиком (${x.b} из ${x.vh})`); ok(/viewport-fit=cover/.test(x.meta), 'настройка экрана возвращена'); await shot('short');
    await p.setViewportSize({ width: 430, height: 932 }); await p.waitForTimeout(500); const y = await bar(p); ok(y.b === 932, `экран снова полный — панель у края, полосы нет (${y.b})`);
    await p.setViewportSize({ width: 430, height: 873 }); await p.waitForTimeout(700); ok((await bar(p)).b === 873, 'сжалось снова — панель снова видна');
  }, { app: 932, h: 873 });

  await part('отпуск', async ({ p, has, text, tap, skip, load, go, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)); c.hist.start = d(-5); c.run = { from: d(-5), n: 0 }; c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false }); for (let i = 1; i <= 5; i++) c.log[d(-i)] = { s: {}, h: { v: 1 }, ok: 1 }; c.events.push({ id: 'e', title: 'Стоматолог', cat: 'other', type: 'activity', start: '10:00', end: '11:00', date: d(3), note: '' }); s.save(); });
    const D = n => p.evaluate(async n => { const u = await import('/js/util.js'); return u.key(u.addDays(u.today(), n)); }, n);
    await load(); await go('calendar'); ok(/Укажите даты заранее/.test(await text('#trips')), 'в «Календаре» есть «Отпуск»'); await tap('#trips [data-a="trip-new"]'); ok(/7 дней/.test(await text('#tr-note')) && /Стоматолог/.test(await text('#tr-note')), 'видно длину и что уже запланировано'); await shot('tripform');
    await p.fill('#tr-to', await D(1)); await tap('[data-a="tr-mode"][data-v="1"]'); await tap('[data-a="trip-ok"]'); ok(/от двух дней/.test(await text('#tr-err')), 'один день — это «День отдыха»');
    await p.fill('#tr-from', await D(0)); await p.fill('#tr-to', await D(4)); await tap('[data-a="tr-mode"][data-v="1"]'); await tap('[data-a="trip-ok"]'); ok(/5 дней · идёт сейчас/.test(await text('#trips')), 'отпуск в списке'); await p.locator('#trips').scrollIntoViewIfNeeded(); await shot('tripcal');
    await tap('.toast [data-a="undo-last"]'); ok(/Укажите даты заранее/.test(await text('#trips')), 'можно сразу отменить'); await tap('#trips [data-a="trip-new"]'); await p.fill('#tr-from', await D(0)); await p.fill('#tr-to', await D(4)); await tap('[data-a="tr-mode"][data-v="1"]'); await tap('[data-a="trip-ok"]');
    await load(); await go('home'); ok(/Отпуск по/.test(await text('#plan')) && /Хорошего отпуска/.test(await text('#main')) && !(await has('#streak-risk')), 'на главной — отпуск, серии ничего не грозит'); await shot('triphome'); await p.locator('#plan').scrollIntoViewIfNeeded(); await shot('tripplan');
    await tap('#plan [data-a="trip-edit"]'); ok(await p.isDisabled('#tr-from') && /Закончить сегодня/.test(await text('#modal')), 'начавшийся отпуск можно продлить или закончить'); await shot('tripedit'); await tap('[data-a="trip-del"]'); ok(!/Отпуск по/.test(await text('#plan')), 'закончили — обычный день');
    await tap('#plan [data-a="trip-new"]'); ok(await p.inputValue('#tr-from') === await D(0), 'из плана дня — сразу с этой датой'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
  }, { width: 390 });

  await part('отпуск без лишнего', async ({ p, has, text, tap, skip, load, go, cfg, shot, w }) => {
    await skip(); await cfg((c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)), r = (id, title, cat, start, end, days) => ({ id, title, cat, type: 'activity', start, end, note: '', remind: null, important: false, days, from: '', until: '', skip: [] }), A = [0, 1, 2, 3, 4, 5, 6], B = [1, 2, 3, 4, 5];
      c.hist.start = d(-5); c.run = { from: d(-5), n: 0 }; c.schedule.push(r('up', 'Подъём', 'routine', '07:00', '07:15', A), r('prep', 'Сборы на работу', 'routine', '07:30', '08:15', B), r('job', 'Работа', 'work', '09:00', '18:00', B), r('gym', 'Тренировка', 'sport', '19:00', '20:00', [1, 3, 5])); c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: A, remindAt: '', important: false }); for (let i = 1; i <= 5; i++) c.log[d(-i)] = { s: { up: 1, prep: 1, job: 1, gym: 1 }, h: { v: 1 }, ok: 1 }; s.save(); });
    const D = n => p.evaluate(async n => { const u = await import('/js/util.js'); return u.key(u.addDays(u.today(), n)); }, n), row = id => `.tr-i[data-v="${id}"]`;
    await load(); await go('calendar'); await tap('#trips [data-a="trip-new"]'); await p.fill('#tr-from', await D(0)); await p.fill('#tr-to', await D(6)); await tap('[data-a="trip-ok"]'); ok(/Отметьте, чего не будет/.test(await text('#tr-err')), 'пустой отпуск — понятная подсказка'); await p.evaluate(() => { document.querySelector('#modal .modal').scrollTop = 0; }); await shot('lite1');
    await tap('[data-a="tr-cat"][data-v="work"]'); ok(await p.isChecked(row('job') + ' [data-trc]') && !(await p.isChecked(row('up') + ' [data-trc]')), 'категория отмечает свои дела'); await p.check(row('prep') + ' [data-trc]'); await p.fill(row('job') + ' [data-f="t"]', 'Прогулка у моря'); await p.fill(row('job') + ' [data-f="s"]', '10:00'); await p.fill(row('job') + ' [data-f="e"]', '12:00');
    await p.locator(row('job')).scrollIntoViewIfNeeded(); await shot('lite2'); await tap('[data-a="tr-add"]'); await p.fill('#tr-own [data-f="t"]', 'Чтение'); await p.fill('#tr-own [data-f="s"]', '15:00'); await shot('lite3'); ok(await p.evaluate(() => { const m = document.querySelector('#modal .modal'); return m.scrollWidth <= m.clientWidth + 1; }), 'форма помещается по ширине');
    await tap('[data-a="trip-ok"]'); ok(/7 дней · идёт сейчас · без: Сборы на работу, Работа/.test(await text('#trips')), 'в списке видно, чего нет: ' + await text('#trips')); ok(await p.locator('.md.off').count() === 7, 'дни отпуска видны в календаре'); await p.waitForTimeout(300); await p.locator('#trips').scrollIntoViewIfNeeded(); await shot('lite4');
    await load(); await go('home'); const t = await text('#plan'); ok(/Подъём/.test(t) && /Прогулка у моря/.test(t) && /Чтение/.test(t) && /Тренировка/.test(t) && !/18:00/.test(t), 'план: остальное, замена и своё; работы нет'); await p.locator('#plan').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollTo(0, document.querySelector('#plan').getBoundingClientRect().top + scrollY - 10)); await shot('lite5');
    ok(!(await has('#plan [data-a="trip-new"]')) && await has('#plan [data-a="day-off"][data-v="sick"]'), 'в отпуске можно отметить болезнь');
    await tap('#plan [data-a="trip-edit"]'); ok(await p.isChecked(row('job') + ' [data-trc]') && await p.inputValue(row('job') + ' [data-f="t"]') === 'Прогулка у моря' && await p.inputValue('#tr-own [data-f="t"]') === 'Чтение', 'при изменении всё на месте'); await tap('[data-a="trip-del"]'); const e = await text('#plan'); ok(/Работа/.test(e) && !/Прогулка/.test(e), 'закончили — всё вернулось'); await tap('.toast [data-a="undo-last"]'); ok(/Прогулка/.test(await text('#plan')), 'и это можно отменить');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
  }, { width: 390, h: 844, at: '2027-01-08T08:30:00+02:00' });

  await part('число на иконке', async ({ p, tap, skip, load, go, cfg, shot }) => {
    const n = async () => { await p.waitForTimeout(400); return p.evaluate(() => window.__badge); }, box = () => p.evaluate(async () => (await (await (await caches.open('wa-badge')).match('./badge.json')).json()).n);
    await skip(); ok(await n() === 0, 'дел нет — числа нет'); await cfg((c, s) => { ['a', 'b', 'd'].forEach(id => c.habits.push({ id, title: 'Привычка ' + id, cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false })); s.save(); }); ok(await n() === 3, 'осталось три');
    await load(); await go('home'); await p.locator('#home-habits').scrollIntoViewIfNeeded(); await tap('#home-habits button[data-a="tog-habit"] >> nth=0'); ok(await n() === 2, 'отметили — стало два'); const t = Object.values(await box()); ok(t.length === 14 && t[0] === 2 && t[1] === 3, 'счёт на две недели лежит для закрытого приложения');
    await go('notify'); await p.locator('[data-f="badge"]').scrollIntoViewIfNeeded(); await shot('badge'); await p.locator('[data-f="badge"]').evaluate(e => e.click()); ok(await n() === 0 && !Object.keys(await box()).length, 'выключили — числа нет'); await load(); ok(await n() === 0 && !(await p.isChecked('[data-f="badge"]').catch(() => false)), 'и после перезапуска');
  }, { badge: true });

  // 31 декабря 2026 — четверг.
  await part('подсказка на неделю', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { const H = (id, title, week) => ({ id, title, cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false, week, since: u.key(u.addDays(u.today(), -10)) }); c.hist.start = u.key(u.addDays(u.today(), -10)); c.habits.push(H('a', 'Тренировка в зале', 3), H('b', 'Растяжка', 4), H('d', 'Чтение', 1)); s.save(); });
    await load(); const t = await text('#week-hint'); ok(/Растяжка\s+Осталось 4 раза за 4 дня, откладывать уже некуда/.test(t) && /Осталось 3 раза за 4 дня/.test(t) && !/Чтение/.test(t), 'четверг: видно, что пора, а с запасом — молчит'); await p.locator('#week-hint').scrollIntoViewIfNeeded(); await shot('hint'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
    await tap('#week-hint [data-a="tog-habit"] >> nth=0'); ok(!/Растяжка/.test(await text('#week-hint')) && await cfg((c, s, u) => c.log[u.key(u.today())].h.b === 1), '«Сделано» — отмечено, строка ушла'); await tap('[data-a="wk-hide"]'); await load(); ok(!(await has('#week-hint')), 'скрыли — сегодня больше не показывает');
  }, { width: 360, at: '2026-12-31T12:00:00+02:00' });

  await part('возвращение из отпуска', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)); c.hist.start = d(-12); c.run = { from: d(-12), n: 0 }; c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
      for (let i = 1; i <= 5; i++) c.log[d(-i)] = { s: {}, h: {}, off: 'rest', tr: 1 }; for (let i = 6; i <= 12; i++) c.log[d(-i)] = { s: {}, h: { v: 1 }, ok: 1 };
      ['Оплатить интернет', 'Позвонить маме', 'Разобрать почту', 'Записаться к врачу', 'Отчёт'].forEach((t, i) => c.tasks.push({ id: 't' + i, title: t, cat: 'other', priority: i === 4 ? 1 : 2, duration: 30, due: '', goalId: '', plan: { date: d(-3), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 })); s.save(); });
    await load(); const t = await text('#comeback'); ok(/С возвращением из отпуска/.test(t) && /Серия 7 дней на месте/.test(t) && /Накопилось 5/.test(t.replace(/\s+/g, ' ')), 'первый день: серия цела, видно, что накопилось'); await p.locator('#comeback').scrollIntoViewIfNeeded(); await shot('tripback'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
    const plan = () => cfg((c, s, u) => c.tasks.map(t => Math.round((u.parseKey(t.plan.date) - u.today()) / 864e5)).join()); await tap('[data-m="spread"]'); ok(await plan() === '0,1,1,2,0', 'разнесено по два в день, важное — сегодня'); ok(/Ничего не накопилось/.test(await text('#comeback')), 'список пуст');
    await tap('.toast [data-a="undo-last"]'); ok(await plan() === '-3,-3,-3,-3,-3', 'отмена возвращает всё'); await tap('[data-a="trip-back-ok"]'); await load(); ok(!(await has('#comeback')), '«Готово» — больше не показывает');
  }, { width: 360 });

  await part('держится ли изменение', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg((c, s) => { c.months = [{ id: '2026-12', a: { real: 'да' }, change: 'Ложиться до 23:00', done: '2026-12-31' }]; c.habits.push({ id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false }); s.save(); });
    await load(); ok(/Держится\?\s+Ложиться до 23:00/.test(await text('#change-ask')) && !(await has('#month-change')), 'через неделю главная спрашивает'); await p.locator('#change-ask').scrollIntoViewIfNeeded(); await shot('ask'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
    await tap('#change-ask [data-v="yes"]'); ok(!(await has('#change-ask')) && /8 января: держится/.test(await text('#month-change')), 'ответ записан'); await tap('.toast [data-a="undo-last"]'); ok(await has('#change-ask'), 'можно отменить');
    await tap('#change-ask [data-v="no"]'); ok(await p.inputValue('#ch-new') === 'Ложиться до 23:00', '«Нет» — предлагает сделать проще'); await shot('simpler'); await p.fill('#ch-new', 'Телефон на кухню в 23:00'); await tap('[data-a="ch-ok"]'); ok(/Телефон на кухню/.test(await text('#month-change')) && /упростили/.test(await text('#month-change')), 'новое изменение на главной');
    await load(); ok(await cfg(c => c.months[0].chk.length === 1 && c.months[0].chk[0].t === 'Ложиться до 23:00'), 'сохранилось, прежний текст цел');
  }, { width: 360, at: '2027-01-08T12:00:00+02:00' });

  await part('недели привычки', async ({ p, text, skip, load, go, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { const m = u.weekStart(u.today()), k = (w, i) => u.key(u.addDays(m, w * 7 + i)); c.hist.start = k(-9, 0); c.habits.push({ id: 'a', title: 'Силовая тренировка в зале', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '19:00', important: false, week: 3, since: k(-9, 0) }, { id: 'v', title: 'Вода', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
      [3, 1, 3, 2, 3, 3, 4, 1].forEach((n, i) => { for (let j = 0; j < n; j++) c.log[k(i - 7, j)] = { s: {}, h: { a: 1 } }; }); s.save(); });
    await load(); await go('habits'); ok(await p.locator('.hweeks').count() === 1 && await p.locator('.hweeks i').count() === 8, 'восемь недель, только у «N раз в неделю»'); ok(/Норма набрана: 5 из 7 недель · 3 недели подряд/.test(await text('#main')), 'сколько недель с нормой и подряд'); await shot('weeks');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.hweeks i')].every(e => e.getBoundingClientRect().width >= 18)), 'недели помещаются'); await go('stats'); ok(await p.locator('.hweeks').count() === 1, 'и в «Статистике»'); await p.locator('.hweeks').scrollIntoViewIfNeeded(); await shot('weekstats');
  }, { width: 360, at: '2027-01-08T12:00:00+02:00' });

  await part('четыре вместе', async ({ p, has, text, tap, skip, load, go, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)); c.hist.start = d(-30); c.months = [{ id: '2026-12', a: { real: 'да' }, change: 'Ложиться до 23:00', done: '2026-12-31' }]; c.habits.push({ id: 'v', title: 'Бег', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false });
      for (let i = 1; i <= 30; i++) c.log[d(-i)] = i % 7 === 3 ? { s: {}, h: {}, off: 'rest' } : { s: {}, h: i % 5 ? { v: 1 } : {}, ok: 1 };
      ['Оплатить интернет', 'Позвонить маме', 'Отчёт'].forEach((t, i) => c.tasks.push({ id: 't' + i, title: t, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: { date: d(-1), start: '' }, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 })); s.save(); });
    await load(); await p.locator('[data-a="ch-habit"]').scrollIntoViewIfNeeded(); await shot('chhabit'); await tap('[data-a="ch-habit"]'); ok(await p.inputValue('#m-title') === 'Ложиться до 23:00', 'форма привычки заполнена изменением'); await tap('[data-a="save-habit"]');
    ok(await cfg(c => c.habits.length === 2 && c.months[0].hab === c.habits[1].id) && /Отмечается в «Привычках»/.test(await text('#month-change')), 'изменение стало привычкой');
    await p.locator('.carry').scrollIntoViewIfNeeded(); await shot('spread'); const plan = () => cfg((c, s, u) => c.tasks.map(t => Math.round((u.parseKey(t.plan.date) - u.today()) / 864e5)).join()); await tap('[data-a="carry"][data-v="spread"]'); ok(await plan() === '0,0,1', 'просроченное разнесено: ' + await plan()); await tap('[data-a="carry-undo"]'); ok(await plan() === '-1,-1,-1', 'перенос отменён');
    await go('habits'); await tap('[data-a="edit-habit"][data-v="v"]'); await p.selectOption('#m-pause', '7'); await p.locator('#m-pause').scrollIntoViewIfNeeded(); await shot('pauseform'); await tap('[data-a="save-habit"]'); ok(/на паузе, вернётся 13 января/.test(await text('#main')) && await has('[data-a="hp-end"]'), 'привычка на паузе'); await shot('paused'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
    await go('home'); ok(!(await has('.habit.tap[data-v="v"]')), 'на главной её нет'); await go('habits'); await tap('[data-a="hp-end"]'); ok(await cfg(c => !c.habits[0].ps) && !(await has('[data-a="hp-end"]')), 'вернули');
    await go('year'); await p.locator('[data-a="share-year"]').scrollIntoViewIfNeeded(); await shot('yearbtn'); await p.evaluate(() => { navigator.canShare = undefined; }); const dl = p.waitForEvent('download', { timeout: 5000 }).catch(() => null); await tap('[data-a="share-year"]'); const f = await dl; ok(f && /winter-arc-year-2027-01\.png$/.test(f.suggestedFilename()), 'картинка года сохраняется'); if (f && SHOT) await f.saveAs(SHOT + '/week-yearpic.png');
  }, { width: 360, at: '2027-01-06T12:00:00+02:00' });

  await part('узкий экран', async ({ p, skip, go, tap, cfg, shot }) => {
    await skip(); await cfg((c, s, u) => { c.habits.push({ id: 'a', title: 'Силовая тренировка в зале', cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '19:00', important: false, week: 4, since: u.key(u.today()), min: '10 отжиманий' }); c.theme = { ...c.theme, mode: 'light' }; s.save(); });
    await go('home'); await go('habits'); await shot('narrow'); await tap('[data-a="edit-habit"]'); await shot('narrow-form'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '360 px: нет прокрутки вбок');
  }, { width: 360 });

  ok(!errs.length, 'ошибок страницы нет' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(res.join('\n')); const bad = res.filter(x => x.startsWith('FAIL')).length; console.log(`CHECKS ${res.length - bad} of ${res.length}`);
  await b.close(); server.close(); process.exit(bad ? 1 : 0);
})();
