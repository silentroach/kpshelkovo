# Proposal

## Why

Будем развивать API для [личного кабинета](https://github.com/silentroach/kpshelkovo/issues/1657) постепенно. Начнём с небольшого веб-сервера, который принимает один запрос из интернета: `GET /api/v1/ping`.

## What Changes

- Добавим `apps/api`. Для локального запуска достаточно Node.js и зависимостей workspace.
- После успешных проверок в `master` GitHub Actions доставит подписанный образ через GHCR на VPS. Запуском и перезапуском займутся rootless Podman и systemd через Quadlet.
- На VPS запустим две реплики за действующим nginx. После обновления проверим ответ снаружи. При сбое вернём обе реплики к предыдущей рабочей версии.

## Capabilities

### New Capabilities

- `api-delivery`: публичная проверка API, изоляция от статического сайта и восстановление после сбоя.

### Modified Capabilities

## Impact

Изменятся workspace, [.github/workflows/ci.yml](/.github/workflows/ci.yml) и [конфигурация nginx](/ops/nginx/kpshelkovo-online.conf). Понадобится однократная подготовка VPS. Этап предшествует подключению хранилищ из [#1658](https://github.com/silentroach/kpshelkovo/issues/1658) и охватывает доставку образа из [#1659](https://github.com/silentroach/kpshelkovo/issues/1659). Регистрация остаётся закрытой.
