# Proposal

## Why

До работы над [личным кабинетом](https://github.com/silentroach/kpshelkovo/issues/1657) проверим на одном публичном запросе, что можем автоматически доставить API на VPS, обновить его и вернуть рабочую версию при сбое.

## What Changes

- Добавим в `apps/api` один метод `GET /api/v1/ping`. Для локального запуска достаточно Node.js и зависимостей workspace.
- После успешных проверок в `master` GitHub Actions доставит подписанный образ через GHCR на VPS. Запуском и перезапуском займутся rootless Podman и systemd через Quadlet.
- Откроем доступ через действующий nginx и проверим ответ снаружи. При неудачном обновлении вернём предыдущий рабочий образ.

## Capabilities

### New Capabilities

- `api-delivery`: публичная проверка API, изоляция от статического сайта и восстановление после сбоя.

### Modified Capabilities

## Impact

Изменятся workspace, [.github/workflows/ci.yml](/.github/workflows/ci.yml) и [конфигурация nginx](/ops/nginx/kpshelkovo-online.conf). Понадобится однократная подготовка VPS. Этап предшествует подключению хранилищ из [#1658](https://github.com/silentroach/kpshelkovo/issues/1658) и охватывает доставку образа из [#1659](https://github.com/silentroach/kpshelkovo/issues/1659). Регистрация остаётся закрытой.
