# Spec Delta

## ADDED Requirements

### Requirement: Главная страница связана с сезонной обложкой

Граф главной SHALL содержать `WebPage` с описанием из метаданных страницы. Поле `primaryImageOfPage` SHALL ссылаться по `@id` на `ImageObject` с сезонной обложкой для ссылок в том же графе.

#### Scenario: Смена сезона

- **WHEN** при сборке меняется обложка главной в Open Graph
- **THEN** абсолютный URL, размеры и подпись изображения, на которое ссылается `WebPage`, соответствуют новой обложке
- **AND** `WebPage.isPartOf` и `SiteNavigationElement.isPartOf` указывают на один `WebSite`
