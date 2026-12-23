# Локальный запуск API

Нужны Node.js 26.15.1 или новее и pnpm из корневого `package.json`. Из корня репозитория:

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
Если у вас уже есть `apps/api/.env`, перенесите `API_PG_PASSWORD` и `API_VALKEY_PASSWORD`
в корневой `.env`, сохранив остальные строки. Оставьте `apps/api/docker/.env` на месте.
Для существующих томов нужны прежние пароли. После переноса пропустите генерацию и перейдите в `apps/api`.

Для новой установки один раз выполните из корня:

```sh
cd apps/api
mkdir -p docker
(
  set -eC
  umask 077
  if grep -qE '^API_(PG|VALKEY)_PASSWORD=' ../../.env 2>/dev/null || test -e docker/.env; then
    echo 'Сначала проверьте существующие пароли'
    exit 1
  fi
  {
    echo
    echo "API_PG_PASSWORD=$(openssl rand -hex 32)"
    echo "API_VALKEY_PASSWORD=$(openssl rand -hex 32)"
  } >> ../../.env
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "MIGRATOR_PASSWORD=$(openssl rand -hex 32)"
    echo "WORKER_PASSWORD=$(openssl rand -hex 32)"
  } > docker/.env
)
```

Для существующего тома без роли `worker` один раз выполните в `apps/api`:

```sh
grep -q '^WORKER_PASSWORD=' docker/.env || echo "WORKER_PASSWORD=$(openssl rand -hex 32)" >> docker/.env
pnpm storage up -d --wait
pnpm storage exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d kps <<'SQL'
\getenv password WORKER_PASSWORD
create role worker login password :'password';
grant connect on database kps to worker;
SQL
```

Оба файла игнорируются Git. Приложение читает только корневой `.env`. Пользователи с доступом
к Docker видят пароли в окружении контейнеров. Не публикуйте вывод `docker inspect`
и `docker compose config`. Для автотестов используйте только вымышленные данные.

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

## Вход через Яндекс ID

По умолчанию маршруты входа и профиля выключены. Для проверки используйте вымышленные данные.
После `pnpm storage up -d --wait` и `pnpm db:migrate` в `apps/api` выполните
`RUN_STORAGE_TESTS=1 pnpm test`. Тесты поднимают экземпляры API на свободных локальных
портах и имитируют ответы Яндекса. Они пишут тестовые данные в локальные хранилища.
Без переменной `RUN_STORAGE_TESTS` Docker для тестов не нужен.

Для запуска модуля с `pnpm start:local` в корневом `.env` нужны `API_YANDEX_ENABLED=true`,
`API_SITE_ORIGIN` (HTTPS origin без пути и завершающего слеша), `API_YANDEX_CLIENT_ID`
и `API_YANDEX_CLIENT_SECRET`. Сам API слушает HTTP на loopback, поэтому браузеру для
защищённых cookie нужен локальный HTTPS-вход. [Параметры Яндекс ID](/apps/api/yandex.md).
До решения о запуске вход вручную проверяет только владелец со своим аккаунтом в
[локальном окружении](/docs/development.md#локальный-вход-через-яндекс-id). На VPS перед включением нужно отдельно
настроить секреты, маршрутизацию, исключить параметры callback из журналов и выдать Valkey
права `~as:* ~aa:* +ping +get +set +del +getdel +pexpireat` (локальный `+pttl` нужен тестам).

Пути ниже указаны относительно `/api/v1/`. В запросах на изменение нужен `Origin` сайта,
а при активной сессии ещё и `X-CSRF-Token` из текущего профиля или `GET session/csrf`.

- `POST auth/login?returnTo=...` принимает путь текущей страницы. Клиент открывает
  `authorizationUrl` из ответа в браузере. Яндекс возвращает браузер на `/auth/callback/`.
  Страница отправляет `state` и `code` либо `error` в JSON на `POST auth/callback`.
  Для этого запроса нужны `Origin` и cookie попытки входа. Токен прежней формы не нужен.
  При успехе страница открывает `redirectUrl` на том же сайте.
  Если обменять код или получить профиль у Яндекса не удалось, API вернёт `502`. Начните вход заново.
- `GET session` возвращает только данные шапки. `GET profile` добавляет почту при наличии
  и CSRF-токен. Храните токен в памяти страницы. При `403` старую форму повторно не отправляйте.
- `DELETE session` завершает текущую сессию, `DELETE session?all=true` — все, включая текущую.
  Ответ `401` означает отсутствие действующей сессии, `503` — временную ошибку хранилища.
- `POST deletion/verify` начинает повторную проверку Яндекс ID. После возврата и явного
  подтверждения `POST deletion` принимает одноразовое разрешение `grant` в JSON.
  Ответ `204` заменяет сеанс ограниченным: доступны статус, выход и `DELETE deletion`
  для отмены. При отмене `204` снова заменяет сеанс. После каждой замены запросите
  `GET profile` для получения актуального состояния и нового CSRF-токена.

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
