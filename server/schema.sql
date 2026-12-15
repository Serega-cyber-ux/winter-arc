-- Хранилище push-сервера WINTER ARC (Cloudflare D1 / SQLite).
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,          -- случайный идентификатор устройства (32 hex), создаётся приложением
  sub TEXT NOT NULL,            -- подписка браузера (JSON: endpoint и ключи)
  server TEXT,                  -- адрес этого сервера, как его видит приложение (для кнопки «Отложить»)
  updated INTEGER               -- время последней синхронизации, мс
);
CREATE TABLE IF NOT EXISTS reminders (
  device TEXT NOT NULL,
  rid TEXT NOT NULL,            -- id напоминания из приложения
  at INTEGER NOT NULL,          -- когда отправить, мс UTC
  title TEXT,
  body TEXT,
  snooze INTEGER DEFAULT 0,     -- 1 — отложено или уже повторяется, синхронизация его не стирает
  every INTEGER DEFAULT 0,      -- повтор: через сколько минут прислать ещё раз
  "left" INTEGER DEFAULT 0,     -- сколько повторов осталось
  n INTEGER DEFAULT 0,          -- сколько раз уже повторили
  PRIMARY KEY (device, rid)
);
CREATE INDEX IF NOT EXISTS idx_reminders_at ON reminders (at);
-- Результат последней отправки на устройство (для диагностики). Сервер создаёт таблицу и сам.
CREATE TABLE IF NOT EXISTS delivery (device TEXT PRIMARY KEY, status INTEGER, info TEXT, at INTEGER, rid TEXT);
