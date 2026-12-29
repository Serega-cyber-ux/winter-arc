// Браузерный тест челленджа с друзьями: два человека, приложение и настоящий код сервера. Запуск: npm run e2e:friends.
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8094, URL_ = `http://localhost:${PORT}/`, SRV = 'http://localhost:8095';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const site = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
const res = [], ok = (c, m) => res.push((c ? 'OK   ' : 'FAIL ') + m), SHOT = process.env.SHOTS;
(async () => {
  const { default: worker } = await import('../../server/src/index.js'), { makeD1 } = await import('../../server/test/d1mock.js'), env = { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' };
  const back = http.createServer((q, s) => { let b = ''; q.on('data', d => { b += d; }).on('end', async () => { const r = await worker.fetch(new Request(SRV + q.url, { method: q.method, headers: { 'content-type': 'application/json', origin: URL_ }, body: b || undefined }), env); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text()); }); });
  await new Promise(r => site.listen(PORT, r)); await new Promise(r => back.listen(8095, r));
  const br = await chromium.launch(), errs = [];
  const person = async (w, h, url) => { const c = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +process.env.SCALE || 1, serviceWorkers: 'block', locale: 'ru-RU' }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(url); await p.addStyleTag({ content: '#alarms{display:none!important}' }); await p.waitForTimeout(400); return p; };
  const go = p => p.evaluate(() => { const e = document.createElement('button'); e.dataset.a = 'go'; e.dataset.v = 'season'; document.body.append(e); e.click(); e.remove(); });
  const card = p => p.evaluate(() => document.querySelector('#friends').innerText), shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/fr-${n}.png` }); } };
  const act = async (p, s) => { await p.click(s); await p.waitForTimeout(500); };
  const A = await person(430, 932, URL_); await A.click('[data-a="start-skip-all"]');
  await A.evaluate(async () => { const s = await import('/js/store.js'); s.S.cfg.features = {}; s.S.cfg.habits.push({ id: 'h', title: 'Тайная привычка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); s.save(); });
  await go(A); await act(A, '[data-a="fr-new"]'); await A.fill('#fr-name', 'Аня'); await A.fill('#fr-srv', SRV); await act(A, '[data-a="fr-create"]');
  ok(/Ссылка действует до/.test(await card(A)), 'группа создана, есть ссылка');
  const link = await A.evaluate(async () => { const f = await import('/js/friends.js'); return f.linkOf(f.group()); });
  const B = await person(430, 932, link);
  ok(await B.inputValue('#fr-link') === link && !(await B.evaluate(() => location.hash)), 'ссылка открывает окно входа, секрет убран из адреса'); await shot(B, 1);
  await B.selectOption('#fr-lvl', 'plan'); await B.fill('#fr-name', 'Боря'); await act(B, '[data-a="fr-join"]'); ok(/Заявка отправлена/.test(await card(B)) && !/Аня/.test(await card(B)), 'до подтверждения никого не видно');
  await B.evaluate(() => { document.querySelector('[data-a="go"][data-v="home"]').click(); }); await act(B, '[data-a="start-skip-all"]'); await go(B); ok(await B.$('#friends') !== null, 'после старта в «Просто» карточка осталась');
  await act(A, '#friends [data-a="fr-now"]'); await shot(A, 2); await act(A, '[data-a="fr-ok"]');
  await A.evaluate(async () => { const s = await import('/js/store.js'), u = await import('/js/util.js'); s.dayLog(u.key(u.today()), true).h.h = 1; s.save(); }); await act(A, '#friends [data-a="fr-now"]');
  await act(B, '[data-a="fr-now"]'); const t = await card(B); ok(/Аня/.test(t) && /100%/.test(t) && !/Тайная/.test(t), 'друг видит имя, процент и серию'); await shot(B, 3); await shot(A, 4);
  await act(A, '#friends .fr-h'); await act(B, '.fr .fr-h'); const D = await card(B); ok(/привычки/.test(D) && /неделя/.test(D) && !/Тайная/.test(D), '«Цифры»: подробности без названий'); await shot(B, 5);
  await act(A, '#friends .fr-h[aria-expanded=false]'); await A.selectOption('#fr-see', 'plan'); await A.waitForTimeout(600); await act(B, '[data-a="fr-now"]'); ok(/Тайная привычка/.test(await card(B)), 'разрешил «План дня» — видно, что сделано'); await shot(B, 6); await shot(A, 7);
  await act(A, '[data-a="fr-add"]'); await act(A, '[data-a="fr-new"]'); await A.fill('#fr-ttl', 'Спортзал'); await A.fill('#fr-name', 'Анна'); await act(A, '[data-a="fr-create"]'); let two = await card(A); ok(/Спортзал/.test(two) && /Боря/.test(two) && await A.locator('#friends .fr').count() === 1, 'вторая группа: обе вкладки, участники отдельно'); await shot(A, 8);
  const lv = await A.evaluate(async () => (await import('/js/friends.js')).groups().map(g => g.lvl).join()); ok(lv === 'plan,nums', 'показ новой группы — из её окна, а не из карточки прежней: ' + lv);
  await act(A, '#friends [data-a="fr-tab"][aria-pressed=false]'); ok(await A.locator('#friends .fr').count() === 2, 'переключились на первую группу — участники на месте');
  for (const [w, h] of [[320, 568], [932, 430], [1280, 800]]) { await A.setViewportSize({ width: w, height: h }); await A.waitForTimeout(150); ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#friends *')].every(e => e.getBoundingClientRect().right <= innerWidth)), `${w}×${h}: ничего не вылезает`); }
  await B.reload(); await B.waitForTimeout(600); await go(B); ok(/Аня/.test(await card(B)), 'после перезагрузки группа на месте');
  await act(B, '[data-a="fr-leave"]'); ok(/Создать группу/.test(await card(B)) && env.DB.raw.prepare('SELECT count(*) AS n FROM grp_members').get().n === 2, 'выход удалил запись на сервере, остались две записи Ани');
  // Как у Даны: два синхронизированных устройства, на каждом вошли отдельно.
  const sync = (p, f, a) => p.evaluate(async ([f, a]) => { const { sync } = await import('/js/syncapp.js'); return sync[f](...a); }, [f, a]), n = () => env.DB.raw.prepare("SELECT count(*) AS n FROM grp_members WHERE grp = (SELECT id FROM grp ORDER BY created LIMIT 1)").get().n, base = n();
  const D1 = await person(430, 932, URL_); await D1.click('[data-a="start-skip-all"]'); const D2 = await person(430, 932, URL_); await D2.click('[data-a="start-skip-all"]');
  const enter = async p => { await p.evaluate(async l => (await import('/js/friends.js')).joinDialog(l), link); await p.fill('#fr-name', 'Дана'); await act(p, '[data-a="fr-join"]'); };
  await D1.evaluate(async () => { const s = await import('/js/store.js'); s.S.cfg.habits.push({ id: 'h', title: 'Чтение', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6], remindAt: '' }); s.save(); });
  await enter(D1); await enter(D2); ok(n() === base + 2, 'две Даны на сервере');
  await A.setViewportSize({ width: 430, height: 932 }); await go(A); await A.waitForTimeout(300); for (let i = 0; i < 3 && await A.$('[data-a="fr-ok"]') || !i; i++) { await act(A, '#friends [data-a="fr-now"]'); if (await A.$('[data-a="fr-ok"]')) await act(A, '[data-a="fr-ok"]'); }
  ok(await A.$('#fr-twins') !== null, 'ведущий видит, что имя дважды'); await A.evaluate(() => document.querySelector('#fr-twins').scrollIntoView({ block: 'center' })); await A.addStyleTag({ content: '#toasts{display:none!important}' }); await shot(A, 9);
  await D2.route(SRV + '/**', r => r.abort()); await go(D2); await act(D2, '[data-a="fr-now"]'); await D2.waitForTimeout(2500); ok(/Интернет есть, но сервер не отвечает/.test(await card(D2)), 'сервер недоступен — понятно, что делать'); await D2.evaluate(() => document.querySelector('#friends').scrollIntoView({ block: 'center' })); await shot(D2, 12); await D2.unroute(SRV + '/**');
  const code = await sync(D1, 'enable', [SRV, 'Телефон']); await sync(D2, 'join', [SRV, code, 'Компьютер']); for (let i = 0; i < 2; i++) for (const p of [D1, D2]) { await sync(p, 'syncNow', []); await p.evaluate(async () => (await import('/js/friends.js')).refresh()); }
  ok(n() === base + 1, 'после синхронизации Дана одна'); for (const p of [D1, D2]) { await go(p); await act(p, '#friends [data-a="fr-now"]'); } const c1 = await card(D1), c2 = await card(D2); ok(/Анна|Аня/.test(c1) && /Анна|Аня/.test(c2) && /Дана\s*это вы/.test(c1) && /Дана\s*это вы/.test(c2), 'группа видна на обоих устройствах');
  await D2.evaluate(() => document.querySelector('#friends').scrollIntoView()); await shot(D2, 10); await act(A, '#friends [data-a="fr-now"]'); ok(await A.$('#fr-twins') === null, 'предупреждение ушло');
  const E = await person(430, 932, URL_); await E.click('[data-a="start-skip-all"]'); await E.evaluate(async () => { (await import('/js/features.js')).setFeature('friends', true); }); await go(E); ok(/Уже вошли на другом устройстве/.test(await card(E)), 'второе устройство: что делать'); await E.evaluate(() => document.querySelector('#friends').scrollIntoView({ block: 'center' })); await shot(E, 11); await act(E, '#friends [data-s="sync"]'); ok(await E.$('#sync') !== null, 'кнопка ведёт к синхронизации');
  ok(!errs.length, 'ошибок JS нет ' + errs.slice(0, 3).join('; '));
  await br.close(); site.close(); back.close(); process.exitCode = res.some(x => x.startsWith('FAIL')) ? 1 : 0; console.log(res.join('\n') + '\nCHECKS: ' + res.length + ' FAILS: ' + res.filter(x => x.startsWith('FAIL')).length);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(1); });
