// Разделы «Приложения»: Уведомления, Персонализация, Данные, Настройки. Каждый отвечает за одну тему;
// карточки берутся из своих модулей, здесь только порядок.
import { UI, head } from './ui.js';
import { S } from './store.js';
import { sync } from './syncapp.js';
const syncOn = () => sync.on();
import { appearanceCard } from './appearance.js';
import { notifySimple, badgeCard, notifyMain, notifyIphone, notifyLog } from './notifysettings.js';
import { importSection } from './personalize.js';
import { placeCard } from './place.js';
import { isOn } from './features.js';
import { rmBtn } from './featureui.js';
import { syncCard } from './syncapp.js';
import { screenCard } from './screeninfo.js';
import { card, viewSettings, profileCard, calendarCard, pushCard, aiCard, configsCard, backupsCard, dangerCard } from './settings.js';

// Внешний вид: цветовая гамма, шрифты, фон, форма — и обращение по имени.
export function viewLook() {
  return head('Персонализация', 'Как выглядит приложение: шаблон, цвета, фон, шрифты, плотность — и как к вам обращаться.', rmBtn('look'))
    + card('Оформление', appearanceCard(), 'Выберите шаблон и настройте под себя любые цвета, фон, шрифты, плотность и форму. Тема хранится в профиле и попадает в резервную копию.')
    + profileCard() + screenCard();
}

// Всё о напоминаниях: что и когда приходит, как доставляется при закрытом приложении, журнал.
export function viewNotify() {
  return head('Уведомления', 'Когда приложение напоминает о делах.', rmBtn('notify'))
    + notifySimple() + badgeCard() + `<details class="more nmore" id="n-more"${UI.nMore ? ' open' : ''}><summary>Для опытных: звук, тихие часы, сроки, напоминания при закрытом приложении, журнал</summary>`
    + notifyMain() + (isOn('push') ? pushCard() : '') + (isOn('ics') ? calendarCard() : '') + (isOn('iphone') ? notifyIphone() : '') + notifyLog() + '</details>';
}

// Данные: импорт из файлов, ключ ИИ для импорта, профили, резервные копии, очистка (в самом низу).
export function viewData() {
  const h = head('Данные', S.cfg && syncOn() ? 'Данные хранятся на этом устройстве и синхронизируются в зашифрованном виде через ваш сервер.' : 'Всё хранится только на этом устройстве. Перенести данные можно резервной копией или синхронизацией.');
  const imp = isOn('import') ? importSection() : '';
  if (UI.draft && imp) return h + imp;
  return h + placeCard() + imp + (isOn('ai') ? `<div style="margin-top:14px">${aiCard()}</div>` : '') + syncCard() + configsCard() + backupsCard() + dangerCard();
}

export { viewSettings };
