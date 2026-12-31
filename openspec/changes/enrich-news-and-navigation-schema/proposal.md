# Proposal

## Why

В JSON-LD новостей теряются размеры и подписи фотографий. Ссылки меню повторяются в двух шаблонах. По поручению владельца объединяем обе части [#1834](https://github.com/silentroach/kpshelkovo/issues/1834) в одном PR.

## What Changes

- Описать фотографии галереи через `buildImageObject`.
- Использовать общие данные для меню и `buildSiteNavigationElement` на главной.

## Capabilities

### New Capabilities

### Modified Capabilities

- `news-article-presentation`: сведения о фотографиях в JSON-LD.
- `site-navigation`: соответствие разметки главной ссылкам меню.

## Impact

Меняются шаблоны и JSON-LD в `apps/www`. Используем установленный `@jdevalk/seo-graph-core`. Внешний вид, Markdown, публичные ленты и карточки соцсетей сохраняются.
