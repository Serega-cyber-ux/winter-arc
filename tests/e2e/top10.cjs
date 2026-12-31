// Браузерный тест первой десятки правок: вступление, черновик окна, праздник 100%, просьбы об уведомлениях и экране «Домой»,
// задачи без даты, ошибка у поля, файл копии, конец сезона. Экран 430×932, Киев. Запуск: npm run e2e:top.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8097, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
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
      quick: async t => { await p.fill('#q-in', t); await h.tap('[data-a="q-go"]'); if (await p.$('[data-a="nt-save"]')) await h.tap('[data-a="nt-save"]'); }, shot: async n => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/top-${n}.png` }); } },
      cfg: fn => p.evaluate(async src => { const s = await import('/js/store.js'), u = await import('/js/util.js'); return (0, eval)('(' + src + ')')(s.S.cfg, s, u); }, fn.toString()) };
    try { await fn(h); } catch (e) { ok(false, name + ' — ' + e.message.split('\n')[0]); } await c.close();
  };
  await part('5. вступление', async ({ p, load, has, text, tap, shot }) => {
    await load(); await shot('intro'); const t = await text();
    ok(await has('#intro') && /WINTER ARC/i.test(t) && /90 дней/.test(t) && !(await has('#st-name')), '5. первый экран говорит, что это и зачем, и не спрашивает имя');
    ok(await has('#intro [data-a="restore"]') && await has('[data-a="start-skip-all"]'), '5. восстановить копию и пропустить можно сразу');
    await tap('[data-a="start-go"]'); ok(await has('#st-name') && /Шаг 1 из 5/.test(await text()), '5. «Начать» ведёт к первому шагу');
    await p.fill('#st-name', 'Оля'); await tap('[data-a="start-next"]'); await load(); ok(/Шаг 2 из 5/.test(await text()), '5. перезагрузка: старт продолжается, вступления нет');
  });
  await part('2. черновик', async ({ p, w, has, tap, skip, shot, cfg }) => {
    await skip(); await tap('.tabbar [data-v="schedule"]');
    const open = async () => { await tap('#main [data-a="new-event"]'); await tap('[data-a="m-kind"][data-v="sched"]'); await tap('#m-days button.on'); await p.fill('#m-title', 'Йога'); await p.fill('#m-start', '18:00'); await tap('#m-days [data-v="1"]'); };
    const kept = async () => (await has('#modal #m-title')) && (await p.inputValue('#m-title')) === 'Йога' && (await p.inputValue('#m-start')) === '18:00' && (await has('#m-days [data-v="1"].on'));
    await open(); await p.mouse.click(200, 5); await w(); ok(!(await has('#modal .modal')) && await has('[data-a="form-back"]'), '2. нажал мимо окна — закрылось, есть «Вернуть»'); await shot('draft');
    await tap('[data-a="form-back"]'); ok(await kept(), '2. «Вернуть»: название, время и день на месте');
    await p.keyboard.press('Escape'); await w(); await tap('[data-a="form-back"]'); ok(await kept(), '2. то же после Escape');
    await p.evaluate(() => history.back()); await w(); ok(!(await has('#modal .modal')) && await has('#main .view') && p.url().startsWith(URL), '2. «Назад» закрывает окно и не уводит из приложения');
    await tap('[data-a="form-back"]'); ok(await kept(), '2. и после «Назад» текст возвращается');
    await tap('[data-a="save-item"]'); ok(await cfg(c => c.schedule.length === 1 && c.schedule[0].title === 'Йога' && c.schedule[0].days.join() === '1'), '2. возвращённая форма сохраняется');
    await tap('#main [data-a="new-event"]'); await p.keyboard.press('Escape'); await w(); ok(!(await has('[data-a="form-back"]')), '2. пустая форма закрывается без вопросов');
    await open(); await tap('#modal .acts [data-a="close"]'); ok(!(await has('[data-a="form-back"]')), '2. «Отмена» — осознанное закрытие, без «Вернуть»');
  });
  await part('9. ошибка', async ({ p, tap, skip, shot, text }) => {
    await skip(); await tap('.tabbar [data-v="schedule"]'); await tap('#main [data-a="new-event"]'); await tap('[data-a="m-kind"][data-v="sched"]'); await tap('#m-days button.on'); await p.fill('#m-title', 'Без дней'); await tap('[data-a="save-item"]'); await shot('error');
    const g = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), e = r('#m-err'); return { hid: document.querySelector('#m-err').hidden, top: e.top, bot: e.bottom, acts: r('#modal .acts').top, days: r('#m-days').bottom }; });
    ok(!g.hid && g.top >= 0 && g.bot <= g.acts && g.top - g.days < 30 && g.top >= g.days - 1, '9. «Выберите день» — сразу под днями недели, не под кнопками ' + JSON.stringify(g));
    await tap('#m-days [data-v="2"]'); await tap('#m-more summary'); await p.fill('#m-from', '2026-12-30'); await p.fill('#m-until', '2026-12-01'); await tap('[data-a="save-item"]');
    ok(/раньше даты начала/.test(await text('#m-err')) && await p.evaluate(() => { const e = document.querySelector('#m-err').getBoundingClientRect(); return e.bottom <= document.querySelector('#modal .acts').getBoundingClientRect().top + 1 && e.top > 0; }), '9. другая ошибка — у своего поля и видна');
  });
  await part('3. праздник', async ({ p, w, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg((c, s) => { c.habits.push({ id: 'a', title: 'Зарядка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }, { id: 'b', title: 'Чтение', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); s.save(); });
    await load(); await tap('#home-habits [data-v="a"]'); ok(/Первый шаг/.test(await text('#party')) && !/Идеальный день/.test(await text('#party')), '3. самая первая отметка — значок «Первый шаг», но не «Идеальный день»'); await tap('#party');
    await tap('#home-habits [data-v="b"]'); await shot('party'); const t = await text('#party'); ok(/Идеальный день/.test(t) && /Первый идеальный день/.test(t), '3. 100%: «Идеальный день» и новый значок: ' + t.replace(/\s+/g, ' '));
    await tap('#party'); ok(!(await has('#party')), '3. закрывается нажатием');
    await tap('#home-habits [data-v="b"]'); await tap('#home-habits [data-v="b"]'); ok(!(await has('#party')), '3. снял и поставил отметку — второй раз не празднуем');
    for (const d of ['26', '27']) { await p.clock.setSystemTime(new Date(`2026-12-${d}T11:20:00+02:00`)); await load(); await tap('#home-habits [data-v="a"]'); await tap('#home-habits [data-v="b"]'); if (d === '26') { await p.clock.runFor(9000); await w(); ok(!(await has('#party')), '3. исчезает сам'); } }
    const s = await text('#party'); ok(/3 дня подряд/.test(s) && /Серия 3 дня/.test(s), '3. третий день: серия и значок «Серия 3 дня»: ' + s.replace(/\s+/g, ' '));
  }, { perm: 'granted' });
  await part('6. уведомления', async ({ p, has, tap, skip, load, quick, shot, text }) => {
    await skip(); await quick('купить молоко'); ok(!(await has('#ask-notify')), '6. без напоминаний не спрашивает');
    await quick('напомни выпить таблетку в 21:30'); await shot('notify'); ok(await has('#ask-notify') && /закрыт/.test(await text('#ask-notify')), '6. первое напоминание — просьба включить уведомления, честно про закрытое приложение');
    await load(); ok(await has('#ask-notify'), '6. просьба не теряется после перезапуска');
    await tap('#ask-notify [data-a="ask-yes"]'); ok(await p.evaluate(() => window.__asked) === 1 && !(await has('#ask-notify')), '6. «Включить» спрашивает разрешение и убирает просьбу');
  });
  await part('6. не сейчас', async ({ p, has, tap, skip, load, quick }) => {
    await skip(); await quick('напомни выпить таблетку в 21:30'); await tap('#ask-notify [data-a="ask-no"]'); await load(); ok(!(await has('#ask-notify')), '6. «Не сейчас» — больше не просит');
    await p.clock.setSystemTime(new Date('2027-01-10T11:20:00+02:00')); await load(); await quick('напомни выпить таблетку в 21:30'); ok(await has('#ask-notify'), '6. через две недели напомнит ещё раз');
  });
  await part('6. запрещены', async ({ has, skip, quick, text }) => { await skip(); await quick('напомни выпить таблетку в 21:30'); ok(await has('#ask-notify') && /запрещены/.test(await text('#ask-notify')), '6. запрещённые уведомления — сказано, что делать'); }, { perm: 'denied' });
  await part('7. экран «Домой»', async ({ p, has, tap, skip, load, cfg, shot, text }) => {
    await skip(); ok(!(await has('#ask-install')), '7. до первой отметки не просит');
    await cfg((c, s) => { c.habits.push({ id: 'a', title: 'Зарядка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); s.save(); }); await load(); await tap('#home-habits [data-v="a"]'); if (await has('#party')) await tap('#party');
    ok(await has('#ask-install'), '7. после первой отметки предлагает поставить на экран «Домой»'); await tap('#ask-install [data-a="ins-how"]'); await shot('install'); const t = await text('#modal');
    ok(/Поделиться/.test(t) && /Add to Home Screen/.test(t) && await has('#modal svg'), '7. инструкция с картинкой, по-русски и по-английски'); ok(/копи/i.test(t) && await has('#modal [data-a="backup-one"]'), '7. предупреждает: данные переносятся копией');
    await tap('#modal [data-a="close"]'); await tap('#ask-install [data-a="ins-no"]'); await load(); ok(!(await has('#ask-install')), '7. «Не сейчас» — убирает');
  }, { ua: IOS, perm: 'none' });
  await part('7. установлено', async ({ has, tap, skip, load, cfg }) => { await skip(); await cfg((c, s) => { c.habits.push({ id: 'a', title: 'Зарядка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); s.save(); }); await load(); await tap('#home-habits [data-v="a"]'); ok(!(await has('#ask-install')), '7. уже на экране «Домой» — не просит'); }, { ua: IOS, app: true });
  await part('8. без даты', async ({ has, tap, skip, quick, text, cfg, shot }) => {
    await skip(); await quick('купить молоко'); await shot('nodate'); ok(/купить молоко/i.test(await text('#nodate')), '8. задача без даты видна на главной');
    ok(await has('.toast.act [data-a="q-today"]') && /без даты/i.test(await text('#toasts')), '8. в сообщении — куда попала и «На сегодня»');
    for (const t of ['купить хлеб', 'купить сыр', 'купить чай']) await quick(t); ok((await text('#nodate')).match(/купить/gi).length === 3 && await has('#nodate [data-a="go"][data-v="tasks"]'), '8. видны три, остальные — в «Задачах»');
    await tap('#nodate [data-a="plan-today"]'); ok(await cfg(c => c.tasks.filter(t => t.plan).length === 1), '8. «На сегодня» ставит в план');
    await tap('#nodate .ck'); ok(await cfg(c => c.tasks.filter(t => t.done).length === 1), '8. можно отметить сразу');
  });
  await part('нажатие на «+»', async ({ p, w, skip, load, cfg }) => {
    await skip(); await cfg((c, s) => { localStorage.setItem('wa3:q-used', '9'); s.save(); }); await load(); await p.waitForTimeout(900); await p.focus('#q-in'); await w(); const y = () => p.evaluate(() => document.querySelector('#plan').getBoundingClientRect().top), a = await y();
    const r = await p.evaluate(() => { const r = document.querySelector('[data-a="q-go"]').getBoundingClientRect(); return [r.left + 20, r.top + 20]; }); await p.mouse.move(...r); await p.mouse.down(); const b2 = await y(); await p.mouse.up(); ok(a === b2, 'экран не подпрыгивает под пальцем на «+»: ' + a + ' = ' + b2);
  });
  await part('4. копия', async ({ p, tap, skip, cfg }) => {
    await skip(); await cfg((c, s) => { c.meta.name = 'Зима Сергея'; s.save(); }); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-a="go"][data-v="data"]');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#main [data-a="backup-one"]')]); ok(d.suggestedFilename() === 'winter-arc-zima-sergeya-2026-12-25.json', '4. имя файла: ' + d.suggestedFilename());
  });
  await part('10. конец сезона', async ({ p, has, tap, skip, load, cfg, text, shot }) => {
    await skip(); await cfg((c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)); c.hist.start = d(-95); c.settings.season = { start: d(-91), end: d(-2) }; c.habits.push({ id: 'a', title: 'Зарядка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); for (let i = -91; i < 0; i++) if (i % 3 || i > -40) s.dayLog(d(i), true).h.a = 1; s.save(); });
    await load(); await shot('finale'); const t = await text('#modal'); ok(/Сезон пройден/.test(t) && /90/.test(t) && /Лучшая неделя/.test(t) && /первый этап/i.test(t), '10. итог сезона на весь экран: ' + t.replace(/\s+/g, ' ').slice(0, 200));
    await tap('#modal [data-a="close"]'); await load(); ok(!(await has('#modal .modal')) && await has('#season-end') && !/90 из 90/.test(await text()), '10. второй раз сам не открывается, на главной — карточка итогов');
    await shot('season-end'); await tap('#season-end [data-a="fin-open"]'); await tap('#modal [data-a="fin-new"]'); await tap('#modal [data-a="fin-save"]');
    ok(await cfg(c => c.settings.season.start === '2026-12-25' && c.settings.season.end === '2027-03-24' && Object.keys(c.log).length > 50) && !(await has('#season-end')) && /день сезона 1 из 90/.test((await text()).replace(/\s+/g, ' ')), '10. новый сезон — с сегодня, 90 дней, прошлые отметки целы');
    await tap('[data-a="undo-last"]'); ok(await has('#season-end'), '10. «Отменить» возвращает прошлый сезон');
  }, { perm: 'granted' });
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); const f = res.filter(x => x.startsWith('FAIL')).length; process.exitCode = f ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + f);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
