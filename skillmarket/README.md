# Skillmarket

Афиша бесплатных очных бизнес-событий в Новосибирске. Интерфейс работает на HTML, CSS и JavaScript, каталог обслуживает Node.js. Для просмотра афиши учётная запись не нужна.

## Запуск

Для запуска из корня REKORD нужен Node.js 22.15 или новее.

```sh
npm --prefix skillmarket start
```

Сервер по умолчанию слушает порт 3000. При локальном запуске откройте `http://localhost:3000`. Путь `/demo` ведёт к отдельной афише с вымышленными событиями и демонстрацией перехода к записи.

```sh
npm --prefix skillmarket ci
npm --prefix skillmarket run typecheck
npm --prefix skillmarket test
npm --prefix skillmarket run build
```

Сборка в `work/skillmarket-build` содержит сервер, публичные файлы, команды каталога и шрифт Golos Text. Для запуска сборки выполните `npm --prefix work/skillmarket-build/skillmarket start` из корня REKORD.

Шапка показывает текстовое название. Для подключения оригинального изображения добавьте его в `skillmarket/public/logo.svg`, `logo.png` или `logo.webp` и перезапустите сервер.

## Публикация на GitHub Pages

Workflow `Publish Skillmarket` собирает и публикует сайт при каждом обновлении ветки `main`. После публикации он проверяет версию на прежних адресах и сверяет опубликованный каталог со сборкой. Браузер загружает файлы и каталог с номером версии, а ссылки на страницы остаются постоянными. [Skillmarket на GitHub Pages](https://bublik-you.github.io/REKORD/)

В настройках Pages выберите **GitHub Actions** как источник публикации. Ручной запуск доступен через **Actions → Publish Skillmarket** для ветки `main`.

Сайт на Pages читает опубликованные записи из сборки. После проверки поместите записи, готовые к публичному показу, в `data/events.json` и отправьте изменения в `main`. GitHub Actions опубликует обновлённый каталог. Часы и период афиши рассчитываются при открытии сайта, а демонстрационные даты сдвигаются вместе с календарём.

```sh
npm --prefix skillmarket run build:pages -- /REKORD
```

Файлы для сервера статических страниц находятся в `work/skillmarket-pages`.

## Регистрация на встречу SkillMarket

Запись на «Знакомство со SkillMarket» использует существующую Google Форму организатора. Подключённый обработчик проверяет лимит в 20 записей и обновляет счётчик каждые 15 секунд. Пока адрес обработчика не задан, посетители записываются через опубликованную Google Форму. Шаги включения лимита и счётчика описаны в [инструкции по подключению](integrations/google-forms/README.md).

## Ведение каталога

При запуске сервер и редактор читают `data/catalog.local.json` или абсолютный путь из `SKILLMARKET_CATALOG`. При первом запуске они используют начальный `data/events.json`. Для развёртывания задайте один постоянный файл каталога для сервера и команды обновления. Изменения видны при следующем запросе к API.

```sh
npm --prefix skillmarket run catalog -- import /path/to/verified-events.json
npm --prefix skillmarket run catalog -- list pending
npm --prefix skillmarket run catalog -- show EVENT_SLUG
npm --prefix skillmarket run catalog -- edit EVENT_SLUG /path/to/patch.json
npm --prefix skillmarket run catalog -- publish EVENT_SLUG
```

- Импорт принимает массив JSON, объект с массивом `events` или CSV с заголовками по именам полей и запятыми. Поля-массивы и объекты в CSV записывайте как JSON внутри ячеек. Пустые ячейки и значения `null` означают неизвестные данные.
- Для импорта укажите стабильные `id`, `slug` и `title`. Полный перечень полей описан типом `EventRecord` в `public/domain.mjs`. Там же перечислены значения форматов, тем и целей. Временам нужен явный часовой пояс в ISO 8601, например суффикс `+07:00` или `+03:00`. Интерфейс показывает время Новосибирска.
- Изучите точную страницу события. Для публикации нужны `sourceUrl`, `verifiedAt`, `format`, `eventStatus`, `organizer`, дата начала, описание, цена `0` в `RUB` и подтверждение очного участия в Новосибирске. В `accessConditions.evidence` сохраните основание проверки. Если бесплатный вход доступен только определённым категориям посетителей, укажите `openToPublic: false`, `noEligibilityOrSelection: false` и опишите ограничения в `restrictions`; остальные условия бесплатного участия должны быть подтверждены. Для открытой регистрации сохраните официальную `registrationUrl`.
- Проставляйте цели и темы по программе события. Для цели `investors` нужна опубликованная встреча с инвесторами. Поля `capacity`, `registeredCount` и `remainingSeats` заполняйте по отдельности, если их сообщил организатор.
- Дубли с одинаковым идентификатором, официальной ссылкой или нормализованным названием, временем и городом сводятся к одной записи. Изменённые записи попадают на проверку с прежним адресом страницы.
- Чтобы опубликовать проверенное изменение за одну операцию, добавьте `--publish` к команде `edit`. Для закрытия записи используйте `registrationStatus: "closed"`. Указанный `registrationDeadline` закрывает регистрацию автоматически. Для отмены или переноса задайте `eventStatus: "cancelled"` или `"postponed"`. Карточка уйдёт из активной афиши, а сохранённая ссылка покажет статус. Когда новые даты известны, внесите их и верните статус `"scheduled"`. Команда `reject EVENT_SLUG` снимает запись с публикации.
- Скользящий период начинается сегодня по Новосибирску и заканчивается через три календарных месяца в полночь. Сервер исключает события после окончания. Если время окончания неизвестно, событие уходит из афиши после времени начала.

Каталог включает встречу «Знакомство со SkillMarket», подтверждённую организатором.

## Источники и ежедневное обновление

Для подключения заполните `data/sources.json` или передайте расположение отдельного файла. Каждый элемент массива содержит `url` конкретного проверяемого HTTPS-источника, `type` и при необходимости `timezone`.

| Тип | Что принимает |
| --- | --- |
| `json` | Официальный API с массивом событий в схеме каталога или ответом с полем `events`. |
| `jsonld` | Страница организатора с опубликованным `schema.org/Event` в JSON-LD, включая `BusinessEvent`. Для времени без смещения укажите исходную зону `Asia/Novosibirsk` или `Europe/Moscow`. |

Укажите конечные адреса без перенаправлений. Хост среды размещения должен иметь доступ к этим источникам. Обновление читает источники и ставит новые и изменённые записи на проверку. При ошибке чтения источник сохраняет уже загруженные данные, а команда возвращает ненулевой код.

```sh
npm --prefix skillmarket run catalog:update -- /path/to/sources.json
```

Для ежедневного запуска на Linux с systemd подставьте пути своего развёртывания. Сервер и редактор должны иметь доступ к одному каталогу, а пользователь службы — право записи в его директорию.

`/etc/systemd/system/skillmarket-update.service`

```ini
[Unit]
Description=Обновление каталога Skillmarket

[Service]
Type=oneshot
User=skillmarket
WorkingDirectory=/srv/rekord/skillmarket
Environment=SKILLMARKET_CATALOG=/var/lib/skillmarket/events.json
ExecStart=/usr/bin/node scripts/catalog.mjs update /etc/skillmarket/sources.json
```

`/etc/systemd/system/skillmarket-update.timer`

```ini
[Unit]
Description=Ежедневное обновление Skillmarket

[Timer]
OnCalendar=*-*-* 06:00:00 Asia/Novosibirsk
Persistent=true

[Install]
WantedBy=timers.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now skillmarket-update.timer
sudo systemctl start skillmarket-update.service
sudo journalctl -u skillmarket-update.service -n 25
```

После обновления просмотрите очередь `catalog -- list pending` и опубликуйте проверенные записи. При работе через разрешённый HTTP-прокси на Node.js 24 задайте в окружении службы также `NODE_USE_ENV_PROXY=1`.
