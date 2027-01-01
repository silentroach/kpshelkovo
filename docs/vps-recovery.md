# Восстановление VPS с нуля

29 декабря 2026 года на чистом VPS с Ubuntu 26.04 проверили перенос действующего сертификата, доставку статики из GitHub Actions, медиапрокси, миграции пустой базы и запуск обеих реплик API и `worker` до смены DNS.

## Если старый VPS ещё работает

1. Проверьте, есть ли в базе `kps` аккаунты, заявки, события безопасности или другие данные, которые нельзя восстановить из репозитория. Журнал Drizzle и исходный справочник посёлков создают миграции. Если есть пользовательские данные или возможны новые записи, сначала согласуйте перенос данных и порядок остановки записи.
2. Подготовьте новую машину, HTTPS и хранилища по разделам ниже. Для каждого VPS используйте одно постоянное SSH-соединение. Передавайте его сокет через `ssh -S "$socket" -o ProxyCommand=false`: если соединение оборвалось, команда завершится ошибкой.
3. Оставьте старый VPS обслуживать все три имени. Сборка читает изображения через действующий `media.kpshelkovo.online`, а IndexNow проверяет файл ключа на действующем сайте. Проверьте их доступность. Дождитесь завершения активных поставок и договоритесь о паузе в обновлениях `master`.
4. Перенаправьте доставку на новый VPS, выложите [статику](#3-вернуть-сайт) и [API](#первая-поставка-api-до-смены-dns). Проверьте ответы нового nginx. Затем [переключите DNS](#переключение-dns).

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

**С действующим сертификатом.** До смены DNS восстановите `/etc/letsencrypt` из защищённой копии либо передайте файлы между доверенными машинами потоком через SSH. Сохраните ссылки `live/kpshelkovo.online`, их цели в `archive`, файл `renewal/kpshelkovo.online.conf` и соответствующий аккаунт из `accounts`. Закрытые ключи должны оставаться доступны только root. Сверьте отпечатки сертификата на обеих машинах, проверьте соответствие ключа сертификату и все три имени в `certbot certificates`. Убедитесь, что в настройках продления для каждого имени указан webroot `/var/www/kpshelkovo-online`.

**Без действующего сертификата.** Для выпуска через HTTP направьте основное имя, `www` и `media` на новый VPS. Проверьте A и AAAA. Для всех трёх имён временно задайте в стандартном HTTP-хосте nginx `root /var/www/kpshelkovo-online;`. Выполните `nginx -t` перед `systemctl reload nginx`. Убедитесь, что контрольный файл из `.well-known/acme-challenge/` доступен по HTTP на всех трёх именах. Выпустите общий сертификат:

```sh
certbot certonly --webroot -w /var/www/kpshelkovo-online \
  --cert-name kpshelkovo.online -d kpshelkovo.online \
  -d www.kpshelkovo.online -d media.kpshelkovo.online
```

**В обоих случаях:**

- Проверьте `fullchain.pem` и `privkey.pem` в `/etc/letsencrypt/live/kpshelkovo.online/`. Оба виртуальных хоста также требуют `/etc/letsencrypt/options-ssl-nginx.conf` и `/etc/letsencrypt/ssl-dhparams.pem`. `certonly --webroot` может их не создать. Возьмите недостающие файлы из пакета `python3-certbot-nginx` (`dpkg -L python3-certbot-nginx | grep -E 'options-ssl-nginx.conf|ssl-dhparams.pem'`) или из резервной копии.
- Восстановите исполняемый хук `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx` с `#!/bin/sh` и `nginx -t && systemctl reload nginx`. Включите `systemctl enable --now nginx certbot.timer`.

## 3. Вернуть сайт

В Actions сверьте `DEPLOY_HOST`, `DEPLOY_PORT` (обычно `22`), `DEPLOY_USER` (`deploy`), `DEPLOY_KNOWN_HOSTS` и `DEPLOY_WWW_PATH` (`/var/www/kpshelkovo-online`). Особенно важен последний путь: `rsync --delete` удаляет лишние файлы в каталоге назначения.

При переезде задайте в `DEPLOY_HOST` IP нового VPS и обновите `DEPLOY_KNOWN_HOSTS` для **этого адреса** до запуска workflow. С этого момента плановые выпуски тоже пойдут на новый VPS. На пустом диске IndexNow может отправить весь список канонических страниц.

Запустите [CI/CD](/.github/workflows/ci.yml) вручную для `master`. Он установит скрипты nginx, правила перезапуска, заголовки и оба виртуальных хоста, затем синхронизирует статику и страницу ошибки медиа. После успешной установки уберите временный сайт `default` из `sites-enabled`, выполните `nginx -t` и только при успехе `systemctl reload nginx`.

- Пока DNS ведёт на старую машину, проверяйте новый nginx через туннель, как показано [ниже](#первая-поставка-api-до-смены-dns). Проверку продления сертификата выполните после переключения всех имён.
- `https://kpshelkovo.online/` отвечает `200`, `www` перенаправляет на основной домен. Проверьте существующий медиафайл и `404` для отсутствующего файла.
- Проверьте результат [IndexNow](/README.md#indexnow).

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

На чистом VPS сразу [настройте хранилища](#настроить-хранилища-на-новой-машине). Запись `good` появится при первом подтверждённом выпуске.

На работающем сервере до первого обновления с хранилищами проверьте `good` и публичный `ping`. Сохраните прежние файлы из `/usr/local/lib/kps-api`. На время замены файлов остановите новые поставки. Сначала установите [конфигурацию сайта](/ops/nginx/kpshelkovo-online.conf), выполните `nginx -t` и только после успеха перезагрузите конфигурацию. Извне `/api/health/live` и `/api/health/ready` должны возвращать `404`.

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
    cat "$file" | api podman secret create worker -
)
```

Podman 5.7 при `secret create … -` ожидает канал: перенаправление из обычного файла через `<` завершается ошибкой `data must be passed into stdin`. При ошибке сверьте состояние роли и секрета перед повтором. После успешной поставки перейдите к [проверке реплик](#проверить-реплики). Действующие пароли `api`, `migrator` и Valkey остаются прежними.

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

### Первая поставка API до смены DNS

В [deploy.sh](/ops/api/deploy.sh) `DEPLOY_HOST` задаёт адрес SSH. Контрольный запрос всегда идёт на `https://kpshelkovo.online/api/v1/ping`. Пока DNS ведёт на старый VPS, его ответ может ошибочно подтвердить выпуск на новом.

На рабочей машине задайте `new_ip` и `socket` для уже открытого административного SSH-соединения с новым VPS. Пробросьте HTTPS через него. В командах ниже `curl` проверяет сертификат домена.

```sh
ssh -S "$socket" -O forward -L "127.0.0.1:48443:$new_ip:443" "root@$new_ip"
curl --noproxy '*' --connect-to kpshelkovo.online:443:127.0.0.1:48443 \
  -sSI https://kpshelkovo.online/
```

Так же проверьте `www` и `media`, заменив имя и в `--connect-to`, и в URL. Подготовьте второй терминал для проверки API. В первом передайте проверенный `digest` из поставки `master` (формат `sha256:` и 64 шестнадцатеричные цифры):

```sh
ssh -T -S "$socket" -o ProxyCommand=false "root@$new_ip" \
  "sudo -n -u kps-api -H /usr/local/lib/kps-api/release $digest"
```

Скрипт проверит подпись, загрузит образ, выполнит миграции и проверит реплики и `worker`. После строки `READY <digest>` есть 60 секунд на подтверждение. Во втором терминале выполните:

```sh
curl --noproxy '*' --connect-to kpshelkovo.online:443:127.0.0.1:48443 \
  --max-time 5 -sSi https://kpshelkovo.online/api/v1/ping
```

Только при ответе `200`, `Cache-Control: no-store` и `{"status":"ok"}` введите в первом терминале `CONFIRM <digest>` с тем же полным идентификатором. Дождитесь `CONFIRMED <digest>` и успешного выхода. При ошибке отправьте `REJECT`: при первой поставке скрипт остановит службы. После проверок закройте проброс через `ssh -S "$socket" -O cancel -L "127.0.0.1:48443:$new_ip:443" "root@$new_ip"`.

### Проверить реплики

При первой поставке скрипт создаёт `~kps-api/.config/containers/systemd/kps-api-{3101,3102}.container`. Сгенерированные службы запускаются через `default.target`. На VPS проверьте обе реплики:

```sh
api systemctl --user status kps-api-{3101,3102}.service
api journalctl --user -u kps-api-3101 -u kps-api-3102 -n 60
ss -lnt '( sport = :3101 or sport = :3102 )'
api podman inspect --type container --format '{{.Name}} {{.ImageName}} {{.State.Status}}' kps-api-3101 kps-api-3102
for port in 3101 3102; do
    curl -fi "http://127.0.0.1:$port/api/health/ready"
done
```

Обе реплики должны быть `running` с одним и тем же `@sha256:…`, порты открыты только на `127.0.0.1`. Проверьте извне, что оба порта недоступны. До смены DNS проверяйте nginx через туннель, после переключения — командой `curl -i https://kpshelkovo.online/api/v1/ping`. Ожидаемый ответ: `200`, `Cache-Control: no-store`, `{"status":"ok"}`. В `/var/log/nginx/kps-api-access.log` после нескольких запросов должны встретиться оба порта. Если локально оба отвечают, а снаружи приходит ошибка, проверьте `nginx -t`, виртуальный хост и сертификат.

### Настроить команду `kps` для проверки заявок

Дождитесь подтверждения выпуска с миграцией журнала решений. API и `worker` запускаются без настройки `kps`. Из доверенной копии репозитория установите [команду](/ops/api/kps) от root и проверьте справку ещё до создания секретов:

```sh
install -o root -g kps-api -m 750 ops/api/kps /usr/local/bin/kps
kps --help
```

Запускайте `kps` в закрытом SSH-сеансе root. Через `runuser` команда запускает Podman от `kps-api` с локальным образом из `good`. Контейнер работает без сети, Valkey и журнала вывода. Справка не требует сокета PostgreSQL или секретов. Для принятия решения ввод и вывод должны быть подключены к терминалу. Не записывайте сеанс и не передавайте обоснование в командной строке.

Доступ к оболочке и Podman пользователя `kps-api` даёт доступ к секретам. Не выдавайте его пользователю `deploy` и не добавляйте `kps` в его правила sudo. UUID аккаунта владельца нужен для авторства решений. Доступ к команде ограничивают права на сервере.

На работающем VPS сохраните копию `pg_hba.conf`, добавьте `cli` в [правило с `scram-sha-256`](/ops/storage/pg_hba.conf) перед `peer` и выполните `systemctl reload postgresql`. На новой машине это правило уже установлено. Проверьте, что роли `cli` и секретов `cli-pg`, `cli-admin` ещё нет.

Подготовьте UUID аккаунта владельца сайта из `app.accounts.id`. Если аккаунта ещё нет или владелец запросил его удаление, отложите настройку. Регистрацию не открывайте. В Bash от root без трассировки с [функцией `api`](#подготовить-пользователя-и-quadlet) выполните:

```bash
(
    set -euo pipefail
    umask 077
    read -rs -p 'UUID аккаунта владельца: ' admin </dev/tty
    echo
    [[ $admin =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || exit 1
    file=$(mktemp /run/kps-cli.XXXXXXXX)
    trap 'rm -f "$file"' EXIT
    openssl rand -hex 32 | tr -d '\n' > "$file"
    sudo -u postgres psql -X -v ON_ERROR_STOP=1 -1 -d kps \
        -c 'create role cli login' -f - < ops/storage/cli.sql
    { cat "$file"; echo; cat "$file"; echo; } |
        setsid --wait sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps -c '\password cli'
    cat "$file" | api podman secret create cli-pg -
    printf '%s' "$admin" | api podman secret create cli-admin -
)
```

[Скрипт прав](/ops/storage/cli.sql) разрешает роли `cli` подключаться к базе, читать данные для проверки заявки, менять её статус и время решения, добавлять записи в журнал. Не передавайте эти права или секреты репликам API и `worker`. При ошибке проверьте состояние роли и секретов перед повтором. Для проверки подключения откройте вымышленную заявку командой `kps request info НОМЕР`.

**Откат.** Дождитесь завершения всех сеансов `kps`. До [возврата предыдущего образа](#вернуть-рабочий-образ) отключите команду:

```sh
rm /usr/local/bin/kps
sudo -u postgres psql -X -v ON_ERROR_STOP=1 kps -c 'alter role cli nologin password null'
api podman secret rm cli-pg cli-admin
```

Сохраните таблицу и записи решений. Для повторной установки с той же ролью замените `create role cli login` на `alter role cli login` и создайте секреты заново.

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

После подтверждения выпуска [серверный скрипт](/ops/api/release) под блокировкой поставки удаляет старые локальные образы API без тега. Он сохраняет `good`, `previous` и образы всех контейнеров, включая остановленные. Число образов может расти после неудачных поставок: в этом случае очистка не запускается.

Сверьте `sha256sum /usr/local/lib/kps-api/release` с `sha256sum ops/api/release` из нужной версии репозитория. Для включения очистки обновите скрипт командой `install` из раздела установки. Поставка образа сама скрипт не обновляет.

Если скрипт не может проверить обе версии или Podman сообщает об ошибке, в журнале `deploy-api` появится `Warning: API image cleanup incomplete`. Выпуск останется успешным. При первой поставке ещё нет `previous`, поэтому скрипт пропустит очистку с тем же предупреждением.

Если места не хватает уже при загрузке образа, проверьте свободные байты и inode (записи для файлов и каталогов):

```bash
df -h /home/kps-api
df -i /home/kps-api
api podman system df
api podman images --digests --no-trunc
api podman ps -a --no-trunc --format '{{.ImageID}}'
```

При `no space left on device` и свободных гигабайтах проверьте столбец `IFree` в `df -i`. При исчерпании inode даже `podman images` может не создать временный файл. Найдите каталоги с большим количеством файлов через `du -x --inodes --max-depth=2 /home /var`. Сначала освободите несколько десятков inode из восстанавливаемого кеша на той же файловой системе, например из кеша установщиков APT, когда пакетный менеджер свободен. Не удаляйте файлы из хранилища Podman вручную.

Для ручной очистки остановите запуск новых поставок и дождитесь завершения текущей. Сверьте ID для `good` и `previous` через `api podman image inspect --format '{{.Id}}' "ghcr.io/silentroach/kpshelkovo/api@$digest"`. Если версию установить не удалось, прервите очистку. Исключите оба ID и все ID из `api podman ps -a --no-trunc --format '{{.ImageID}}'`. Для каждого оставшегося старого образа API без тега подставьте его digest в `api podman rmi --no-prune "ghcr.io/silentroach/kpshelkovo/api@$digest"`. Не применяйте `--force` и общую очистку неиспользуемых образов: можно потерять резервную версию. После очистки повторите проверку реплик.

## Переключение DNS

1. После проверки нового VPS обновите A-записи основного имени, `www` и `media`. Если есть AAAA, проверьте, куда они ведут. Оставьте обе машины включёнными, пока истекает прежний TTL.
2. Проверьте адреса в DNS и повторите проверки сайта, медиа и API через публичные имена без подмены адреса. Убедитесь по журналам нового nginx, что запросы приходят на него. На новом VPS выполните `certbot renew --dry-run` для проверки всех трёх имён.
3. При сбое до появления новых данных можно вернуть записи на старый IP. При возврате выкладок восстановите также `DEPLOY_HOST` и `DEPLOY_KNOWN_HOSTS`. Если началась запись данных, сначала разберите расхождения между хранилищами.
4. Удаляйте старый VPS только после проверки новой машины и прекращения трафика на старой. Учтите, что при переносе сертификата на старом диске остаются закрытые ключи.
