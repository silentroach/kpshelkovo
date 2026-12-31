## ADDED Requirements

### Requirement: Сайт и издатель в графе главной страницы

Главная страница SHALL публиковать `WebSite` и `Organization` в одном документе JSON-LD с общим контекстом Schema.org и массивом `@graph`.

#### Scenario: Поисковый робот определяет издателя

- **WHEN** робот читает JSON-LD из исходного HTML главной
- **THEN** ссылка `WebSite.publisher` по `@id` ведёт к узлу `Organization` в том же графе, а оба узла содержат основное и альтернативные названия сайта
