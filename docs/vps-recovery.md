# Восстановление VPS с нуля

Сверено с сервером 21 декабря 2026 года. На эту дату работают статический сайт и прокси для медиа. Podman и API ещё не установлены. Полное восстановление на пустой машине пока не проверяли.

## Что сохранить вне VPS

- Доступ к панели провайдера, DNS, GitHub Actions и объектному хранилищу. Статику можно собрать из `master`. Оригиналы медиа хранятся в S3, локальный кеш nginx можно потерять.
- Доступ администратора по SSH и ключ доставки. Если приватный ключ доставки утерян, выпустите новую пару и замените `DEPLOY_SSH_KEY` в Actions. Сохраните отдельно `YANDEX_MAPS_API_KEY` и `INDEXNOW_KEY`. Значения секретов из Actions прочитать обратно нельзя.
- Для быстрого старта HTTPS пригодится зашифрованная копия `/etc/letsencrypt` целиком, включая `archive`, ссылки `live`, параметры TLS и хук обновления. Если ключи могли утечь, перевыпустите их.
- На старой машине включён ещё `/etc/nginx/sites-available/sravni-shelkovo`. Сохраните его отдельно, если нужны старые редиректы. Текущий workflow его не доставляет, а сертификат основного сайта не покрывает старое имя. Не включайте этот хост без проверки DNS и отдельного сертификата.

## 1. Подготовить чистую машину

Ориентир по действующему VPS: Ubuntu 26.04 LTS, x86-64, 2 vCPU, 1 ГиБ RAM без swap, диск 10 ГиБ. Это конфигурация до установки API. Оставьте место под кеш медиа (до 1 ГиБ), рабочий и предыдущий образы.

Откройте снаружи TCP 80 и 443, разрешите SSH администратору и исполнителю Actions. Проверьте отпечаток нового SSH-ключа хоста через консоль провайдера. Для диагностики используйте SSH-туннель. Команды ниже выполняет root на новой машине.

```sh
apt-get update
apt-get install nginx libnginx-mod-http-brotli-filter libnginx-mod-http-brotli-static \
  certbot python3-certbot-nginx rsync sudo ca-certificates openssh-server
adduser --disabled-password --gecos '' deploy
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

После внедрения API потребуется отдельно восстановить пользовательский systemd, rootless Podman, две реплики через Quadlet и проверку подписи образа из GHCR. Порты обеих реплик должны слушать только `127.0.0.1`. Ручной запуск поставки статики не обновляет API. [Граница сайта и API](/docs/decisions/044-site-api-boundary.md).
