// Браузерный тест этапа «Основа»: направления, минимум на день, серия «под угрозой» и срыв.
// Экран 430×932, Киев. Запуск: npm run e2e:grow.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8099, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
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
      quick: async t => { await p.fill('#q-in', t); await h.tap('[data-a="q-go"]'); }, shot: async n => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/grow-${n}.png` }); } },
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
  await part('направления', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await load(); ok(await has('#dirs-hint'), 'на главной — предложение выбрать направления'); await tap('[data-a="backup-later"]').catch(() => {});
    await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="dirs"]'); ok(/Выбрать первое/.test(await text()), 'пустой раздел объясняет, что делать'); await shot('empty');
    const add = async (t, link) => { await tap('.top [data-a="dir-new"]'); await p.fill('#d-title', t); await p.fill('#d-goal', 'Стать сильнее'); await p.fill('#d-why', 'Хочу больше сил'); await p.fill('#d-measure', '20 подтягиваний'); await tap('#d-mine [data-v="yes"]'); if (link) await tap(`#d-links [data-v="${link}"]`); };
    await tap('.top [data-a="dir-new"]'); await tap('[data-a="dir-save"]'); ok(/Назовите/.test(await text('#d-err')), 'пустая форма объясняет, чего не хватает'); await tap('#modal [data-a="close"]');
    await add('Тело', 'a'); await shot('form'); await tap('[data-a="dir-save"]'); ok(await cfg(c => c.dirs.length === 1 && c.habits[0].dir === c.dirs[0].id), 'направление сохранено, привычка связана');
    await add('Деньги'); await tap('[data-a="dir-save"]'); await add('Навык'); await tap('[data-a="dir-save"]'); await shot('dirs');
    await tap('.top [data-a="dir-new"]'); ok(/Уже три направления/.test(await text('#modal')), 'четвёртое — сначала освободить место'); await shot('full');
    await tap('#modal [data-a="dir-close"][data-m="arch"] >> nth=2'); ok(await has('#d-title'), 'место освободилось — открылась форма'); await tap('#modal [data-a="close"]');
    ok(await cfg(c => c.dirs.filter(d => d.state === 'active').length === 2), 'активных два, одно в архиве'); await p.click('#dir-arch summary'); await shot('arch');
    await tap('.tabbar [data-v="home"]'); ok(/Тело/.test(await text('#home-habits')), 'направление видно у привычки'); await tap('#home-habits .habit [data-v="b"].ck'); ok(!(await cfg(async c => (await import('/js/schedule.js')).streakInfo().met)), 'дело без направления день не засчитывает');
    await tap('#home-habits .habit [data-v="a"].ck'); ok(await cfg(async c => (await import('/js/schedule.js')).streakInfo().n === 21), 'одно действие по направлению — день засчитан'); await load(); ok(await cfg(c => c.dirs.length === 3), 'после перезапуска всё на месте'); await shot('home');
  });
  await part('нет настроения', async ({ p, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await load(); await tap('.ds-b[data-v="easy"]'); ok(await has('#ms-0'), 'минимумов ещё нет — открылся короткий список'); await tap('[data-a="min-save"]'); ok(await has('#ms-0'), 'пустой список не сохраняется');
    await p.fill('#ms-0', '10 минут'); await shot('sheet'); await tap('[data-a="min-save"]'); ok(/Минимальный день/.test(await text('.mood')), 'день переключён'); const id = await cfg(c => (c.habits.find(h => h.min) || c.schedule.find(x => x.min)).id); await shot('easy');
    await tap(`.ck[data-v="${id}"]`); ok(await cfg(async c => { const m = await import('/js/schedule.js'), u = await import('/js/util.js'); return m.streakInfo().n === 21 && Object.keys(c.log[u.key(u.today())].m).length === 1; }), 'минимум сделан — день засчитан'); ok(/День засчитан/.test(await text('.mood')), 'об этом сказано'); await shot('easydone');
    await tap('[data-a="mood-off"]'); ok(!(await has('.mood')), 'полный день возвращается');
    await tap('#home-habits .grow >> nth=0'); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="habits"]'); await tap('[data-a="edit-habit"] >> nth=0'); ok(await has('#m-min'), 'минимум есть в форме привычки'); await shot('habit');
  });
  const old = async (cfg, a, b) => cfg(`(c, s, u) => { const d = n => u.key(u.addDays(u.today(), n)); c.habits.forEach(h => { if (h.id === 'a') { h.dir = 'd1'; h.min = '10 минут'; } }); c.dirs = [{ id: 'd1', title: 'Тело', goal: 'g', why: 'w', measure: 'm', mine: 'yes', state: 'active', created: d(-20), closed: '' }]; c.run = { from: d(-${a}), n: 12 }; for (let i = 1; i <= ${b}; i++) delete c.log[d(-i)]; s.save(); }`);
  await part('под угрозой', async ({ p, w, has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await old(cfg, 1, 1); await load(); ok(/под угрозой: 12 дней/.test(await text('#streak-risk')), 'вчера пропуск — серия под угрозой'); ok(!(await has('#praise')), 'похвала не спорит с предупреждением'); await shot('risk');
    const a = await text('[data-left]'); await p.clock.runFor(125000); ok(a !== await text('[data-left]'), 'таймер идёт: ' + a + ' → ' + await text('[data-left]'));
    await tap('[data-a="do-min"]'); ok(await cfg(async c => (await import('/js/schedule.js')).streakInfo().n === 13), 'минимальное действие — стало 13'); ok(/Серия продолжается/.test(await text('#praise')), 'возвращение отмечено'); await shot('back');
    await tap('.toast [data-a]').catch(() => {}); ok(await has('#streak-risk'), 'отмена возвращает предупреждение');
  });
  await part('срыв', async ({ has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await old(cfg, 2, 2); await load(); ok(/Срыв. Серия: 0/.test(await text('#streak-lost')), 'два пропуска — срыв'); await shot('lost'); await tap('[data-a="streak-start"]'); ok(!(await has('#streak-lost')), 'старт убирает карточку'); await tap('#home-habits .ck[data-v="a"]'); ok(await cfg(async c => (await import('/js/schedule.js')).streakInfo().n === 1), 'первый день засчитан');
  });
  await part('долгий перерыв', async ({ has, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await old(cfg, 6, 6); await load(); ok(/Срыв. Серия: 0/.test(await text('#comeback')) && !(await has('#streak-lost')), 'после недели — одна карточка, а не две'); await shot('long'); await tap('[data-a="back-set"]'); await tap('[data-a="back-close"]').catch(() => {}); ok(!(await has('#streak-lost')), 'второй раз о срыве не говорится');
  });
  await part('уведомления', async ({ p, w, text, tap, skip, load, cfg, shot }) => {
    await skip(); await cfg(seed); await cfg(c => { Object.assign(c.settings.notify, { morning: '08:00', evening: '21:30' }); }); await cfg((c, s) => s.save()); await load(); await tap('.tabbar [data-a="more"]'); await tap('#modal [data-v="notify"]');
    const on = () => p.evaluate(() => [...document.querySelectorAll('.nrow input[type=checkbox]')].filter(e => e.checked).map(e => e.dataset.f).join()); ok(await on() === 'evening', 'из прежних двух работает одно: ' + await on());
    await p.locator('.nrow input[data-f="morning"][type=checkbox]').evaluate(e => e.click()); await w(); ok(await on() === 'morning' && await cfg(c => c.settings.notify.evening === '21:30'), 'включили другое — прежнее выключилось, время не потерялось'); await shot('notify');
  });
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); const f = res.filter(x => x.startsWith('FAIL')).length; process.exitCode = f ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + f);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
