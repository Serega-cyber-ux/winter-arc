// Разделы «Приложения»: Уведомления, Персонализация, Данные, Настройки. Каждый отвечает за одну тему;
// карточки берутся из своих модулей, здесь только порядок.
import { UI, head } from './ui.js';
import { appearanceCard } from './appearance.js';
import { notifyMain, notifyIphone, notifyLog } from './notifysettings.js';
import { importSection } from './personalize.js';
import { isOn } from './features.js';
import { rmBtn } from './featureui.js';
import { card, viewSettings, profileCard, calendarCard, pushCard, aiCard, configsCard, backupsCard, dangerCard } from './settings.js';

// Внешний вид: цветовая гамма, шрифты, фон, форма — и обращение по имени.
export function viewLook() {
  return head('Персонализация', 'Как выглядит приложение: шаблон, цвета, фон, шрифты, плотность — и как к вам обращаться.', rmBtn('look'))
    + card('Оформление', appearanceCard(), 'Выберите шаблон и настройте под себя любые цвета, фон, шрифты, плотность и форму. Тема хранится в конфигурации и попадает в резервную копию.')
    + profileCard();
}

// Всё о напоминаниях: что и когда приходит, как доставляется при закрытом приложении, журнал.
export function viewNotify() {
  return head('Уведомления', 'Когда и как приложение напоминает о делах — в открытом приложении, через push и через календарь телефона.', rmBtn('notify'))
    + notifyMain() + (isOn('push') ? pushCard() : '') + (isOn('ics') ? calendarCard() : '') + (isOn('iphone') ? notifyIphone() : '') + notifyLog();
}

// Данные: импорт из файлов, ключ ИИ для импорта, конфигурации, резервные копии, очистка (в самом низу).
export function viewData() {
  const h = head('Данные', 'Всё хранится только на этом устройстве. Резервная копия — единственный способ перенести данные.');
  const imp = isOn('import') ? importSection() : '';
  if (UI.draft && imp) return h + imp;
  return h + imp + (isOn('ai') ? `<div style="margin-top:14px">${aiCard()}</div>` : '') + configsCard() + backupsCard() + dangerCard();
}

export { viewSettings };
