# Локальный запуск API

Нужны Node.js 26 и pnpm из корневого `package.json`. Из корня репозитория:

```sh
pnpm install --frozen-lockfile
pnpm --filter @shelkovo/api build
pnpm --filter @shelkovo/api start
```

Сервер слушает `127.0.0.1:3000`. После правок пересоберите и перезапустите его.
Docker, серверные секреты и хранилища для этого не нужны. `pnpm dev` запускает сайты без API.

Проверка: `curl -i http://127.0.0.1:3000/api/v1/ping`. Ожидайте `200`, `Cache-Control: no-store` и `{"status":"ok"}`.

## Проверка образа

```sh
docker build -f apps/api/Dockerfile -t kps-api:local .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:3000:3000 kps-api:local
```

В контейнере `API_HOST=0.0.0.0`, поэтому публикуйте порт только на loopback хоста.
В образе Distroless нет оболочки. Проверяйте ответ тем же `curl` с хоста.
При обновлении Node.js обновите digest обеих баз в [Dockerfile](/apps/api/Dockerfile).
