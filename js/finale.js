// Конец сезона: итог на весь экран (сам открывается один раз), карточка на главной и новый сезон без похода в настройки.
import { $, esc, key, today, parseKey, addDays, isKey, fmt, plural, toast } from './util.js';
import { S, save } from './store.js';
import { isOn } from './features.js';
import { season, badges, bestWeek } from './progress.js';
import { seen, needsStart } from './start.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const day = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });
export const seasonOver = () => isOn('challenge') && S.cfg.settings.season.end < key(today());
const tipId = () => 'fin:' + S.cfg.settings.season.end;

export function finaleHtml() {
  const si = season(), got = badges(si).filter(b => b.got), w = bestWeek(si), a = si.stages[0], z = si.stages[si.stages.length - 1];
  const num = (v, t) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`;
  const grew = si.stages.length > 1 && a.p !== null && z.p !== null ? `Первый этап — <b>${a.p}%</b>, последний — <b>${z.p}%</b>. ${z.p > a.p ? 'К концу вы делали больше, чем в начале.' : z.p === a.p ? 'Вы держали один темп до самого конца.' : 'Начало вышло сильнее — в новом сезоне можно взять чуть меньше и держать ровнее.'}` : '';
  return `<div class="card-h"><span class="mu sm">${esc(day(si.start))} — ${esc(day(si.end))}</span><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="fin">${ic('trophy', 'party-i')}<div class="party-t">Сезон пройден</div><div class="fin-n">${si.len}<small> ${plural(si.len, 'день', 'дня', 'дней')}</small></div></div>
    <div class="grid g2">${num(si.p === null ? '—' : si.p + '%', 'в среднем за день')}${num(si.best, plural(si.best, 'день — лучшая серия', 'дня — лучшая серия', 'дней — лучшая серия'))}${num(si.perfect, plural(si.perfect, 'идеальный день', 'идеальных дня', 'идеальных дней'))}${num(got.length, plural(got.length, 'значок', 'значка', 'значков'))}</div>
    <div class="stack sm" style="margin-top:14px">${w ? `<div>${ic('flame')} Лучшая неделя: <b>${esc(day(w.from))} — ${esc(day(w.to))}</b>, ${w.p}%.</div>` : ''}${grew ? `<div>${ic('chart')} ${grew}</div>` : ''}${isOn('tasks') && si.tasks ? `<div>${ic('task')} Выполнено задач: <b>${si.tasks}</b>.</div>` : ''}${got.length ? `<div class="chips">${got.map(b => `<span class="tag ok">${esc(b.name)}</span>`).join('')}</div>` : ''}</div>
    <div class="acts"><button class="btn p" data-a="fin-new">${ic('flame')} Начать следующий сезон</button><button class="btn ghost" data-a="close">Закрыть</button></div>`;
}
export function finaleCard() {
  if (!seasonOver()) return '';
  return `<div class="card hero" id="season-end"><div class="row" style="gap:12px">${ic('trophy')}<div class="grow"><b>Сезон пройден</b><div class="mu xs">Итоги сохранены. Отметки продолжают считаться и без сезона.</div></div></div><div class="row wrap uacts"><button class="btn sm p" data-a="fin-open">Посмотреть итоги</button><button class="btn sm" data-a="fin-new">Следующий сезон</button></div></div>`;
}
const open = () => { if (!seen(tipId())) { S.cfg.profile.tips.push(tipId()); save(); } openModal(finaleHtml()); };
// Сам открывается один раз для сезона, если в нём были отметки и на экране ничего не открыто.
export function autoFinale() {
  if (!seasonOver() || needsStart() || seen(tipId()) || $('#modal').innerHTML || season().p === null) return;
  open();
}
on({
  'fin-open': open,
  'fin-new': () => openModal(`<div class="card-h"><h2>Следующий сезон</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">Привычки, задачи, расписание и все прошлые отметки останутся. Заново начнутся счёт дней, этапы и значки.</div>
    <div class="grid g2"><div><label class="fl" for="fin-a">Начало</label><input class="in" type="date" id="fin-a" value="${key(today())}"></div><div><label class="fl" for="fin-b">Конец</label><input class="in" type="date" id="fin-b" value="${key(addDays(today(), 89))}"></div></div>
    <div class="acts"><button class="btn p" data-a="fin-save">${ic('check')} Начать</button><button class="btn ghost" data-a="close">Отмена</button></div>`),
  'fin-save': () => {
    const a = $('#fin-a').value, b = $('#fin-b').value, was = S.cfg.settings.season;
    if (!(isKey(a) && isKey(b) && a <= b)) { toast('Конец сезона должен быть не раньше начала.', 'bad'); return; }
    if (b < key(today())) { toast('Конец сезона уже прошёл — выберите дату позже.', 'bad'); return; }
    S.cfg.settings.season = { start: a, end: b }; save(); closeModal(); UI.render();
    toastUndo('Новый сезон начат: ' + day(a) + ' — ' + day(b), () => { S.cfg.settings.season = was; save(); }, 'ok');
  }
});
