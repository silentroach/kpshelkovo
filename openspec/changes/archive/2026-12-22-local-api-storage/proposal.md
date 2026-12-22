# Proposal

## Why

Сейчас `ping` подтверждает, что API отвечает. Для [#1658](https://github.com/silentroach/kpshelkovo/issues/1658) разработчику нужен способ локально проверить доступ к хранилищам и воспроизвести их отказ без доступа к VPS и данным жителей.

## What Changes

- До работы с хранилищами подключим к проекту скиллы `supabase-postgres-best-practices` и `valkey`.
- Добавим локальный запуск PostgreSQL и Valkey через Docker Compose и отдельное применение SQL-миграций Drizzle из Git.
- Вынесем действующие контракты API в `packages/api-contracts`.
- Включим служебные проверки процесса и готовности только при локальном запуске с хранилищами.

## Capabilities

### New Capabilities

### Modified Capabilities

- `api-delivery`: локальный запуск с хранилищами и проверка доступности зависимостей независимо от состояния процесса.

## Impact

Изменятся `apps/api`, зависимости workspace и сборка API с общим пакетом. Публичный `ping` сохраняется. Подключение хранилищ на VPS относится к [#1659](https://github.com/silentroach/kpshelkovo/issues/1659), вход и регистрация остаются закрыты.
