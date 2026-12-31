# Proposal

## Why

В отзывах хлебные крошки указывают на канонический URL, а разметка самой страницы добавляет к нему `#webpage`. В JSON-LD это два разных идентификатора одной страницы.

## What Changes

- **BREAKING**: заменить идентификаторы страниц отзывов и все ссылки на них каноническими URL.
- Связать страницы с сайтом и указать действие чтения. Сохранить `ItemPage` для отдельного отзыва.

## Capabilities

### New Capabilities

### Modified Capabilities

- `owner-reviews`: единая идентификация страниц в JSON-LD раздела.

## Impact

Часть [#1834](https://github.com/silentroach/kpshelkovo/issues/1834). Меняется только JSON-LD списка, правил и отдельных отзывов. HTML-адреса, canonical и Markdown сохраняются.
