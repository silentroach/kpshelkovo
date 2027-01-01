# Proposal

## Why

`pnpm agents:setup` заново скачивает все скиллы. Проект дублирует логику `skills` и уже [исправлял расчёт хешей](https://github.com/silentroach/kpshelkovo/pull/1538).

## What Changes

Поручить установку и сверку хешей `skills`. Удалить собственный скрипт. В CI перед установкой проверять конфликты с каталогами Git и OpenSpec.

## Capabilities

### Modified Capabilities

- `agent-tooling`: повторная установка пропускает совпадающие копии, CI отклоняет конфликты имён.

## Impact

[Задача #1879](https://github.com/silentroach/kpshelkovo/issues/1879). Меняются [команды](/package.json), [тесты](/scripts/agent-tooling.test.mjs), [CI](/.github/workflows/agent-tooling.yml) и [инструкция](/docs/development.md). Версии и состав скиллов сохраняются.
