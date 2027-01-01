# Design

## Context

Закреплённый [skills@1.13.1](https://github.com/vercel-labs/skills/blob/v1.13.1/docs/commands.md#skills-install) восстанавливает скиллы по ревизии и пути из lock-файла, проверяет хеши и пропускает совпадающие копии.

## Decisions

- Запускать `skills install --frozen-lockfile` прямо в ворктри. Явно выбрать OpenCode и отключить личную конфигурацию по [ADR-038](/docs/decisions/038-openspec-development-workflow.md).
- В `test:agent-tooling` сверять имена из lock-файла с каталогами под контролем Git и именами скиллов OpenSpec. CI запускает тест до установки.

## Risks / Trade-offs

При совпадении имён CLI может заменить файлы проекта. Локально после правки lock-файла тест запускают отдельно. Обработку ошибок установки оставляем CLI.
