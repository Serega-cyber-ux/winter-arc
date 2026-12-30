// Браузерный тест: путь нового пользователя в режиме «Просто» — старт, 3 дела, привычки, перезагрузка;
// затем перерыв 1 и 8 дней. Экран 430×932, Киев. Запуск: npm run e2e:new.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8093, URL = `http://localhost:${PORT}/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), SHOT = process.env.SHOTS;
(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Kyiv', locale: 'ru-RU' }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.clock.install({ time: new Date('2026-12-25T11:20:00+02:00') });
  const wait = async () => { await p.clock.runFor(500); await p.waitForTimeout(120); };
  const load = async () => { await p.goto(URL); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms{display:none!important}' }); await wait(); };
  const text = () => p.evaluate(() => document.querySelector('#main').innerText), click = async s => { await p.click(s); await wait(); }, has = s => p.evaluate(s => !!document.querySelector(s), s);
  const shot = async n => { if (SHOT) await p.screenshot({ path: `${SHOT}/new-${n}.png` }); };
  await load(); await click('[data-a="start-go"]'); await shot(1);
  ok(await has('#start') && !(await has('#plan')) && !(await has('#q-in')) && !(await has('.pline')), 'во время старта видна только карточка старта');
  ok(await has('#start [data-a="restore"]') && await has('#start [data-v="data"]'), 'восстановление и импорт доступны');
  await p.fill('#st-name', 'Тест'); await click('[data-a="start-next"]'); await click('[data-a="start-next"]');
  await click('[data-v="Зарядка"]'); await click('[data-v="Вода 2 литра"]'); await click('[data-a="start-next"]');
  await load(); ok(/Шаг 4 из 5/.test(await text()), 'перезагрузка посреди старта: тот же шаг');
  await click('[data-a="start-skip"]'); await shot(2); await click('[data-a="start-next"]'); ok(await has('#tour') && !(await has('#plan')), 'после старта — знакомство'); await click('#tour [data-a="tour-end"]');
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#side [data-a="go"][data-v]')].map(e => e.dataset.v));
  ok(!['goals', 'journal', 'trackers', 'look'].some(t => tabs.includes(t)) && ['home', 'schedule', 'tasks', 'habits', 'calendar', 'stats', 'season', 'notify', 'data', 'settings'].every(t => tabs.includes(t)), 'режим «Просто»: ' + tabs.join(', '));
  ok(!(await has('[data-a="backup-one"]')), 'просьбы о копии сразу после старта нет');
  for (const q of ['сегодня 18:00 тренировка', 'купить продукты сегодня', 'завтра 10:00 врач']) { await p.fill('#q-in', q); await click('[data-a="q-go"]'); const f = await p.$('#modal .acts .p'); if (f) { await f.click(); await wait(); } }
  await click('#home-habits .ck'); await shot(3);
  const cfg = () => p.evaluate(async () => { const { S } = await import('/js/store.js'); return { n: S.cfg.tasks.length + S.cfg.events.length, h: S.cfg.habits.length, m: Object.values(S.cfg.log).reduce((s, d) => s + Object.keys(d.h).length, 0), mode: S.cfg.profile.mode, off: S.cfg.features.journal }; });
  const was = await cfg(); ok(was.n === 3 && was.h === 2 && was.m === 1, '3 дела, 2 привычки, 1 отметка: ' + JSON.stringify(was));
  await load(); ok(JSON.stringify(await cfg()) === JSON.stringify(was) && !(await has('#start')), 'после перезагрузки всё на месте, старт не повторяется');
  const top = await p.evaluate(() => ['#q-in', '#nownext', '#plan', '#home-habits'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top)));
  ok(top.every((y, i) => !i || y > top[i - 1]) && top[2] < 700, 'порядок и план без прокрутки: ' + top.join(' < '));
  await p.fill('#q-in', 'завтра вечером кино'); await click('[data-a="q-go"]'); ok(await has('#modal #m-title'), 'непонятная фраза открывает форму'); await click('#modal [data-a="close"]');
  await p.fill('#q-in', 'послезавтра 12:00 обед с Аней'); await click('[data-a="q-go"]'); ok(!(await has('#modal #m-title')) && await has('[data-a="q-edit"]'), 'понятная сохранена сразу'); await shot(5); await click('[data-a="undo-last"]'); ok((await cfg()).n === 3, '«Отменить» убирает её');
  await click('[data-a="search"]:visible'); await p.fill('#s-in', 'ТРЕНИР'); await wait(); await shot(6); await click('[data-a="s-open"]'); ok(await p.inputValue('#m-title') === 'Тренировка', 'поиск открывает запись'); await click('#modal [data-a="close"]');
  await p.setViewportSize({ width: 932, height: 430 }); await wait(); await shot(7);
  const land = await p.evaluate(() => { const L = [...document.querySelectorAll('#side .nav-btn')].map(b => { const s = b.querySelector('span'), t = getComputedStyle(s, '::before'); const r = document.createElement('span'); r.style.cssText = 'position:absolute;white-space:nowrap;font:' + t.font; r.textContent = s.dataset.s; document.body.append(r); const w = r.getBoundingClientRect().width; r.remove(); return { n: s.dataset.s, shown: t.content.includes(s.dataset.s), fits: w <= b.clientWidth }; }), sd = document.querySelector('#side'); sd.scrollTop = 1e5; const last = [...sd.querySelectorAll('.nav-btn')].at(-1).getBoundingClientRect(); return { bad: L.filter(x => !x.shown || !x.fits).map(x => x.n), n: L.length, last: last.bottom <= innerHeight && last.top >= 0 }; });
  ok(!land.bad.length && land.n > 8 && land.last, 'горизонтально: подписи видны и помещаются, меню прокручивается до конца ' + JSON.stringify(land)); await p.setViewportSize({ width: 430, height: 932 });
  await p.clock.setSystemTime(new Date('2026-12-26T11:20:00+02:00')); await load(); ok(!(await has('#comeback')), 'через 1 день карточки возвращения нет');
  await p.clock.setSystemTime(new Date('2027-01-02T11:20:00+02:00')); await load(); ok(/С возвращением/.test(await text()) && /эти 7 дней/.test(await text()), 'через 8 дней — карточка возвращения (7 пропущенных дней)'); await shot(4);
  for (const v of ['mark', 'rest', 'sick', 'none', 'keep']) { if (v !== 'keep') await click('[data-a="back-more"]'); await click(`[data-a="back-set"][data-v="${v}"]`); const one = !/С возвращением/.test(await text()); await load(); const two = await has('[data-a="back-undo"]'); await click('[data-a="back-undo"]'); ok(one && two && /С возвращением/.test(await text()), `«${v}»: выбор, перезагрузка, отмена`); }
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); process.exitCode = res.some(x => x.startsWith('FAIL')) ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
