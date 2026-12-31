# Proposal

## Why

Главная вручную повторяет контекст Schema.org для сайта и издателя. В рамках [#1834](https://github.com/silentroach/kpshelkovo/issues/1834) передаём сборку документа библиотеке.

## What Changes

Главная отдаёт один граф JSON-LD с прежними названиями, идентификаторами и ссылкой на издателя.

## Capabilities

### New Capabilities

### Modified Capabilities

- `page-json-ld`: сайт и издатель связаны внутри одного документа на главной.

## Impact

Меняется только результат `homeSchema`. Общий шаблон и зависимости остаются прежними.
