# Shelkovo Workspace

Монорепозиторий для сайтов и shared-пакетов Шелково.

Это эксперимент, где в проекте **не написано ни строчки кода руками**. Руками редко, но правится только markdown-документы.

## Состав

```text
apps/
  www/       # основное Astro-приложение kpshelkovo.online
  media/     # статическая 404 для media.kpshelkovo.online
packages/
  ui/        # shared styles / UI primitives
  url/
  format/
  geo/
docs/        # документация и дизайн-гайды
ops/         # nginx и deploy-конфиги
```

## Команды

Установка окружения разработки из чистого checkout:

```bash
pnpm agents:setup
```

Нужны Git, Node.js 26.15.1 или новее и версия pnpm из `packageManager`. Обычный `pnpm install` устанавливает зависимости и базовые скиллы OpenSpec в текущий ворктри. `pnpm agents:setup` добавляет остальные скиллы проекта. После установки перезапусти OpenCode. Подробности и порядок обновления описаны в [руководстве разработчика](/docs/development.md#чистый-checkout).

Для работы с аудиозаписями см. [как расшифровать встречу и разметить голоса](/docs/meeting-audio.md).

Работа начинается с обычного запроса. Агент выбирает OpenSpec или короткий путь по разделу [«Жизненный цикл изменений»](AGENTS.md#жизненный-цикл-изменений) — это единый источник политики проекта.

```bash
# основной сайт на :4321 и media app на :4322
pnpm dev

# локальный каталог компонентов на :6006
pnpm storybook

# проверки
pnpm lint
pnpm typecheck
pnpm test

# сборка
pnpm build
```

## Выходы сборки

- `dist/www` — основной сайт `kpshelkovo.online`
- `dist/media` — статическая 404 для `media.kpshelkovo.online`

## Деплой

[Восстановление VPS с нуля](/docs/vps-recovery.md) · [Локальный запуск API](/apps/api/README.md)

- `kpshelkovo.online` получает содержимое `dist/www`
- `www.kpshelkovo.online` перенаправляет на основной сайт
- `media.kpshelkovo.online` получает error app из `dist/media`, а остальные запросы проксирует в S3
- nginx-конфиги лежат в `ops/nginx/`

### IndexNow

Политика «только новые индексируемые страницы» и её причины — в [ADR-027](/docs/decisions/027-indexnow-new-pages-only.md). Порядок production-публикации задаёт [CI/CD workflow](/.github/workflows/ci.yml), подготовку ключа и отправку выполняет [scripts/indexnow.ts](/scripts/indexnow.ts).

1. Build сохраняет URL после sitemap-фильтров в приватный `apps/www/dist/indexnow-urls.json`. Он формируется из того же прохода сериализации, что и sitemap, остаётся вне публичного `dist/www` и не требует обратного чтения XML.
2. Из repository secret `INDEXNOW_KEY` команда `prepare` создаёт UTF-8 файл `dist/www/{key}.txt`. [Helper](/apps/www/src/lib/indexnow.ts) проверяет формат и зарезервированные имена, не перезаписывает уже существующий файл. Ключ не коммитят; при ротации меняют secret, следующий deploy публикует новый файл и удаляет старый через `rsync --delete`.
3. При публикации сайта `rsync` записывает отчёт о переданных файлах на runner. Каждый запуск использует только свой отчёт.
4. После публикации сайта команда `submit` выбирает только новые обычные файлы `index.html` с rsync-маркером `<f+++++++++`, пересекает их URL с манифестом текущей сборки и удаляет дубли. Изменения, удаления, assets и отсутствующие в манифесте URL, включая исключённые `noindex`-страницы, не отправляются. Существующая страница, ставшая индексируемой, нового файла не создаёт.
5. `submit` загружает публичный `https://kpshelkovo.online/{key}.txt` без кеша и редиректов и сверяет содержимое с ключом. При пустом списке URL на этом работа заканчивается. Иначе `@jdevalk/seo-graph-core` отправляет каждую пачку один раз. Если все запросы получили HTTP 200 или 202, в сводке появятся адреса и число запросов.

#### Если IndexNow недоступен

Ошибки подготовки ключа и отправки видны в логе GitHub Actions. Деплой продолжается. Если ключ не удалось подготовить или проверить, скрипт пропускает отправку. Перезапускать деплой ради IndexNow не нужно: очереди нет, поисковики смогут найти страницы через sitemap.

[Nginx](/ops/nginx/kpshelkovo-online.conf) отдаёт файл ключа как `text/plain` с `Cache-Control: no-store`. [Как настроить секрет в GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).

## Яндекс Метрика

Флаг `analytics.metrika.enabled` в [конфиге аналитики](/apps/www/src/config/analytics.ts) управляет подключением счётчика только при сборке. Сейчас Метрика включена в конфиге (`true`). Для отключения установи `false`, для повторного включения — `true`. После изменения флага выполни `pnpm build` и опубликуй новую сборку через обычный deploy.

Клиентский runtime не читает конфиг. При отключении готовый HTML не содержит маркера счётчика и `noscript`-пикселя; загрузка Метрики, просмотры и цели не запускаются. В dev Метрика всегда выключена; `LIGHTHOUSE_DISABLE_ANALYTICS=true` принудительно выключает её и при `enabled: true`.

## Автоматическое обновление данных

Часть данных проекта обновляет Hermes Agent, который авторизуется через GitHub App `kpshelkovo-hermes-agent`. Агент создаёт отдельную ветку, запускает проверки и предлагает изменения через pull request — напрямую в `master` данные не записываются.

## Где искать детали

- www-specific правила: `apps/www/AGENTS.md`
- дизайн-гайд и визуальные правила: `docs/design/design-code-shelkovo.md`
