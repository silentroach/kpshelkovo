# Proposal

## Why

В [#1835](https://github.com/silentroach/kpshelkovo/issues/1835) читателю приходится знать имя файла, чтобы перейти от страницы к Markdown. Для обычной пары достаточно добавить `.md` к пути страницы.

## What Changes

- **BREAKING** Публичные страницы получают адрес без конечного слеша, вложенные Markdown-документы разделов и страниц — короткие адреса. Поддержку прежних файловых адресов не вводим.
- Ссылки сайта и HTTP-ответы используют одинаковые пути. Со страницы со слешем сервер перенаправляет сразу на конечный адрес.

## Capabilities

### New Capabilities

- `public-page-urls`: адреса страниц, документов и переходы по ссылкам.

### Modified Capabilities

Меняются адреса в требованиях разделов:

- `events-calendar`, `news-stories`, `meetings-archive`, `owner-reviews`, `knowledge-base`, `article-image-previews`, `content-print`: публикации.
- `contacts-catalog`, `neighbor-inventory`, `public-media`, `place-markdown-card`, `place-map-visibility`: каталоги.
- `parcel-access`, `parcel-map`, `parcel-offers`, `parcel-offer-pages`, `site-maps`: карта и участки.
- `regulation-calculator`, `tariff-overview`, `compare-settlement-location`: тариф и сравнение.
- `site-navigation`, `search`: переходы к страницам.
- `map-selection-sets`, `place-card-presentation`, `map-layer-links`: ссылки с параметрами.

## Impact

Сборка www, общие URL, ссылки в данных, Nginx и публикация с IndexNow. Приёмка на рабочем сайте после слияния.
