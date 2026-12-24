# Proposal

## Why

В [#1742](https://github.com/silentroach/kpshelkovo/issues/1742) хотим дать новым тестам API рабочий пример сборки сервисов через NestJS. Сейчас тесты аккаунтов и сессий вручную повторяют связи между провайдерами, а общий модуль хранилищ подключает сразу PostgreSQL и Valkey.

## What Changes

- Разделить хранилища и явно импортировать каждое там, где оно нужно. Проверки процесса и готовности вынести в `HealthModule`.
- Подключить `@nestjs/testing` и получать сервисы из модулей приложения. Сохранить независимый запуск тестов каждого хранилища и HTTP-сценарии с двумя репликами.

## Capabilities

### New Capabilities

Нет.

### Modified Capabilities

Нет. Сохраняем требования [api-delivery](/openspec/specs/api-delivery/spec.md) и [account-access](/openspec/specs/account-access/spec.md).

## Impact

Меняются модули API и фонового процесса в `apps/api`, тесты, зависимости разработки и lock-файл. HTTP-контракты, роли PostgreSQL, настройки запуска и данные остаются прежними.
