# Proposal

## Why

В JSON-LD профиля есть только адрес портрета. Поисковым системам доступны размеры фото в HTML, но разметка не указывает, что это главное изображение страницы. Это отдельный шаг [#1834](https://github.com/silentroach/kpshelkovo/issues/1834).

## What Changes

- **BREAKING**: `Person.image` меняется со строки на ссылку по `@id` на `ImageObject` с адресом и размерами портрета.
- `ProfilePage.primaryImageOfPage` указывает на тот же объект.

## Capabilities

### New Capabilities

### Modified Capabilities

- `people-photos`: связь портрета с человеком и страницей в JSON-LD.

## Impact

Меняется только JSON-LD профилей с фото. Используем установленный `@jdevalk/seo-graph-core`. Карточки, Markdown и публичный JSON сохраняют формат.
