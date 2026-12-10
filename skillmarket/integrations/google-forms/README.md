# Регистрация на «Знакомство со SkillMarket»

Ответы сохраняются в существующей Google Форме. Сайт отправляет три поля через Cloudflare Worker в Google Apps Script. Worker разрешает запросы браузера с `https://bublik-you.github.io` и сообщает об успехе после получения идентификатора сохранённого ответа. Пока адрес Worker не задан, посетителям доступна опубликованная Google Форма.

## Google Apps Script

1. Создайте проект в [Google Apps Script](https://script.google.com/) от имени владельца существующей формы и вставьте код из [Code.gs](Code.gs).
2. Откройте **Настройки проекта → Свойства скрипта** и добавьте эти значения.

   | Свойство | Значение |
   | --- | --- |
   | `SKILLMARKET_FORM_ID` | Внутренний идентификатор существующей формы, который владелец указал в задании |
   | `SKILLMARKET_EVENT_SLUG` | `skillmarket-intro` |
   | `SKILLMARKET_CLOSES_AT` | `2026-12-15T17:00:00+07:00` |
   | `SKILLMARKET_REGISTRATION_SECRET` | Случайная строка. Её можно получить командой `openssl rand -hex 32` |

3. Запустите `checkSkillmarketForm` в редакторе и разрешите скрипту доступ к форме. В журнале будут реальные идентификаторы вопросов и состояние приёма ответов. Скрипт ожидает три обязательных вопроса типа «Краткий ответ» с названиями «Имя», «Фамилия» и «Возраст».
4. Выберите **Развернуть → Новое развертывание → Веб-приложение**. Настройте выполнение от своего имени и доступ **Все**. Скопируйте HTTPS-адрес веб-приложения с окончанием `/exec`.

## Cloudflare Worker

Из корня REKORD выполните команды. На запросы `secret put` введите адрес `/exec` и тот же секрет, который записали в свойствах скрипта.

```sh
cd skillmarket/integrations/google-forms
npx wrangler@4 login
npx wrangler@4 deploy
npx wrangler@4 secret put SKILLMARKET_SCRIPT_URL
npx wrangler@4 secret put SKILLMARKET_REGISTRATION_SECRET
```

Для проверки CORS без отправки анкеты укажите полученный адрес Worker с окончанием `/register`. Ответ должен иметь статус `204` и разрешать исходный домен Skillmarket.

```sh
curl -i -X OPTIONS 'https://worker-address.workers.dev/register' \
  -H 'Origin: https://bublik-you.github.io' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: Content-Type'
```

## GitHub Pages

В REKORD откройте **Settings → Secrets and variables → Actions → Variables** и создайте переменную `SKILLMARKET_REGISTRATION_ENDPOINT` с адресом Worker и окончанием `/register`. Затем запустите **Actions → Publish Skillmarket → Run workflow** для ветки `main`. Публичной переменной GitHub нужен только адрес Worker.

Откройте страницу встречи и убедитесь, что кнопка ведёт к трём полям регистрации. Проверку сохранения реального ответа согласуйте с владельцем формы. Функция `checkSkillmarketForm` и команда `OPTIONS` читают настройки без создания ответа.
