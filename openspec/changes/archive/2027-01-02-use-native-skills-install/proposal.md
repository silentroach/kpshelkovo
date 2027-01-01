# Proposal

## Why

`pnpm agents:setup` заново скачивает все скиллы. Проект дублирует логику `skills` и уже [исправлял расчёт хешей](https://github.com/silentroach/kpshelkovo/pull/1538).

## What Changes

Поручить установку и сверку хешей `skills`. Сохранить команду подготовки ворктри и проверки состава проекта.

## Capabilities

### Modified Capabilities

- `agent-tooling`: повторная установка пропускает совпадающие копии.

## Impact

[Задача #1879](https://github.com/silentroach/kpshelkovo/issues/1879). Меняются команды в [package.json](/package.json), [проверки](/scripts/skills.mjs), тесты и [инструкция](/docs/development.md). Версии и состав скиллов сохраняются.
