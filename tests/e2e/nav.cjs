// Браузерный тест: нижняя панель и боковое меню стоят на месте при прокрутке (в том числе «отскоке»),
// после окна задачи и «клавиатуры», при смене высоты экрана, после поворота туда и обратно;
// последнее дело не закрыто панелью и таймером фокуса; нет прокрутки вбок.
// Запуск: npm run e2e (все темы: npm run e2e -- themes). Нужен Playwright с Chromium: npm i -D playwright && npx playwright install chromium.
// Это Chromium с размерами телефона, а не настоящий iPhone: поведение Safari он воспроизводит не полностью.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8090, URL = `http://localhost:${PORT}/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let old = null; // пустая конфигурация самого приложения, см. ниже
const res = []; const ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m);
const go = (p, t) => p.evaluate(t => { const e = document.createElement('button'); e.dataset.a = 'go'; e.dataset.v = t; document.body.append(e); e.click(); e.remove(); }, t);
const act = (p, a, ds = {}) => p.evaluate(([a, ds]) => { const e = document.createElement('button'); e.dataset.a = a; Object.assign(e.dataset, ds); document.body.append(e); e.click(); e.remove(); }, [a, ds]);
const SIZES = [[375, 812], [812, 375], [430, 932], [932, 430]];
const nav = p => p.evaluate(() => {
  const vis = e => e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
  const tb = document.querySelector('#tabbar'), sd = document.querySelector('#side'), e = vis(tb) ? tb : sd, r = e.getBoundingClientRect();
  return { which: e.id, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth };
});
const sc = p => p.evaluate(() => { const m = document.querySelector('#main'); return getComputedStyle(m).overflowY === 'auto' || getComputedStyle(m).overflowY === 'scroll' ? m : document.scrollingElement; }).catch(() => null);
const scrollBy = (p, y) => p.evaluate(y => { const m = document.querySelector('#main'); const s = /auto|scroll/.test(getComputedStyle(m).overflowY) ? m : document.scrollingElement; s.scrollTop += y; return s.scrollTop; }, y);
const scrollMax = p => p.evaluate(() => { const m = document.querySelector('#main'); const s = /auto|scroll/.test(getComputedStyle(m).overflowY) ? m : document.scrollingElement; return s.scrollHeight - s.clientHeight; });
const same = (a, b) => a.which === b.which && a.top === b.top && a.bottom === b.bottom && a.left === b.left;
const lastVisible = p => p.evaluate(() => {
  const tb = document.querySelector('#tabbar'), fb = document.querySelector('#focusbar');
  const cover = Math.min(getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect().top : innerHeight, fb && !fb.hidden ? fb.getBoundingClientRect().top : innerHeight);
  const L = [...document.querySelectorAll('#main .item, #main .habit, #main .btn')].filter(e => e.offsetParent); const last = L[L.length - 1];
  return last ? Math.round(last.getBoundingClientRect().bottom) <= Math.round(cover) : true;
});
(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch(); const errs = [];
  { const p = await b.newPage(); await p.goto(URL); old = await p.evaluate(async () => { const m = await import('/js/store.js'); const c = m.emptyConfig('e2e'); c.meta.created = Date.now() - 30 * 864e5; c.habits.push({ id: 'h1', title: 'Зарядка', days: [0, 1, 2, 3, 4, 5, 6], cat: 'other', remindAt: '', important: false }); return c; }); await p.close(); }
  const c = JSON.parse(JSON.stringify(old)); const T = new Date(); const K = T.getFullYear() + '-' + String(T.getMonth() + 1).padStart(2, '0') + '-' + String(T.getDate()).padStart(2, '0');
  for (let i = 0; i < 40; i++) c.tasks.push({ id: 'n' + i, title: 'Длинный список, дело ' + i, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: { date: K, start: String(6 + Math.floor(i / 3)).padStart(2, '0') + ':' + ['00', '20', '40'][i % 3] }, done: false, doneAt: 0, remind: null, important: false });
  const themes = process.argv[2] === 'themes' ? await (async () => { const p = await b.newPage(); await p.goto(URL); const L = await p.evaluate(async () => Object.keys((await import('/js/themes.js')).PRESETS)); await p.close(); return L; })() : ['cinematic'];
  for (const th of themes) await Promise.all(SIZES.map(async ([w, h]) => { // размеры — одновременно
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL);
    const cc = JSON.parse(JSON.stringify(c)); cc.theme = { ...(cc.theme || {}), preset: th };
    await p.evaluate(c => { localStorage.clear(); localStorage.setItem('wa3:root', JSON.stringify({ active: c.meta.id, list: [{ id: c.meta.id, name: 'x', updated: 1 }] })); localStorage.setItem('wa3:p:' + c.meta.id, JSON.stringify(c)); }, cc);
    await p.reload(); await p.waitForTimeout(400);
    const tag = `${th} ${w}x${h}`;
    for (const tab of ['home', 'tasks', 'schedule', 'calendar', 'habits', 'stats', 'settings']) {
      await go(p, tab); await p.waitForTimeout(120);
      const a = await nav(p); const max = await scrollMax(p);
      await scrollBy(p, 300); await p.waitForTimeout(50); const b1 = await nav(p);
      await scrollBy(p, 1e6); await p.waitForTimeout(50); const b2 = await nav(p);
      await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 2000); await p.waitForTimeout(80); const b3 = await nav(p); // «отскок» в конце
      const lv = await lastVisible(p);
      await scrollBy(p, -1e6); await p.mouse.wheel(0, -2000); await p.waitForTimeout(80); const b4 = await nav(p);
      const okAll = [b1, b2, b3, b4].every(x => same(a, x));
      if (!okAll || tab === 'home') ok(okAll, `${tag} ${tab}: навигация ${a.which} ${a.top}–${a.bottom} не двигается при прокрутке (прокрутки ${max}px)` + (okAll ? '' : ' ' + JSON.stringify([a, b1, b2, b3, b4])));
      ok(lv, `${tag} ${tab}: последний элемент списка не закрыт панелью`);
      ok(a.sw <= a.vw, `${tag} ${tab}: нет прокрутки вбок (${a.sw} > ${a.vw})`);
      if (a.which === 'tabbar') ok(a.bottom === a.vh, `${tag} ${tab}: панель прижата к низу (${a.bottom} из ${a.vh})`);
      else ok(a.top === 0 && a.bottom === a.vh, `${tag} ${tab}: боковое меню во всю высоту (${a.top}–${a.bottom} из ${a.vh})`);
    }
    // окно задачи: открыть, прокрутить страницу под ним, закрыть
    await go(p, 'tasks'); await scrollBy(p, 500); const before = await nav(p);
    await act(p, 'new-task'); await p.waitForTimeout(150); await p.click('[data-a="close"]'); await p.waitForTimeout(150);
    ok(same(before, await nav(p)) && await p.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden' || !document.body.style.overflow), `${tag}: после закрытия окна навигация на месте, прокрутка не заблокирована`);
    // прокручивается содержимое, страница стоит; «клавиатура» сдвинула страницу — после закрытия она на месте
    const pg = await p.evaluate(() => ({ y: scrollY, main: document.querySelector('#main').scrollTop }));
    ok(pg.y === 0 && pg.main > 0, `${tag}: прокручивается содержимое (${pg.main}px), страница на месте (${pg.y})`);
    await act(p, 'new-task'); await p.waitForTimeout(100); await p.focus('#m-title');
    await p.evaluate(() => { document.documentElement.style.overflow = 'visible'; document.body.style.position = 'static'; document.body.style.height = '200vh'; window.scrollTo(0, 120); });
    await p.evaluate(() => { document.documentElement.style.overflow = ''; document.body.style.position = ''; document.body.style.height = ''; document.activeElement.blur(); });
    await p.click('[data-a="close"]'); await p.waitForTimeout(200);
    const kb = await nav(p); ok(await p.evaluate(() => scrollY) === 0 && (kb.which === 'tabbar' ? kb.bottom === kb.vh : kb.bottom === kb.vh), `${tag}: после клавиатуры и закрытия окна нет пустой полосы (${kb.top}–${kb.bottom}/${kb.vh})`);
    // панель Safari спряталась/появилась — высота экрана меняется
    await p.setViewportSize({ width: w, height: h - 60 }); await p.waitForTimeout(150); const t1 = await nav(p);
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); const t2 = await nav(p);
    ok(t1.bottom === t1.vh && t2.bottom === t2.vh, `${tag}: при смене высоты экрана навигация у нижнего края (${t1.bottom}/${t1.vh}, ${t2.bottom}/${t2.vh})`);
    // таймер фокуса не закрывает последнее дело
    await go(p, 'tasks'); await p.waitForTimeout(100);
    await p.evaluate(() => { const b = document.querySelector('[data-a="fc-start"]'); if (b) b.click(); }); await p.waitForTimeout(200);
    await scrollBy(p, 1e6); await p.waitForTimeout(80);
    const fb = await p.evaluate(() => !document.querySelector('#focusbar').hidden);
    ok(await lastVisible(p), `${tag}: последнее дело видно${fb ? ' при открытом таймере фокуса' : ''}`);
    await p.evaluate(() => { const b = document.querySelector('#focusbar [data-a="fc-stop"]'); if (b) b.click(); });
    await go(p, 'tasks'); await scrollBy(p, 500);
    // поворот туда и обратно
    await p.setViewportSize({ width: h, height: w }); await p.waitForTimeout(250); const r1 = await nav(p);
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); const r2 = await nav(p);
    ok(same(before, r2) || (r2.bottom === r2.vh && r2.which === before.which), `${tag}: после поворота туда (${r1.which} ${r1.top}–${r1.bottom}/${r1.vh}) и обратно навигация на месте (${r2.top}–${r2.bottom})`);
    ok(r1.which === 'tabbar' ? r1.bottom === r1.vh : r1.top === 0 && r1.bottom === r1.vh, `${tag}: после поворота навигация на краю экрана`);
    if (th === themes[0]) await Promise.resolve();
    await ctx.close();
  }));
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await b.close(); server.close(); process.exitCode = res.some(x => x.startsWith('FAIL')) ? 1 : 0; console.log(res.filter(x => process.argv[3] === 'all' || x.startsWith('FAIL') || /home: навигация/.test(x)).join('\n')); console.log('CHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
})();
