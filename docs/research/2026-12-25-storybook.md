# Storybook для общих компонентов Astro и Svelte

25 декабря 2026 года. Исследование для [карты «Storybook для общих компонентов Astro и Svelte: первый пример»](https://github.com/silentroach/kpshelkovo/issues/1786).

**Предлагаю завести один каталог в `apps/storybook` и начать с `SearchIcon` из `@shelkovo/ui`.** У иконки поиска уже есть версии для Astro и Svelte. На ней можно проверить оба способа подключения, показать нужный CSS и дать прямые ссылки на примеры. Менять `www`, `media` или саму иконку для этого не нужно.

В режиме разработки свойства можно будет менять у обеих версий. **На GitHub Pages у Svelte останутся интерактивные Controls, у Astro будут доступны заранее собранные варианты.** Такое поведение описывают [авторы интеграции](https://storybook-astro.org/how-it-works/static-builds/). Сборку этого репозитория со Storybook ещё предстоит проверить.

## Как подключать компоненты в разных приложениях

В [пакете `@shelkovo/ui`](/packages/ui/package.json) уже есть публичные пути к компонентам. Новое приложение в монорепозитории объявляет зависимость `"@shelkovo/ui": "workspace:*"` и импортирует нужный компонент. Публиковать пакет в npm для этого [не требуется](https://pnpm.io/workspaces#workspace-protocol-workspace).

Компонент хранит свои типы и локальные стили. Приложение задаёт тему и передаёт нужные CSS-переменные, как описано в [README пакета](/packages/ui/README.md) и [ADR-034](/docs/decisions/034-native-css-architecture.md). Для каталога эти стили можно подключить в [`.storybook/preview.ts`](https://storybook.js.org/docs/configure/styling-and-css). Если пример выглядит правильно только после импорта [глобальных стилей сайта](/apps/www/src/styles/global.css), разработчику другого приложения будет не хватать части оформления.

Для каждого следующего компонента стоит сначала выяснить, где его будут использовать. [Astro может отрисовать Svelte-компонент](https://docs.astro.build/en/guides/framework-components/) и при необходимости подключить его клиентский код через `client:*`. Из `.svelte` напрямую импортировать `.astro` нельзя. Поэтому компонент, который нужен внутри Svelte и на странице Astro, часто достаточно написать один раз на Svelte. Для статической разметки, которую используют только страницы Astro, подходит `.astro`.

## Где хранить примеры

[В руководстве Storybook](https://storybook.js.org/docs/writing-stories/) файл с примерами лежит рядом с компонентом. Так его легко найти при правке кода. В нашем проекте для этого пришлось бы подключить зависимости Storybook в `packages/ui`. Чтобы правки примеров не сбрасывали кеш сборки приложений, пришлось бы также изменить [правила Turbo](/turbo.json).

Для первого каталога проще [схема Turborepo](https://turborepo.dev/docs/guides/tools/storybook). В [примере команды Turborepo](https://github.com/vercel/turborepo/tree/6f7659a58a794d8d942f011deab02d880d2275e5/examples/design-system/apps/docs) каталог импортирует UI-пакет как обычное приложение. Так заодно проверим, что импорт доступен через `exports`, а компонент работает без глобальных стилей сайта.

- `packages/ui` хранит компоненты, их стили и тесты. Зависимости от Storybook ему не нужны.
- `apps/storybook` хранит конфигурацию Astro и Storybook, зависимости каталога и `stories/`. Путь к примеру повторяет путь в библиотеке, например `stories/icons/system/Search/`.
- Когда меняется API компонента, в той же правке обновляем пример. Компоненты добавляем по одному, по мере надобности.

## Что увидит разработчик на примере SearchIcon

В разделе «Иконки / Поиск» предлагаю показать две страницы: Astro и Svelte. Для каждой нужен свой файл `*.stories.ts` с указанием компонента на уровне файла: в [статической сборке Astro](https://storybook-astro.org/how-it-works/static-builds/#limitations) подмена компонента в отдельной истории не поддерживается.

На странице [Docs](https://storybook.js.org/docs/writing-docs/autodocs) достаточно короткого объяснения, примеров и данных для подключения. Ориентир по содержанию: [GOV.UK Design System](https://design-system.service.gov.uk/components/button/) показывает, когда применять компонент и как его подключить.

- **Импорт.** Для [Astro](/packages/ui/src/icons/system/Search.astro) это `import SearchIcon from '@shelkovo/ui/icons/system/Search.astro'`, для [Svelte](/packages/ui/src/icons/system/Search.svelte) это `import SearchIcon from '@shelkovo/ui/icons/system/Search.svelte'`. Обе версии принимают `<SearchIcon class="search-icon" />`.
- **Свойство и CSS.** Необязательная строка `class` задаёт класс корневого `<svg>`. У него нет фиксированных размеров, цвет обводки берётся из `currentColor`. В примере рядом с импортом стоит дать правило для общей таблицы стилей приложения: `.search-icon { width: 1.125rem; height: 1.125rem; }`. Такой размер задаёт [кнопка поиска на сайте](/apps/www/src/components/search/SearchTrigger.astro).
- **Варианты.** Для каждой версии предлагаю две истории: «Обычная» и «Крупная». В них классы `search-icon` и `search-icon-large` задают размеры `1.125rem` и `1.5rem`. Чтобы сразу увидеть разницу в Controls, в `argTypes.class` можно указать `control: 'radio'` и оба класса в `options`. Классы принадлежат примеру. В своём приложении можно передать любую строку.
- **Доступность и события.** У лупы стоит `aria-hidden="true"`. Если в кнопке видна только лупа, [доступное имя нужно самой кнопке](https://www.w3.org/WAI/ARIA/apg/patterns/button/), например `aria-label="Поиск"`. Иконка не принимает обработчиков.

Важная деталь для копирования: [Storybook Astro по умолчанию показывает соседний файл](https://storybook-astro.org/writing-stories/controls/#showing-component-source) вроде `./Search.astro`. Для каждого варианта лучше явно задать [пример через `parameters.docs.source.code`](https://storybook.js.org/docs/api/doc-blocks/doc-block-source) с настоящим импортом и CSS. Такой фрагмент останется примером исходного состояния, даже если изменить Controls.

## Что работает локально и на статическом сайте

Для общего каталога подходит [Storybook Astro](https://storybook-astro.org/getting-started/installation/). Его поддерживает сообщество. Через [интеграцию с Svelte](https://storybook-astro.org/writing-stories/framework-components/) можно показывать `.svelte` и `.astro` в одном каталоге. Для страницы документации достаточно `@storybook/addon-docs`, метки `autodocs` и обычных историй с `args` и `argTypes`.

- **Svelte.** Указываем `@astrojs/svelte` в конфигурации Astro, подключаем `@storybook/svelte` и задаём `parameters.renderer: 'svelte'` в истории. Компонент рисует браузер, и [Controls](https://storybook.js.org/docs/essentials/controls) работают даже на статическом сайте. Есть [пример авторов с явным описанием свойств](https://github.com/storybook-astro/storybook-astro/blob/b69411f59e27f41c82531e4ae517252795f6a1b1/packages/components/src/Accordion/svelte/Accordion.stories.js).
- **Astro.** [В режиме разработки](https://storybook-astro.org/how-it-works/dev-mode/) изменение аргумента запрашивает новый HTML. При [статической сборке](https://storybook-astro.org/how-it-works/static-builds/) Astro один раз готовит HTML каждой истории. Таблица свойств остаётся видна, поля редактирования отключены. Встроенные скрипты и острова по-прежнему могут реагировать на действия пользователя. Для изменения свойств `.astro` после публикации нужен [серверный режим с адаптером](https://storybook-astro.org/reference/configuration/#rendermode), который GitHub Pages не предоставляет.

Для будущего интерактивного компонента в Docs стоит описать, когда он вызывает обработчик и что передаёт. В [Svelte 5](https://svelte.dev/docs/svelte/v5-migration-guide#Event-changes-Component-events) это обычно функция в свойствах. Если компонент вызывает `onclick`, в истории `onclick: fn()` из `storybook/test` покажет вызов в [Actions](https://storybook.js.org/docs/essentials/actions). В `.astro` аргументы [должны сериализоваться](https://storybook-astro.org/writing-stories/props/). Для записи события из DOM клиентский код истории может вызвать [`action()`](https://storybook.js.org/docs/essentials/actions#via-the-action-function). Сам клик и запись в Actions проверяют отдельно.

## Что будет с описанием свойств на TypeScript 7.0.2

В [проекте](/pnpm-lock.yaml) установлены Astro `7.5.1`, `@astrojs/svelte` `9.1.7`, Svelte `5.61.1`, Vite `8.4.3` и TypeScript `7.0.2`. Пакет [@storybook-astro/framework 2.1.0](https://registry.npmjs.org/@storybook-astro%2fframework/2.1.0) поддерживает Astro 6–7, Vite 7–8 и Storybook 10–11. Для необязательной зависимости TypeScript он указывает только версии 5 и 6.

**Для первого примера предлагаю оставить TypeScript проекта и описать `class` вручную через [argTypes](https://storybook.js.org/docs/api/arg-types).** На TypeScript 7.0.2 интеграция выдаёт предупреждение и пропускает автоматический разбор свойств `.astro`. Это подтверждают [тест авторов](https://github.com/storybook-astro/storybook-astro/blob/b69411f59e27f41c82531e4ae517252795f6a1b1/packages/@storybook-astro/framework/src/docgen/index.typescript7.test.ts) и [код интеграции](https://github.com/storybook-astro/storybook-astro/blob/b69411f59e27f41c82531e4ae517252795f6a1b1/packages/@storybook-astro/framework/src/docgen/index.ts#L35-L41). Отрисовка от этого разбора не зависит. Если понадобится явно отключить разбор всех `.astro` в каталоге, есть [настройка `framework.options.docgen: false`](https://storybook-astro.org/writing-stories/controls/#turning-extraction-off). Она не меняет требования пакетов к версиям.

У [@storybook/svelte 11.1.0](https://registry.npmjs.org/@storybook%2fsvelte/11.1.0) TypeScript 7 входит в допустимый диапазон. У отдельного [@storybook/svelte-vite](https://registry.npmjs.org/@storybook%2fsvelte-vite/11.1.0) есть [формат `.stories.svelte`](https://github.com/storybookjs/storybook/blob/v11.1.0/MIGRATION.md#svelte-csf-is-built-into-the-svelte-frameworks), но [авторазбор на 7.0 тоже недоступен](https://github.com/storybookjs/storybook/blob/v11.1.0/docs/configure/integration/typescript.mdx#typescript-7). Вариант с TypeScript 7.1 и `@sveltejs/ts-content-mapper` относится к Svelte Vite. Подключение одного рендерера Svelte в Storybook Astro не гарантирует ни этот разбор, ни поддержку `.stories.svelte`.

В [настройках workspace](/pnpm-workspace.yaml) стоит `autoInstallPeers: false`. [pnpm может подобрать совместимую версию из других пакетов](https://pnpm.io/settings/peer-dependencies#optional-peer-dependencies), но сейчас в lock-файле есть только TypeScript 7.0.2. При первой установке стоит явно указать [зависимости интеграции](https://storybook-astro.org/getting-started/installation/#optional-framework-integration-packages) в `apps/storybook` и проверить, какие версии разрешил pnpm. Если конфликт помешает установке, можно проверить TypeScript 6 только в каталоге, сохранив версии приложений.

## Запуск, публикация и снимки

Предлагаемые команды после подключения [стандартных скриптов Storybook](https://storybook-astro.org/getting-started/installation/#what-it-sets-up):

- `pnpm --dir apps/storybook run storybook` запускает каталог для разработки на порту 6006.
- `pnpm --dir apps/storybook run build-storybook` собирает `apps/storybook/storybook-static/`. Эту папку стоит исключить из Git. Для локального просмотра [подойдёт обычный HTTP-сервер](https://storybook.js.org/docs/sharing/publish-storybook).

Имена `storybook` и `build-storybook` оставляют каталог вне [корневых команд `dev` и `build`](/package.json). Тогда при запуске сайта не поднимается второй сервер, а [сборка сайта в CI](/.github/workflows/ci.yml) не зависит от каталога.

Для репозитория уже выбран режим GitHub Actions и адрес `https://silentroach.github.io/kpshelkovo/`. На дату проверки адрес возвращал 404. Если решим публиковать каталог, сначала стоит подтвердить, что этот адрес свободен. [Отдельный workflow Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) сможет загрузить только содержимое `storybook-static/` через `actions/upload-pages-artifact` и опубликовать его через `actions/deploy-pages`. Заданию публикации нужны `pages: write` и `id-token: write`. Данные примеров и [значения, встроенные в сборку](https://storybook.js.org/docs/configure/environment-variables), будут публичными.

**Подпуть `/kpshelkovo/` важен и для проверки локальной сборки.** [Storybook Vite](https://github.com/storybookjs/storybook/blob/v11.1.0/code/builders/builder-vite/src/vite-config.ts) задаёт `base: './'`. [Storybook Astro](https://storybook-astro.org/how-it-works/static-builds/) делает ссылки `/_astro/` в HTML относительными. Пути вроде `/logo.svg` и `/fonts/…` по-прежнему ведут в корень домена.

Для каждого варианта Storybook создаёт [прямую ссылку](https://storybook.js.org/docs/configure/user-interface/sidebar-and-urls#permalink-to-stories). Например, для истории с идентификатором `icons-search-astro--large` на Pages адреса будут такими:

- `/kpshelkovo/?path=/story/icons-search-astro--large` открывает каталог с выбранным примером.
- `/kpshelkovo/iframe.html?id=icons-search-astro--large&viewMode=story&singleStory=true` открывает [только пример](https://storybook.js.org/docs/sharing/embed) без панелей.

В Chrome DevTools можно задать размер окна и выбрать [Capture screenshot](https://developer.chrome.com/docs/devtools/device-mode) или [снять отдельный элемент](https://developer.chrome.com/blog/devtools-tips-33) из панели Elements. Для повторных снимков есть [`locator.screenshot()` в Playwright](https://playwright.dev/docs/screenshots). Существующие [тесты иконок](/packages/ui/tests/icons-visual/README.md) и [навигационной цепочки](/packages/ui/tests/breadcrumbs-visual/README.md) можно оставить как есть.

## Что уже проверено

В [публичной сборке авторов](https://demo-astro7.storybook-astro.org/project.json) указаны Astro `7.5.0`, Vite `8.4.2` и Storybook `11.0.2`. В [индексе](https://demo-astro7.storybook-astro.org/index.json) есть [пример Astro в каталоге](https://demo-astro7.storybook-astro.org/?path=/story/astro-button--disabled) и [пример Svelte без панелей](https://demo-astro7.storybook-astro.org/iframe.html?id=svelte-accordion--default&viewMode=story&singleStory=true). Данные и HTML доступны по HTTP. В Chromium демо не загрузилось за отведённое время, поэтому вручную проверить Controls не удалось.

У авторов [прошли браузерные тесты](https://github.com/storybook-astro/storybook-astro/actions/runs/50636575259/job/156247067555), в том числе [загрузка из подпути](https://github.com/storybook-astro/storybook-astro/blob/b69411f59e27f41c82531e4ae517252795f6a1b1/integration/astro7/tests/subpath.spec.ts) и [переходы через Docs к Svelte](https://github.com/storybook-astro/storybook-astro/blob/b69411f59e27f41c82531e4ae517252795f6a1b1/integration/astro7/tests/framework-switch-docs.spec.ts).

## Что проверить на первой сборке проекта

1. Обе версии иконки загружаются из пакета. В Docs видны описание `class`, рабочий импорт и CSS. Если скопировать пример в приложение без темы сайта, лупа сохраняет размер и наследует цвет.
2. В режиме разработки смена класса меняет размер в обоих примерах. В статической сборке у Svelte работает переключатель, у Astro открываются оба готовых размера.
3. При открытии и обновлении прямой ссылки под `/kpshelkovo/` загружаются стили и скрипты. В `iframe.html` можно снять нужный вариант без панелей.
