// Интерфейс функций: блок «Функции приложения» в «Настройках», кнопки «Убрать» в разделах и на карточках,
// подтверждения (с предупреждением о зависимых функциях) и отдельное удаление данных функции.
import { esc, toast, plural } from './util.js';
import { S, save, snapshot } from './store.js';
import { FEATURES, GROUPS, FMAP, isOn, ownOn, tabOn, dependents, missingDeps, setFeature, dataCount, wipeData } from './features.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';
import { trackerRows } from './progressui.js';

export const WHERE = 'Вернуть можно в «Настройках» → «Функции приложения».';
const name = id => (FMAP[id] ? FMAP[id].name : id);
const names = L => L.map(f => '«' + esc(f.name) + '»').join(', ');

// Кнопка «Убрать» в шапке раздела и маленький крестик на карточке главной.
// На рабочих экранах кнопок «Убрать» и крестиков больше нет: функции отключаются только в «Настройках».
// Функции оставлены, чтобы места вызова не менялись.
export const rmBtn = () => '';
export const rmX = () => '';

export function featuresCard() {
  const total = FEATURES.length, on_ = FEATURES.filter(f => ownOn(f.id)).length;
  const row = f => {
    const own = ownOn(f.id), miss = own ? missingDeps(f.id) : [], n = dataCount(f.id);
    return `<div class="feat${own && !miss.length ? '' : ' off'}"><div class="grow"><div class="row wrap" style="gap:6px"><b>${esc(f.name)}</b>${!own ? '<span class="tag">убрано</span>' : ''}${miss.length ? `<span class="tag warn">не работает без ${names(miss.map(d => FMAP[d]))}</span>` : ''}</div>
      <div class="mu xs" style="margin-top:2px">${esc(f.desc)}${f.deps ? ` Нужно: ${names(f.deps.map(d => FMAP[d]))}.` : ''}</div>
      ${!own && n ? `<div class="row wrap" style="margin-top:6px;gap:8px"><span class="mu xs">Данные сохранены: ${n} ${plural(n, 'запись', 'записи', 'записей')}.</span><button class="btn sm ghost" data-a="feat-wipe" data-v="${f.id}">${ic('trash')} Удалить данные</button></div>` : ''}</div>
      <label class="switch" title="${own ? 'Убрать' : 'Вернуть'}"><input type="checkbox" data-c="feat-sw" data-v="${f.id}" ${own ? 'checked' : ''} aria-label="${esc(f.name)}"><span></span></label></div>`;
  };
  return `<div class="card" id="feats"><div class="card-h"><div><h2>Функции приложения</h2><div class="mu xs" style="margin-top:3px">Уберите то, чем не пользуетесь: функция исчезнет из меню, главной, форм, статистики и напоминаний. Данные при этом сохраняются и вернутся, когда вы включите её снова. «Главная», «Данные» и «Настройки» остаются всегда.</div></div><span class="mu sm" style="flex:none">включено ${on_} из ${total}</span></div>
    ${GROUPS.map(([g, gname]) => { const L = FEATURES.filter(f => f.g === g); if (!L.length) return ''; const n = L.filter(f => ownOn(f.id)).length, open = (UI.featOpen || []).includes(g);
      return `<details class="feat-g"${open ? ' open' : ''}><summary data-a="feat-grp" data-v="${g}"><span class="grow">${gname}</span><span class="mu xs">включено ${n} из ${L.length}</span></summary>${L.map(f => row(f) + (f.id === 'trackers' ? trackerRows() : '')).join('')}</details>`; }).join('')}
    ${on_ < total ? `<button class="btn sm" style="margin-top:12px" data-a="feat-all">${ic('check')} Включить всё</button>` : ''}</div>`;
}

function turnOn(id, added = []) {
  setFeature(id, true);
  (FMAP[id].deps || []).forEach(d => { if (!isOn(d)) { added.push(FMAP[d]); turnOn(d, added); } });
  return added;
}
function turnOff(id) {
  setFeature(id, false); save(); closeModal();
  if (!tabOn(UI.tab)) UI.tab = 'home';
  toast(`«${name(id)}» убрано. ${WHERE}`);
  UI.render();
}
// Подтверждение: что исчезнет, что ещё перестанет работать, где вернуть.
function askOff(id) {
  const dep = dependents(id);
  openModal(`<div class="card-h"><h2>Убрать «${esc(name(id))}»?</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="stack sm"><div>Функция исчезнет из меню, главной, форм, статистики и напоминаний. Данные сохранятся и вернутся, когда вы включите её снова.</div>
    ${dep.length ? `<div class="banner" style="margin:0">${ic('shield')}<div class="grow">Вместе с ней перестанут работать: ${names(dep)}.</div></div>` : ''}
    <div class="mu">${WHERE}</div></div>
    <div class="acts"><button class="btn p" data-a="feat-off-ok" data-v="${id}">${ic('eyeoff')} Убрать</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}

on({
  // Запоминаем раскрытые группы, чтобы после переключения функция не пряталась.
  'feat-grp': el => { const g = el.dataset.v, L = UI.featOpen || (UI.featOpen = []), i = L.indexOf(g); if (i >= 0) L.splice(i, 1); else L.push(g); },
  'feat-off': el => askOff(el.dataset.v),
  'feat-off-ok': el => turnOff(el.dataset.v),
  'feat-all': () => { FEATURES.forEach(f => setFeature(f.id, true)); save(); toast('Все функции включены', 'ok'); UI.render(); },
  'feat-wipe': el => {
    const id = el.dataset.v, f = FMAP[id], n = dataCount(id);
    openModal(`<div class="card-h"><h2>Удалить данные «${esc(f.name)}»?</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="stack sm"><div>Будет удалено: ${n} ${plural(n, 'запись', 'записи', 'записей')}. ${esc(f.wipeNote || '')}</div>
      <div class="banner bad" style="margin:0">${ic('trash')}<div class="grow">Вернуть их можно только из резервной копии${isOn('import') ? ' или кнопкой «Отменить последнее применение» в «Данные» → «Загрузить свои файлы» (до следующего применения)' : ''}.</div></div></div>
      <div class="acts"><button class="btn d" data-a="feat-wipe-ok" data-v="${id}">${ic('trash')} Удалить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
  },
  'feat-wipe-ok': el => { const id = el.dataset.v; snapshot(); wipeData(id); save(); closeModal(); toast(`Данные «${name(id)}» удалены`); UI.render(); }
});

export const FCHANGES = {
  'feat-sw': el => {
    const id = el.dataset.v; if (!FMAP[id]) return;
    if (el.checked) {
      const added = turnOn(id); save();
      toast(`«${name(id)}» включено${added.length ? '. Вместе с ней: ' + added.map(f => '«' + f.name + '»').join(', ') : ''}`, 'ok');
      UI.render(); return;
    }
    UI.render(); // переключатель вернётся во «включено», пока не подтвердят
    if (dependents(id).length) askOff(id); else turnOff(id);
  }
};
