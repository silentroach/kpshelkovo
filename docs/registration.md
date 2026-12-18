# Регистрация собственников и их близких

[Карта Wayfinder](https://github.com/silentroach/kpshelkovo/issues/1607) собирает исследования и открытые вопросы. За время обсуждения планы изменились: например, приглашения для близких отложили.

- [Вопросы 1–28](https://github.com/silentroach/kpshelkovo/issues/1607#issuecomment-7700160447): зачем нужна регистрация и как подтверждать связь с участком.
- [Вопросы 29–90](https://github.com/silentroach/kpshelkovo/issues/1607#issuecomment-7706516577): с чего начать, как устроить вход через Яндекс ID, профиль и заявки.
- [Архитектура и расходы](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7706501972): как сохранить статический сайт, где хранить сессии и как развёртывать API.

## Где остановились 18 декабря 2026 года

**Вопрос 102.3 решён.** При окончательном удалении аккаунта удаляем его записи из журнала безопасности. Если к этому моменту уже выявили инцидент, сохраняем только нужные для расследования события и поля. Для каждого расследования отдельно фиксируем основание и срок хранения. Если жалоба поступит позже, восстановить историю входов по удалённым записям уже не получится.

Следующий номер — 103. [Итоги сессии 17 декабря в Wayfinder](https://github.com/silentroach/kpshelkovo/issues/1607#issuecomment-7819938559).

- [Шапка](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7818838567) и [продление сессии](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7818962105): две cookie, кеш на 15 минут, без запросов к API для гостей без маркера.
- [Защита от CSRF](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819040641) и [выход на всех устройствах](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819151482). В первой версии [без CAPTCHA и ограничения частоты запросов](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819210929).
- Вместо немедленного удаления аккаунта даём [24 часа на отмену без писем](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819596895). [Фоновая задача](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819777545) запускается раз в час. [Режимы приложения](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7819743846): `web` по умолчанию и `-m worker` для фоновых задач.
- [Итог правовой проверки](https://github.com/silentroach/kpshelkovo/issues/1618#issuecomment-7820021361): пока не обосновали, зачем после удаления аккаунта хранить UUID, полный IP и User-Agent до 90 дней с момента события. [Исследование и источники](/docs/research/registration-security-log-retention.md).

До [решения о подготовке OpenSpec](https://github.com/silentroach/kpshelkovo/issues/1619) нужно оценить расходы и обсудить [обязанности владельца сайта при работе с персональными данными](https://github.com/silentroach/kpshelkovo/issues/1613).
