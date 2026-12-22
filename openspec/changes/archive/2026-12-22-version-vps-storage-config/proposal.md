# Proposal

## Why

При восстановлении VPS администратор переносит настройки хранилищ вручную. В инструкции уже не хватает лимита памяти Valkey и политики вытеснения. Дополнение к [#1659](https://github.com/silentroach/kpshelkovo/issues/1659) в [#1709](https://github.com/silentroach/kpshelkovo/pull/1709).

## What Changes

- Хранить настройки PostgreSQL, Valkey и службы systemd для Valkey в `ops/storage/`. Секреты и их хеши оставить на сервере.
- Описать установку и откат в [инструкции VPS](/docs/vps-recovery.md). Рядом с настройками Valkey объяснить выбор лимита и политики.

## Capabilities

### New Capabilities

### Modified Capabilities

- `api-delivery`: при восстановлении VPS воспроизводить ограничения памяти Valkey и правила вытеснения из репозитория.

## Impact

Изменятся файлы для администратора. Доставка API не будет менять системные службы. Поведение сессий относится к [#1660](https://github.com/silentroach/kpshelkovo/issues/1660).
