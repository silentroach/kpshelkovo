# Proposal

## Why

У основного сайта нет функций записи звука или видео, но его скрипты могут попросить у посетителя доступ к микрофону и камере. При проверке [замечаний аудита #1523](https://github.com/silentroach/kpshelkovo/issues/1523) владелец согласовал запрет обоих запросов.

## What Changes

- Основной HTTPS-хост будет отправлять `Permissions-Policy: camera=(), microphone=()`. Запрет действует и во вложенных фреймах.
- Область изменения ограничена `kpshelkovo.online`. Хост `www` перенаправляет посетителей на основной сайт, а `media` раздаёт файлы со своей политикой.

## Capabilities

### New Capabilities

- `site-permissions-policy`: ограничения доступа страниц основного сайта к возможностям браузера.

### Modified Capabilities

## Impact

Заголовок добавляется в [общий набор заголовков nginx](/ops/nginx/security.conf). Действующие решения по [HSTS](/docs/decisions/006-hsts-policy.md) и [исключениям CSP](/docs/decisions/017-csp-inline-exceptions-for-astro-yandex-maps.md) сохраняются.
