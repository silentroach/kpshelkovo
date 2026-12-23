# Яндекс ID: условия серверного входа

Проверено по документации 22 декабря 2026 года. Реальные аккаунты и ключи не использовали. Локальный прогон с имитацией HTTP: `pnpm --filter @shelkovo/api test tests/yandex.test.ts`.

## Приложение и код подтверждения

- При [регистрации веб-сервиса](https://yandex.ru/dev/id/doc/ru/register-client) укажите единственный Redirect URI: доверенный HTTPS origin сайта и путь `/auth/callback/` с завершающим слешем. При неточном совпадении Яндекс может проигнорировать `redirect_uri` и выбрать первый адрес из настроек.
- [Запрос кода](https://yandex.ru/dev/id/doc/ru/codes/code-url#code) на `https://oauth.yandex.ru/authorize` использует `response_type=code`, `client_id`, `redirect_uri`, одноразовый `state` (до 1024 символов) и `force_confirm=yes` для выбора аккаунта. В правах приложения нужны `login:info` и `login:avatar` (`scope`), а также `login:email` (`optional_scope`): пользователь может не дать доступ к почте.
- Для каждой попытки нужен новый случайный `code_verifier` по [RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636#section-4.1), например 32 случайных байта в Base64URL без дополнения. В браузер передаём `code_challenge_method=S256` и `code_challenge=BASE64URL(SHA256(ASCII(code_verifier)))` без `=`.
- Статическая страница `/auth/callback/` передаёт результат в `POST /api/v1/auth/callback` в формате JSON: `state` и, в зависимости от результата, `code` или `error`. При успехе страница получает JSON с полем `redirectUrl` и переходит по этому адресу.
- При проверке для удаления ответ дополнительно содержит `deletion`: одноразовое разрешение либо `retry`. Страница передаёт его в кабинет через `sessionStorage` этой вкладки. Кабинет сразу убирает значение из хранилища. Без доступа к `sessionStorage` проверку придётся повторить. Не журналируйте тело ответа или подтверждения `POST /api/v1/deletion`.
- Код действует 10 минут. После проверки попытки сервер [обменивает код](https://yandex.ru/dev/id/doc/ru/codes/code-url#token) через `POST https://oauth.yandex.ru/token`. В теле `application/x-www-form-urlencoded` передаём `grant_type=authorization_code`, `code`, `client_id`, `client_secret` и исходный `code_verifier`. При PKCE Яндекс разрешает опустить секрет, но наш сервер отправляет его. При отказе не повторяем обмен и не переходим на `plain`.

## Профиль

[Запрос данных пользователя](https://yandex.ru/dev/id/doc/ru/user-information) — `GET https://login.yandex.ru/info?format=json` с заголовком `Authorization: OAuth <access_token>`. Оба серверных запроса запрещают перенаправления, у каждого таймаут 5 секунд. Токены и исходные ответы не сохраняем. Не журналируйте параметры URL страницы `/auth/callback/`, тело POST-запроса к callback, тела запросов к Яндексу и заголовок авторизации.

- Сверяем `client_id` со своим приложением. Ключ аккаунта — строковый `id`, который Яндекс называет уникальным идентификатором пользователя. Отдельной гарантии неизменности на странице нет. `psuid` зависит также от приложения. Логин и почта для сопоставления не подходят.
- `first_name` и `last_name` читаем независимо. Из почтовых адресов берём только `default_email`. Отсутствие этих полей допускается.
- `is_avatar_empty=true` означает, что `default_avatar_id` указывает на заглушку. В этом случае, как и при отсутствии данных о фото, возвращаем профиль без аватара. Если Яндекс указал `is_avatar_empty=false`, требуется `default_avatar_id`.
