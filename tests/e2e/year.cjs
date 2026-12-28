// Браузерный тест этапа 3: я через год, письмо себе, «Год назад / сейчас», карта года.
// Экран 430×932, Киев. Запуск: npm run e2e:year.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8103, URL = `http://localhost:${PORT}/`, SHOT = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), errs = [];
(async () => {
  await new Promise(r => server.listen(PORT, r)); const b = await chromium.launch();
  // Каждая часть — чистый браузер; шаг, который не нашёл свою кнопку, — провал этой проверки, а не всего теста.
  // data — память телефона из другой части: так проверяется «то же приложение, но позже».
  const part = async (name, fn, o = {}) => {
    const c = await b.newContext({ viewport: { width: o.width || 430, height: 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Europe/Kyiv', locale: 'ru-RU' }), p = await c.newPage();
    p.setDefaultTimeout(1500); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    if (o.data) await p.addInitScript(d => { if (!localStorage.getItem('__copied')) { Object.entries(JSON.parse(d)).forEach(([k, v]) => localStorage.setItem(k, v)); localStorage.setItem('__copied', '1'); } }, o.data);
    await p.clock.install({ time: new Date(o.at || '2026-12-25T11:20:00+02:00') });
    const w = async () => { await p.clock.runFor(500); await p.waitForTimeout(100); };
    const h = { p, w, has: s => p.evaluate(s => !!document.querySelector(s), s), text: s => p.evaluate(s => (document.querySelector(s) || { innerText: '' }).innerText, s || '#main'), tap: async s => { await p.click(s); await w(); },
      load: async () => { await p.goto(URL); await p.waitForSelector('#main .view'); await p.addStyleTag({ content: '#alarms{display:none!important}' }); await w(); },
      skip: async () => { await h.load(); if (await h.has('#intro')) await h.tap('[data-a="start-go"]'); await h.tap('[data-a="start-skip-all"]'); },
      go: async v => { await h.tap('.tabbar [data-a="more"]'); await h.tap(`#modal [data-v="${v}"]`); }, see: s => p.locator(s).scrollIntoViewIfNeeded(),
      memory: () => p.evaluate(() => JSON.stringify(localStorage)),
      shot: async n => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/year-${n}.png` }); } },
      cfg: (fn, arg) => p.evaluate(async ([src, arg]) => { const s = await import('/js/store.js'), u = await import('/js/util.js'); return (0, eval)('(' + src + ')')(s.S.cfg, s, u, arg); }, [fn.toString(), arg]) };
    try { await fn(h); } catch (e) { ok(false, name + ' — ' + e.message.split('\n').slice(0, 3).join(' ')); } await c.close();
  };
  // 20 дней привычек, два направления («Тело» связано с «Водой»), одна открытая задача.
  const seed = (c, s, u, dirs) => {
    const d = n => u.key(u.addDays(u.today(), n)), H = (id, t) => ({ id, title: t, cat: 'health', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '', important: false }), D = (id, title) => ({ id, title, goal: 'Цель: ' + title, why: 'w', measure: 'm', mine: 'yes', state: 'active', created: d(-20), closed: '' });
    c.run = null; c.habits = [H('a', 'Вода'), H('b', 'Чтение'), H('c', 'Растяжка')]; c.hist = { from: '', to: '', start: d(-20) }; c.meta.lastBackup = Date.now(); c.settings.season = { start: d(-20), end: d(69) };
    for (let i = 1; i <= 20; i++) c.log[d(-i)] = { s: {}, h: { a: 1, b: 1 } };
    c.tasks.push({ id: 't1', title: 'Позвонить в банк', cat: 'other', priority: 1, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, repeat: null, next: '', sub: [], spent: 0 });
    if (dirs) { c.dirs = [D('d1', 'Тело'), D('d2', 'Деньги')]; c.habits[0].dir = 'd1'; } s.save();
  };
  await part('я через год', async ({ p, has, text, tap, skip, load, go, cfg, shot }) => {
    await skip(); await cfg(seed, true); await load(); await go('year'); ok(/Описать/.test(await text('#future-card')) && /Написать письмо/.test(await text('#letter-card')), 'пустой раздел объясняет, с чего начать'); await shot('empty');
    await tap('[data-a="yr-fut"]'); await tap('[data-a="yr-fut-ok"]'); ok(/хотя бы на один/.test(await text('#y-err')), 'пустое описание не сохранить');
    await p.fill('#y-look', 'Сильная спина, сплю по 8 часов'); await p.fill('#y-money', 'Запас на три месяца'); await shot('futform'); await p.clock.runFor(1000);
    await load(); await go('year'); await tap('[data-a="yr-fut"]'); ok(/Сильная спина/.test(await p.inputValue('#y-look')), 'черновик не пропал после перезапуска'); await tap('[data-a="yr-fut-ok"]'); ok(/регулярно/.test(await text('#y-err')), 'просит написать, что делает регулярно');
    await p.fill('#y-do', 'Тренировка 3 раза в неделю, учёт расходов'); await p.fill('#y-time', 'до обеда главное'); await p.fill('#y-hard', 'Делаю маленький шаг'); await tap('[data-a="yr-fut-ok"]');
    ok((await p.$$('.yr-h')).length === 3 && await p.inputValue('.yr-h >> nth=0 >> [data-y="days"]') === 'three', 'из ответов — три привычки, частота угадана'); ok(!(await p.isVisible('#y-more')), 'больше трёх не предлагает'); await shot('habits');
    await tap('.yr-h >> nth=2 >> [data-a="yr-h-rm"]'); await p.selectOption('.yr-h >> nth=0 >> [data-y="dir"]', 'd1'); await p.selectOption('.yr-h >> nth=1 >> [data-y="dir"]', 'd2'); await p.fill('.yr-h >> nth=0 >> [data-y="min"]', '5 минут'); await tap('[data-a="yr-h-ok"]');
    ok(await cfg(c => c.habits.length === 5 && c.habits[3].dir === 'd1' && c.habits[3].min === '5 минут' && c.habits[3].days.length === 3 && c.habits[4].dir === 'd2'), 'привычки созданы и связаны с направлениями'); ok(/Учёт расходов/.test(await text('#future-card')), 'и видны в карточке');
    await tap('.toast [data-a="undo-last"]'); ok(await cfg(c => c.habits.length === 3 && !c.future.hab.length), 'отмена убирает только их');
    await tap('[data-a="yr-hab"]'); await tap('[data-a="yr-h-ok"]'); ok(await cfg(c => c.habits.length === 6), 'можно вернуться к привычкам позже'); await load(); await go('year'); await shot('future');
    await tap('[data-a="yr-fut"]'); await tap('#modal .card-h > [data-a="close"]'); ok(!(await has('.toast.back')), 'при закрытии нет ложного «не сохранено»');
  });
  await part('без направлений', async ({ p, text, tap, skip, load, go, cfg }) => {
    await skip(); await cfg(seed); await load(); await go('year'); await tap('[data-a="yr-fut"]'); await p.fill('#y-know', 'Английский'); await p.fill('#y-do', 'урок каждый день'); await tap('[data-a="yr-fut-ok"]');
    ok(/Ответы сохранены/.test(await text('#modal')), 'направлений нет — ответы сохранены, есть подсказка'); await tap('[data-a="yr-dirs"]'); ok(/Направления/.test(await text('#main h1')), 'и переход к направлениям');
  });
  let sealed = '';
  await part('письмо', async ({ p, has, text, tap, skip, load, go, see, cfg, shot, memory }) => {
    await skip(); await cfg(seed, true); await cfg((c, s) => { c.future = { a: { look: 'Сильная спина' }, made: '2026-12-25', hab: [] }; s.save(); }); await load(); await go('year');
    await tap('[data-a="yr-let"]'); await tap('[data-a="yr-let-ok"]'); ok(/пару строк/.test(await text('#y-err')), 'пустое письмо не запечатать');
    await p.fill('#y-text', 'Привет, это я.\nСейчас декабрь.'); await p.clock.runFor(1000); await tap('#modal .card-h > [data-a="close"]'); await load(); await go('year'); ok(/Продолжить письмо/.test(await text('#letter-card')), 'черновик письма ждёт');
    await tap('[data-a="yr-let"]'); ok(/это я/.test(await p.inputValue('#y-text')), 'и текст на месте'); await p.fill('#y-say', 'Пробежать 5 км\nОтложить на три месяца'); await shot('letter'); await tap('[data-a="yr-let-ok"]');
    const t = await text('#letter-card'); ok(/Откроется 25 декабря 2027/.test(t) && !/это я/.test(t), 'запечатано ровно на год, текст скрыт'); await see('#letter-card'); await shot('sealed');
    await tap('[data-a="yr-let"]'); await p.fill('#y-text', 'Привет, это снова я.'); await tap('[data-a="yr-let-ok"]'); ok(await cfg(c => c.letters.length === 1 && /снова/.test(c.letters[0].text) && c.letters[0].made === '2026-12-25'), 'в тот же день можно исправить');
    await tap('[data-a="yr-let-del"]'); ok(await cfg(c => !c.letters.length), 'удаляется'); await tap('.toast [data-a="undo-last"]'); ok(await cfg(c => c.letters.length === 1), 'и возвращается отменой'); sealed = await memory();
  });
  await part('письмо на следующий день', async ({ text, has, load, go }) => { await load(); await go('year'); ok(/осталось 364 дня/.test(await text('#letter-card')) && !(await has('[data-a="yr-let"]')) && !(await has('[data-a="yr-read"]')), 'на другой день не исправить и не прочитать'); }, { data: sealed, at: '2026-12-26T09:00:00+02:00' });
  await part('письмо через год', async ({ p, has, text, tap, load, go, see, cfg, shot }) => {
    await load(); await cfg((c, s, u) => { delete c.profile.back; for (let i = 1; i <= 200; i++) { const k = u.key(u.addDays(u.today(), -i)); if (i % 3) c.log[k] = { ...c.log[k], s: {}, h: { a: 1 }, ...(i % 4 ? { ok: 1 } : {}) }; } c.log[u.key(u.addDays(u.today(), -3))] = { s: {}, h: {}, off: 'rest' }; c.months = [{ id: '2027-06', a: { real: 'Встаю в семь' }, change: 'Меньше кофе', done: '2027-06-30' }]; s.save(); }); await load();
    ok(/Вам письмо/.test(await text('#letter-due')), 'через год главная говорит о письме'); await see('#letter-due'); await shot('due'); await tap('[data-a="yr-read"]'); const m = await text('#modal');
    ok(/это снова я/.test(m) && /Пробежать 5 км/.test(m) && /Сильная спина/.test(m), 'открываются письмо, обещания и описание себя'); ok(/было 67%, сейчас 2\d%/.test(m), 'среднее тогда и сейчас'); ok(/Тело: 1\d\d действи/.test(m) && /Встаю в семь/.test(m) && /Меньше кофе/.test(m), 'рядом сделанное и изменения'); await shot('read'); await see('#y-chg'); await shot('read2');
    await tap('#modal .acts [data-a="close"]'); ok(!(await has('#letter-due')), 'прочитано — карточка ушла'); await go('year'); ok(/прочитано/.test(await text('#letter-card')), 'письмо можно перечитать'); await see('#year-dirs'); await shot('map');
    ok(/1\d\d активн/.test(await text('#year-map')) && /Тело/.test(await text('#year-dirs')), 'карта года и итог по направлениям'); await tap('[data-a="yr-go"] >> nth=0'); ok(/Декабрь|декабрь/.test(await text('#year-map')) && /20 активных дней/.test(await text('#year-map')), 'прошлые 12 месяцев открываются');
  }, { data: sealed, at: '2027-12-25T09:00:00+02:00' });
  await part('письмо в полночь', async ({ text, load, cfg, skip }) => {
    await skip(); await cfg(seed); await cfg((c, s) => { c.letters = [{ id: 'l', made: '2025-12-25', open: '2026-12-25', text: 'т', say: '', read: '' }]; s.save(); }); await load(); ok(/Вам письмо/.test(await text('#letter-due')), 'письмо открывается по местной дате сразу после полуночи');
  }, { at: '2026-12-25T00:10:00+02:00' });
  await part('накопленное', async ({ text, tap, load, go, cfg, skip }) => {
    await skip(); await cfg(seed, true); await cfg((c, s) => { c.tasks[0].dir = 'd2'; c.tasks[0].done = true; c.tasks[0].doneAt = Date.now(); s.save(); }); await load(); await go('year'); const a = await text('#year-dirs'); ok(/Деньги\s+1 действие/.test(a), 'задача засчитана направлению');
    await tap('.tabbar [data-v="tasks"]'); await tap('[data-a="clear-done"]'); ok(await cfg(c => !c.tasks.length), 'выполненные убраны из списка'); await go('year'); ok(await text('#year-dirs') === a, 'и накопленное не уменьшилось');
    await cfg((c, s) => { c.features.year = false; s.save(); }); await load(); await tap('.tabbar [data-a="more"]'); ok(!/Мой год/.test(await text('#modal')), 'раздел отключается');
  });
  await part('узкий экран', async ({ p, tap, load, go, cfg, skip, shot }) => {
    await skip(); await cfg(seed, true); await cfg((c, s) => { c.theme.preset = 'light'; c.dirs[0].title = 'Тело и здоровье на весь следующий год'; c.future = { a: { look: 'Оченьдлинноесловобезпробеловкотороеможетсломатьширинуэкранателефона', do: 'Тренировка, чтение, расходы' }, made: '2026-12-25', hab: [] }; s.save(); }); await load(); await go('year');
    const wide = () => p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.card,.modal,.ymap')].map(e => e.scrollWidth - e.clientWidth))); ok(await wide() <= 0, 'раздел помещается по ширине'); await shot('n-main');
    await tap('[data-a="yr-hab"]'); ok(await wide() <= 0, 'окно привычек помещается'); await shot('n-habits');
  }, { width: 360 });
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); const f = res.filter(x => x.startsWith('FAIL')).length; process.exitCode = f ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + f);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
