# Локальный запуск API

Нужны Node.js 26 и pnpm из корневого `package.json`. Из корня репозитория:

```sh
pnpm install --frozen-lockfile
pnpm --filter @shelkovo/api... build
pnpm --filter @shelkovo/api start
```

Сервер слушает `127.0.0.1:3000`. После правок пересоберите и перезапустите его.
Docker, серверные секреты и хранилища для этого не нужны. `pnpm dev` запускает сайты без API.

Проверка: `curl -i http://127.0.0.1:3000/api/v1/ping`. Ожидайте `200`, `Cache-Control: no-store` и `{"status":"ok"}`.

## Локальный запуск с PostgreSQL и Valkey

После сборки выше остановите обычный API. Для этого режима нужны Docker с Compose и OpenSSL.
Из корня перейдите в `apps/api`. Один раз создайте два файла с разными случайными паролями:

```sh
cd apps/api
mkdir -p docker
(
  set -eC
  umask 077
  {
    echo "API_PG_PASSWORD=$(openssl rand -hex 32)"
    echo "API_VALKEY_PASSWORD=$(openssl rand -hex 32)"
  } > .env
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "MIGRATOR_PASSWORD=$(openssl rand -hex 32)"
  } > docker/.env
)
```

Оба файла игнорируются Git. Приложение читает только `.env`. Пользователи с доступом
к Docker видят пароли в окружении контейнеров. Не публикуйте вывод `docker inspect`
и `docker compose config`. Используйте только вымышленные данные.

```sh
pnpm storage up -d --wait
pnpm db:migrate
pnpm start:local
```

PostgreSQL слушает `127.0.0.1:15432`, Valkey `127.0.0.1:16379`, API `127.0.0.1:3000`.
Команда `pnpm db:migrate` применяет SQL из `drizzle/` от имени `migrator`.
Её можно повторить. После изменения `drizzle/schema.ts` выполните `pnpm db:generate`,
проверьте SQL и права роли `api`, добавьте миграцию и метаданные в Git.

Из второго терминала в `apps/api` проверьте ответы:

```sh
curl -i http://127.0.0.1:3000/api/health/live
curl -i http://127.0.0.1:3000/api/health/ready
```

Оба запроса возвращают `200`. Остановите службу командой `pnpm storage stop valkey`.
Теперь `ready` вернёт `503` в течение двух секунд, а `live` и `/api/v1/ping` сохранят `200`.
После `pnpm storage start valkey` дождитесь переподключения и повторите запросы.
Проделайте то же с `postgres`. Проверка `ready` подтверждает связь с обеими службами,
статус миграций проверяйте отдельно. При обычном запуске оба служебных адреса возвращают `404`.

Остановите API через Ctrl+C. Команда `pnpm storage down` сохраняет том PostgreSQL.
**`pnpm storage down -v` удаляет все локальные данные проекта Compose.**
Используйте её только для полного сброса. Пароли PostgreSQL задаются при создании тома.
После сброса повторите запуск с `pnpm storage up -d --wait` и примените миграции.

## Проверка образа

Локально `Dockerfile.local` собирает приложение из исходников. Запустите из корня репозитория:

```sh
docker build -f apps/api/Dockerfile.local -t kps-api:local .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:3000:3000 kps-api:local
```

В контейнере `API_HOST=0.0.0.0`, поэтому публикуйте порт только на loopback хоста.
В образе Distroless нет оболочки. Проверяйте ответ тем же `curl` с хоста.

При push в `master` [CI](/.github/workflows/ci.yml) берёт `dist` из общей сборки `pnpm build`.
`pnpm deploy` готовит каталог с производственными зависимостями. Этот каталог служит контекстом
для [Dockerfile](/apps/api/Dockerfile). При обновлении Node.js сверьте digest Distroless в обоих
файлах и обновите образ сборки в [Dockerfile.local](/apps/api/Dockerfile.local).

Проверить образ с хранилищами можно из корня: `bash ops/api/check-image.sh kps-api:local`.
Нужны Docker Compose с поддержкой `!reset`, Bash, curl, jq и OpenSSL. Скрипт создаёт
отдельный проект Compose, дважды запускает `dist/migrate.js`, сверяет журнал и права
и запускает `dist/server.js` с паролями приложения. После проверки удаляет тестовые тома.
Оба процесса подключаются через Unix-сокеты. На VPS [службы и секреты](/docs/vps-recovery.md#4-api)
готовит администратор. Обычный запуск образа без аргументов по-прежнему обслуживает только `ping`.
