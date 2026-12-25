# Восстановление VPS с нуля

Сверено с сервером 21 декабря 2026 года. На эту дату работают статический сайт и прокси для медиа. Сервер подготовлен к первой поставке API. Полное восстановление сайта на пустой машине пока не проверяли.

## Что сохранить вне VPS

- Доступ к панели провайдера, DNS, GitHub Actions и объектному хранилищу. Статику можно собрать из `master`. Оригиналы медиа хранятся в S3, локальный кеш nginx можно потерять.
- Доступ администратора по SSH и ключ доставки. Если приватный ключ доставки утерян, выпустите новую пару и замените `DEPLOY_SSH_KEY` в Actions. Сохраните отдельно `YANDEX_MAPS_API_KEY` и `INDEXNOW_KEY`. Значения секретов из Actions прочитать обратно нельзя.
- Для быстрого старта HTTPS пригодится зашифрованная копия `/etc/letsencrypt` целиком, включая `archive`, ссылки `live`, параметры TLS и хук обновления. Если ключи могли утечь, перевыпустите их.

## 1. Подготовить чистую машину

Команды рассчитаны на Ubuntu 26.04 LTS.

Откройте снаружи TCP 80 и 443, разрешите SSH администратору и исполнителю Actions. Проверьте отпечаток нового SSH-ключа хоста через консоль провайдера. Для диагностики используйте SSH-туннель. Команды ниже выполняет root на новой машине.

```sh
apt-get update
apt-get install nginx libnginx-mod-http-brotli-filter libnginx-mod-http-brotli-static \
  certbot python3-certbot-nginx rsync sudo ca-certificates openssh-server
adduser --disabled-password --comment '' deploy
install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
install -d -o deploy -g deploy -m 755 /var/www/kpshelkovo-online /var/www/media-kpshelkovo-online
```

Установите публичный ключ доставки в `/home/deploy/.ssh/authorized_keys` (владелец `deploy:deploy`, режим `600`). Установите [правила sudo](/ops/nginx/deploy-nginx.sudoers) как `/etc/sudoers.d/deploy-nginx` (`root:root`, `0440`), проверьте `visudo -c` и `sudo -l -U deploy`. Берегите ключ как административный: workflow устанавливает скрипты, которые затем выполняет root.

## 2. Подготовить HTTPS до первой доставки

1. Направьте DNS основного имени, `www` и `media` на новый VPS. Проверьте и A, и AAAA. Для всех трёх имён временно задайте в стандартном HTTP-хосте nginx `root /var/www/kpshelkovo-online;`. Проверьте `nginx -t` перед `systemctl reload nginx`. Убедитесь, что контрольный файл из `.well-known/acme-challenge/` доступен по HTTP на всех трёх именах.
2. Восстановите `/etc/letsencrypt` из копии или выпустите общий сертификат:

   ```sh
   certbot certonly --webroot -w /var/www/kpshelkovo-online \
     --cert-name kpshelkovo.online -d kpshelkovo.online \
     -d www.kpshelkovo.online -d media.kpshelkovo.online
   ```

3. Проверьте `fullchain.pem` и `privkey.pem` в `/etc/letsencrypt/live/kpshelkovo.online/`. Оба виртуальных хоста также требуют `/etc/letsencrypt/options-ssl-nginx.conf` и `/etc/letsencrypt/ssl-dhparams.pem`. `certonly --webroot` может их не создать. Возьмите недостающие файлы из пакета `python3-certbot-nginx` (`dpkg -L python3-certbot-nginx | grep -E 'options-ssl-nginx.conf|ssl-dhparams.pem'`) или из резервной копии.
4. Восстановите исполняемый хук `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx` с `#!/bin/sh` и `nginx -t && systemctl reload nginx`. Включите `systemctl enable --now nginx certbot.timer`.

## 3. Вернуть сайт

В Actions сверьте `DEPLOY_HOST`, `DEPLOY_PORT` (обычно `22`), `DEPLOY_USER` (`deploy`), `DEPLOY_KNOWN_HOSTS` и `DEPLOY_WWW_PATH` (`/var/www/kpshelkovo-online`). Особенно важен последний путь: `rsync --delete` удаляет лишние файлы в каталоге назначения.

Запустите [CI/CD](/.github/workflows/ci.yml) вручную для `master`. Он установит скрипты nginx, правила перезапуска, заголовки и оба виртуальных хоста, затем синхронизирует статику и страницу ошибки медиа. После успешной установки уберите временный сайт `default` из `sites-enabled`, выполните `nginx -t` и только при успехе `systemctl reload nginx`.

- `certbot renew --dry-run` проходит для всех трёх имён.
- `https://kpshelkovo.online/` отвечает `200`, `www` перенаправляет на основной домен. Проверьте существующий медиафайл и `404` для отсутствующего файла.
- Проверьте результат [IndexNow](/README.md#indexnow). Очередь из домашнего каталога старого `deploy` при потере диска пропадает.

## 4. API

Ручной запуск поставки статики не обновляет API. Для восстановления нужен проверенный digest из последней успешной поставки и доступ к образу и его подписи в GHCR. Сохраните их при настройке очистки реестра. См. [границу сайта и API](/docs/decisions/044-site-api-boundary.md).

### Подготовить пользователя и Quadlet

На новой машине из доверенной копии репозитория выполните от root:

```sh
apt-get install --no-install-recommends podman uidmap passt dbus-user-session curl jq
adduser --disabled-password --comment '' kps-api
grep '^kps-api:' /etc/subuid /etc/subgid
loginctl enable-linger kps-api
systemctl start "user@$(id -u kps-api).service"
install -d -m 755 /usr/local/lib/kps-api
install -m 644 ops/api/kps-api.container.in /usr/local/lib/kps-api/
install -m 644 ops/api/kps-worker.container.in /usr/local/lib/kps-api/
install -m 755 ops/api/release /usr/local/lib/kps-api/
```

Проверьте, что пользователю выделены диапазоны в обоих файлах. `linger` запускает пользовательский systemd при загрузке без входа по SSH. Для команд ниже в административной оболочке определите:

```sh
api() ( cd / && sudo -H -u kps-api env XDG_RUNTIME_DIR="/run/user/$(id -u kps-api)" "$@"; )
api podman info --format '{{.Host.Security.Rootless}} {{.Host.CgroupsVersion}}'
```

Ожидается `true v2`. Установите [Cosign v3.1.7](https://github.com/sigstore/cosign/releases/tag/v3.1.7) в `/usr/local/bin/cosign`. Для `cosign-linux-amd64` проверьте SHA-256 `51c91de4d1a42872db0067b48518175e8cb08f6c1d53c21bdc8cb1c552f53afe` перед установкой. Проверьте `api cosign version`.

Если пакет `ghcr.io/silentroach/kpshelkovo/api` закрытый, создайте отдельный токен с `read:packages` и доступом к пакету. Для первичной авторизации выполните `api install -d -m 700 /home/kps-api/.docker` и `api podman login --compat-auth-file /home/kps-api/.docker/config.json ghcr.io`. Введите логин и токен по запросу. Файл с правами `600` должны читать Podman и Cosign от имени `kps-api`. В контейнер он не передаётся.

Через `visudo -f /etc/sudoers.d/kps-api` разрешите пользователю доставки запускать только установленный скрипт от имени `kps-api`:

```sudoers
deploy ALL=(kps-api) NOPASSWD: /usr/local/lib/kps-api/release
```

Проверьте `visudo -c` и `sudo -l -U deploy`. Администратор обновляет [скрипт](/ops/api/release) и шаблоны [API](/ops/api/kps-api.container.in) и [фоновой службы](/ops/api/kps-worker.container.in) вместе. Доставка образа их не перезаписывает. Для `deploy-api` обязателен `DEPLOY_KNOWN_HOSTS` с проверенным ключом хоста.

При push в `master` после общей сборки параллельно стартуют публикация статики и упаковка API. Образ подписывает `ci.yml` через GitHub OIDC. Переключение на VPS начинается после успеха обоих заданий. Если проверка подписи не прошла, проверьте доступ `kps-api` к GHCR, адрес репозитория, путь workflow и ветку в сертификате. Службы с рабочим образом продолжают работать.

### Подключить хранилища

До первого обновления с хранилищами проверьте `good` и публичный `ping`. Сохраните прежние файлы из `/usr/local/lib/kps-api`. На время замены файлов остановите новые поставки. Сначала установите [конфигурацию сайта](/ops/nginx/kpshelkovo-online.conf), выполните `nginx -t` и только после успеха перезагрузите конфигурацию. Извне `/api/health/live` и `/api/health/ready` должны возвращать `404`.

#### Добавить очистку на работающем сервере

До первого выпуска с очисткой проверьте, что роли и секрета `worker` ещё нет. Сохраните копию `pg_hba.conf`, добавьте `worker` в [правило API](/ops/storage/pg_hba.conf) и перечитайте конфигурацию PostgreSQL. Вход в nginx и API оставьте закрытым. В закрытой консоли root без трассировки выполните:

```bash
(
    set -euo pipefail
    umask 077
    file=$(mktemp /run/kps-worker.XXXXXXXX)
    trap 'rm -f "$file"' EXIT
    openssl rand -hex 32 | tr -d '\n' > "$file"
    sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps <<'SQL'
create role worker login;
grant connect on database kps to worker;
SQL
    { cat "$file"; echo; cat "$file"; echo; } |
        setsid --wait sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps -c '\password worker'
    api podman secret create worker - < "$file"
)
```

При ошибке сверьте состояние роли и секрета перед повтором. После успешной поставки перейдите к [проверке реплик](#проверить-реплики). Действующие пароли `api`, `migrator` и Valkey остаются прежними.

#### Настроить хранилища на новой машине

Инструкция ниже рассчитана на чистые выделенные службы. Установите `postgresql` и `valkey-server`.

В закрытой консоли root без трассировки подготовьте четыре разных пароля. Не сохраняйте их в репозитории или в переменных Actions. Podman хранит секреты локально у `kps-api`. Для переноса на другой сервер потребуется защищённая копия или смена паролей.

```bash
umask 077
secrets=$(mktemp -d /run/kps.XXXXXXXX)
for name in api-pg api-valkey migrator worker; do
    openssl rand -hex 32 | tr -d '\n' | tee "$secrets/$name" | api podman secret create "$name" -
done
```

В [ops/storage](/ops/storage/) храним только отличия от пакетных настроек Ubuntu. Применяйте их вручную. Перед изменением сохраните копии затронутых файлов на VPS в каталоге, доступном только root. Для отката верните копии, уберите добавленные фрагменты и перезапустите затронутые службы. При изменении настроек systemd сначала выполните `systemctl daemon-reload`.

В каталоге кластера PostgreSQL (`/etc/postgresql/18/main` для PostgreSQL 18) скопируйте [postgresql.conf](/ops/storage/postgresql.conf) в `conf.d/kps.conf`. Проверьте, что основной файл подключает `conf.d`. В начало штатного `pg_hba.conf` вставьте [правило API](/ops/storage/pg_hba.conf) перед общим правилом `peer`. Сохраните вход администратора через `peer`. Перезапустите кластер.

Перед открытием приёма заявок, в том числе на уже работающем сервере, проверьте через `SHOW` настройки PostgreSQL: `log_destination = stderr`, `log_error_verbosity = terse`, `log_statement = none`, `log_parameter_max_length_on_error = 0`. В обычном текстовом журнале `terse` сохраняет сообщение об ошибке, но убирает `DETAIL` с данными отклонённой строки. Это касается всего выделенного кластера. Для `csvlog` и `jsonlog` такой защиты недостаточно. [Проверку с ошибкой записи](/apps/api/accounts.md#заявки-на-изолированной-базе) проводите только на одноразовой базе.

На новой машине выполните:

```bash
sudo -u postgres createdb kps
sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps <<'SQL'
CREATE ROLE api LOGIN;
CREATE ROLE migrator LOGIN;
CREATE ROLE worker LOGIN;
REVOKE ALL ON DATABASE kps, postgres, template1 FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE kps TO api, worker;
GRANT CONNECT, CREATE ON DATABASE kps TO migrator;
SQL
for role in api migrator worker; do
    file=$role
    if [ "$role" = api ]; then file=api-pg; fi
    { cat "$secrets/$file"; echo; cat "$secrets/$file"; echo; } |
        setsid --wait sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps -c "\\password $role"
done
```

Скопируйте [valkey.conf](/ops/storage/valkey.conf) в `/etc/valkey/kps.conf` и в конце штатного `/etc/valkey/valkey.conf` добавьте `include /etc/valkey/kps.conf`. В файле проекта поясняется, почему для сессий выбрали `volatile-lru`. При обновлении заменяйте только `kps.conf`.

Процессы на VPS могут подключиться к сокету, но команды требуют пароля. Правила доступа с хешем пароля храните только на VPS. На новой машине отключите пользователя по умолчанию и разрешите `api` только `PING`. Если в основном файле нет других правил пользователей или `aclfile`, добавьте:

```bash
hash=$(sha256sum "$secrets/api-valkey" | cut -d ' ' -f1)
printf 'user default reset off\nuser api reset on #%s +ping\n' "$hash" >> /etc/valkey/valkey.conf
```

Установите [дополнение systemd](/ops/storage/valkey-server.service.conf) в `/etc/systemd/system/valkey-server.service.d/kps.conf` и выполните `systemctl daemon-reload`. Перезапустите Valkey. Проверьте `ss -lx` и отсутствие слушающих TCP-портов 5432 и 6379 через `ss -lnt`. Убедитесь, что с неверными паролями обе службы отказывают в доступе.

После проверки удалите временные файлы: `rm "$secrets"/{api-pg,api-valkey,migrator,worker}` и `rmdir "$secrets"`. При загрузке VPS проверьте, что обе службы успели создать каталоги до запуска реплик. Обычная поставка запускает миграции один раз из проверенного образа под ролью `migrator`. При ошибке проверьте доступность сокета, пароль и журнал миграций, прежде чем повторить поставку. Схема должна оставаться совместимой с предыдущим образом. Работайте только с вымышленными данными до [настройки резервных копий](https://github.com/silentroach/kpshelkovo/issues/1663) и разрешения регистрации.

### Проверить реплики

При первой поставке скрипт создаёт `~kps-api/.config/containers/systemd/kps-api-{3101,3102}.container`. Сгенерированные службы запускаются через `default.target`. Для диагностики:

```sh
api systemctl --user status kps-api-{3101,3102}.service
api journalctl --user -u kps-api-3101 -u kps-api-3102 -n 60
ss -lnt '( sport = :3101 or sport = :3102 )'
api podman inspect --type container --format '{{.Name}} {{.ImageName}} {{.State.Status}}' kps-api-3101 kps-api-3102
for port in 3101 3102; do
    curl -fi "http://127.0.0.1:$port/api/health/ready"
done
curl -i https://kpshelkovo.online/api/v1/ping
```

Обе реплики должны быть `running` с одним и тем же `@sha256:…`, порты открыты только на `127.0.0.1`. Проверьте извне, что оба порта недоступны. Ожидаемый ответ nginx: `200`, `Cache-Control: no-store`, `{"status":"ok"}`. В `/var/log/nginx/kps-api-access.log` после нескольких запросов должны встретиться оба порта. Если локально оба отвечают, а снаружи приходит ошибка, проверьте `nginx -t`, виртуальный хост и сертификат.

### Вернуть рабочий образ

Состояние хранится в `/home/kps-api/.local/state/kps-api`: `good` содержит подтверждённый digest, `previous` хранит предшествующий. До переключения сервер проверяет подпись и загружает образ. Прежний рабочий образ сохраняйте локально. При ошибке до подтверждения сервер возвращает `good`, при первой неудачной поставке останавливает обе реплики. Проверьте фактическое состояние обеих служб, особенно если во время поставки перезагрузился VPS.

Дождитесь окончания активной поставки. Если GHCR недоступен, а обе конфигурации Quadlet уже указывают на `good`, перезапустите службы с локальным образом:

```sh
api cat /home/kps-api/.local/state/kps-api/good
api grep '^Image=' /home/kps-api/.config/containers/systemd/kps-api-{3101,3102}.container
```

Только при совпадении обоих digest с `good` выполните `api systemctl --user restart kps-api-{3101,3102}.service`. `Pull=never` исключает загрузку из реестра. Проверьте обе реплики и ответ nginx.

В `good` и `previous` после digest стоит `worker` для двух реплик с хранилищами и одной службы `kps-worker`, `storage` для реплик без очистки. Старые записи содержат только digest. Для них при откате сервер проверяет `ping`. При повреждении записи остановитесь и сверьте её с журналом поставки.

Для режима `worker` проверьте `api podman logs --tail 5 kps-worker` и digest всех трёх контейнеров. Очистка выполняется при запуске и каждый час. В журнале `cleanup ok` и два счётчика. При сбое systemd повторяет запуск через 15 секунд. При откате к версии без очистки скрипт останавливает службу и удаляет её Quadlet. Проверьте, что `/api/v1/profile` и `POST /api/v1/deletion` возвращают `404` снаружи и на обеих репликах. Откат не вернёт удалённые данные.

Для повторной поставки `good` с хранилищами или возврата к `previous` с проверкой подписи нужен доступ к GHCR. Сверьте нужный digest с журналом успешной поставки. На доверенной машине с Bash 5, SSH, curl и jq проверьте ключ хоста и загрузите ключ доставки в SSH-агент. Из корня репозитория выберите одну команду:

```sh
# Повторная поставка с миграциями
DEPLOY_HOST=kpshelkovo.online bash ops/api/deploy.sh "$digest"
# Откат только к previous, без миграций
DEPLOY_HOST=kpshelkovo.online bash ops/api/deploy.sh "$digest" restore
```

В `digest` передайте полное значение с `sha256:`. По умолчанию используется `deploy` и порт 22. Скрипт проверяет публичный адрес с этой машины и подтверждает версию по тому же SSH-соединению. При отказе или отсутствии подтверждения в течение 60 секунд после готовности сервер запускает откат. Даже успешный откат оставляет поставку с ошибкой. Повторите проверку обеих реплик и публичного ответа.

### Освободить место

После подтверждения выпуска [серверный скрипт](/ops/api/release) под блокировкой поставки удаляет старые локальные образы API без тега. Он сохраняет `good`, `previous` и образы всех контейнеров, включая остановленные. Для включения очистки обновите `/usr/local/lib/kps-api/release` командой `install` из раздела установки. Поставка образа сама скрипт не обновляет.

Если скрипт не может проверить обе версии или Podman сообщает об ошибке, в журнале `deploy-api` появится `Warning: API image cleanup incomplete`. Выпуск останется успешным. При первой поставке ещё нет `previous`, поэтому скрипт пропустит очистку с тем же предупреждением.

Если места не хватает уже при загрузке образа, проверьте свободные байты и inode (записи для файлов и каталогов):

```bash
df -h /home/kps-api
df -i /home/kps-api
api podman system df
api podman images --digests --no-trunc
api podman ps -a --no-trunc --format '{{.ImageID}}'
```

Для ручной очистки остановите запуск новых поставок и дождитесь завершения текущей. Сверьте ID для `good` и `previous` через `api podman image inspect --format '{{.Id}}' "ghcr.io/silentroach/kpshelkovo/api@$digest"`. Если версию установить не удалось, прервите очистку. Исключите оба ID и все ID из `podman ps -a`. Для каждого оставшегося старого образа API без тега подставьте его digest в `api podman rmi --no-prune "ghcr.io/silentroach/kpshelkovo/api@$digest"`. Не применяйте `--force` и общую очистку неиспользуемых образов: можно потерять резервную версию.
