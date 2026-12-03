import { createHash } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

const mobileViewports = [
  { width: 320, height: 760 },
  { width: 390, height: 844 }
] as const;
const desktopViewport = { width: 1440, height: 900 } as const;
const breadcrumbViewports = [
  { name: 'middle', viewport: { width: 640, height: 844 } },
  { name: 'desktop', viewport: desktopViewport }
] as const;
const deferredSettlementTables = [
  { section: 'infrastructure-section', name: 'Инфраструктура' },
  { section: 'common-spaces-section', name: 'Общие пространства' },
  { section: 'services-section', name: 'Модель обслуживания' }
] as const;
const explorerControlSelector =
  '[data-testid="explorer-controls"] input, [data-testid="explorer-controls"] button, [data-testid="sort-select"]';
const explorerGraphPattern = /\/static\/explorer-component\.[^/]+\.js(?:\?.*)?$/u;
const explorerDataPattern = /\/static\/settlements-explorer\/([a-f0-9]{64})\.json(?:\?.*)?$/u;
const getExplorerDataVersion = (url: string): string | undefined =>
  explorerDataPattern.exec(url)?.[1];
const isExplorerDataUrl = (url: string): boolean => getExplorerDataVersion(url) !== undefined;
const yandexMapsReadyScript = `
  window.__yandexMapUpdates = [];
  class YMap {
    constructor(container, options) {
      this.container = container;
      this.zoom = options.location.zoom ?? 9;
    }
    addChild(child) { if (child.el) this.container.append(child.el); }
    removeChild() {}
    update(options) { window.__yandexMapUpdates.push(options); }
    destroy() {}
  }
  window.ymaps3 = {
    ready: Promise.resolve(),
    import: async () => ({ YMapOpenMapsButton: class {} }),
    YMapControls: class { addChild() {} },
    YMap,
    YMapDefaultSchemeLayer: class {},
    YMapDefaultFeaturesLayer: class {},
    YMapMarker: class {
      constructor(_options, el) { this.el = el; }
      update() {}
    },
    YMapListener: class {},
  };
`;

const getYandexMapUpdateCount = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const testWindow = window as typeof window & {
      readonly __yandexMapUpdates?: readonly unknown[];
    };

    return testWindow.__yandexMapUpdates?.length ?? 0;
  });

test.beforeEach(async ({ page }) => {
  await page.route('https://api-maps.yandex.ru/**', async (route) => {
    await route.fulfill({
      contentType: 'application/javascript',
      body: yandexMapsReadyScript
    });
  });
});

test.describe('compact infrastructure statuses', () => {
  test.use({ hasTouch: true });

  test('shows only symbols and reveals the value of the selected cell', async ({ page }) => {
    await page.setViewportSize(mobileViewports[0]);
    await page.goto('/815/compare/settlements/belaya-ruza/');
    const table = page.getByTestId('infrastructure-section').getByRole('table');

    for (const [label, column, symbol, value] of [
      ['Дороги', 1, '●', 'Асфальт'],
      ['Дороги', 2, '◐', 'Частично асфальт'],
      ['Видеонаблюдение', 2, '◐', 'Только на КПП'],
      ['Видеонаблюдение', 1, '?', 'Неизвестно']
    ] as const) {
      const row = table
        .getByRole('row')
        .filter({ has: page.getByRole('cell', { name: label, exact: true }) });
      const cell = row.getByRole('cell').nth(column);
      await expect(cell).toHaveText(symbol, { useInnerText: true });
      const trigger = cell.getByLabel(value, { exact: true });
      await expect(trigger).toHaveAccessibleName(value);
      await trigger.tap();
      await expect(cell).toHaveText(`${symbol} ${value}`, { useInnerText: true });
      await trigger.press('Enter');
      await expect(cell).toHaveText(symbol, { useInnerText: true });
    }

    expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true
    );
  });
});

for (const viewport of [...mobileViewports, desktopViewport]) {
  test(`preserves distinct settlement status meanings at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/815/compare/settlements/artemovo-izhs/');
    const table = page.getByTestId('infrastructure-section').getByRole('table');
    for (const status of [
      'Частично асфальт',
      'Частично',
      'Открытая',
      'Только на КПП',
      'По столбам',
      'Неизвестно',
      'Нет',
      'Есть'
    ]) {
      if (viewport.width === desktopViewport.width) {
        const cell = table.getByRole('cell', { name: status, exact: true }).first();
        await expect(cell).toContainText(status, { useInnerText: true });
      } else {
        const trigger = table.getByLabel(status, { exact: true }).first();
        await expect(trigger).toBeVisible();
        await expect(trigger).toHaveAccessibleName(status);
      }
    }

    expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true
    );
  });
}

test('defers the hidden settlement preview until desktop without shifting content', async ({
  page
}) => {
  const mapRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('api-maps.yandex.ru')) mapRequests.push(request.url());
  });
  await page.setViewportSize(mobileViewports[1]);
  await page.goto('/815/compare/settlements/shelkovo/', { waitUntil: 'networkidle' });

  const preview = page.locator('map-preview');
  await expect(preview).toBeHidden();
  expect(mapRequests).toHaveLength(0);
  await expect(page.locator('link[rel="preconnect"][href*="api-maps.yandex.ru"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Открыть поселок на Яндекс.Картах' })).toBeVisible();

  await page.setViewportSize(desktopViewport);
  await expect(preview).toBeVisible();
  const before = await page.getByTestId('infrastructure-section').boundingBox();
  await expect(preview.locator('[data-canvas] .ui-map-marker')).toHaveCount(1);
  expect(mapRequests).toHaveLength(1);
  const after = await page.getByTestId('infrastructure-section').boundingBox();
  expect(after?.y).toBe(before?.y);
  await expect(preview.locator('[data-fallback]')).toHaveCount(0);
  await expect(page.getByTestId('settlement-map')).toHaveCount(0);
});

for (const { name, viewport } of breadcrumbViewports) {
  test(`keeps settlement tables in SSR HTML and defers hydration on ${name}`, async ({ page }) => {
    const requestedPaths = new Set<string>();
    page.on('request', (request) => {
      requestedPaths.add(new URL(request.url()).pathname);
    });
    await page.setViewportSize(viewport);
    await page.goto('/815/compare/settlements/shelkovo/', {
      waitUntil: 'networkidle'
    });

    const tables = [];
    for (const { section, name: tableName } of deferredSettlementTables) {
      const sectionRoot = page.getByTestId(section);
      const table = sectionRoot
        .getByRole('region', {
          name: `${tableName}: таблица сравнения`
        })
        .getByRole('table');
      const island = sectionRoot.locator('astro-island');
      const componentUrl = await island.getAttribute('component-url');
      if (!componentUrl) {
        throw new Error(`Missing component URL for ${tableName}`);
      }

      expect(await table.getByRole('row').count()).toBeGreaterThan(1);
      await expect(island).toHaveAttribute('client', 'visible');
      const startsOutsideViewport = await island.evaluate((element) => {
        const { bottom, top } = element.getBoundingClientRect();

        return bottom <= 0 || top >= window.innerHeight;
      });
      tables.push({
        sectionRoot,
        island,
        componentPath: componentUrl,
        startsOutsideViewport
      });
    }

    const deferredTables = tables.filter(({ componentPath }) => !requestedPaths.has(componentPath));
    expect(deferredTables.length).toBeGreaterThan(0);
    for (const { island, startsOutsideViewport } of deferredTables) {
      expect(startsOutsideViewport).toBe(true);
      expect(await island.getAttribute('ssr')).toBe('');
    }

    for (const { sectionRoot, island, componentPath } of tables) {
      await sectionRoot.scrollIntoViewIfNeeded();
      await expect.poll(() => requestedPaths.has(componentPath)).toBe(true);
      await expect(island).not.toHaveAttribute('ssr');
    }
  });
}

test('keeps parent breadcrumbs on middle screens and aligns the full desktop hierarchy', async ({
  page
}) => {
  for (const { name, viewport } of breadcrumbViewports) {
    await test.step(name, async () => {
      await page.setViewportSize(viewport);
      await page.goto('/815/compare/', { waitUntil: 'domcontentloaded' });

      const indexBreadcrumbs = page.getByRole('navigation', {
        name: 'Хлебные крошки',
        includeHidden: true
      });
      if (name === 'middle') {
        await expect(indexBreadcrumbs).toHaveCount(1);
        await expect(indexBreadcrumbs).toBeHidden();
      } else {
        await expect(indexBreadcrumbs).toBeVisible();
      }
      const indexTop = await indexBreadcrumbs.evaluate(
        (element) => element.getBoundingClientRect().top
      );

      await page.goto('/815/compare/settlements/shelkovo/', {
        waitUntil: 'domcontentloaded'
      });

      const settlementBreadcrumbs = page.getByRole('navigation', {
        name: 'Хлебные крошки'
      });
      await expect(settlementBreadcrumbs).toBeVisible();
      if (name === 'middle') {
        const parentLink = settlementBreadcrumbs.getByRole('link');
        await expect(parentLink).toHaveCount(1);
        await expect(parentLink).toBeVisible();
        await expect(parentLink).toHaveAttribute('href', '/815/compare/');
        return;
      }
      const settlementTop = await settlementBreadcrumbs.evaluate(
        (element) => element.getBoundingClientRect().top
      );

      expect(settlementTop).toBeCloseTo(indexTop, 0);
    });
  }
});

test('keeps one settlement list before and after hydration', async ({
  baseURL,
  browser,
  page,
  request
}) => {
  const noJavaScriptDataRequests: string[] = [];
  const explorerDataRequests: string[] = [];
  const explorerGraphRequests: string[] = [];
  const yandexMapRequests: string[] = [];
  const hydrationMessages: string[] = [];
  const dataResponse = await request.get('/815/compare/data/explorer.json');
  expect(dataResponse.ok()).toBe(true);
  const dataBody = await dataResponse.body();
  const payload = JSON.parse(dataBody.toString()) as {
    readonly settlements: readonly unknown[];
  };
  const expectedCount = payload.settlements.length;
  const noJavaScriptContext = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: mobileViewports[1]
  });
  const noJavaScriptPage = await noJavaScriptContext.newPage();
  noJavaScriptPage.on('request', (pageRequest) => {
    if (isExplorerDataUrl(pageRequest.url())) {
      noJavaScriptDataRequests.push(pageRequest.url());
    }
  });

  try {
    await noJavaScriptPage.goto('/815/compare/', {
      waitUntil: 'networkidle'
    });

    await expect(noJavaScriptPage.getByTestId('settlement-card')).toHaveCount(expectedCount);
    await expect(noJavaScriptPage.locator('#settlements-static')).toHaveCount(0);

    const controls = noJavaScriptPage.getByTestId('explorer-controls');
    await expect(controls).toBeVisible();
    const controlElements = noJavaScriptPage.locator(explorerControlSelector);
    await expect(controlElements).toHaveCount(5);
    for (const control of await controlElements.all()) {
      await expect(control).toBeDisabled();
    }
    expect(noJavaScriptDataRequests).toHaveLength(0);
  } finally {
    await noJavaScriptContext.close();
  }

  await page.setViewportSize(mobileViewports[1]);
  page.on('request', (pageRequest) => {
    const url = pageRequest.url();
    if (isExplorerDataUrl(url)) {
      explorerDataRequests.push(url);
    }
    if (explorerGraphPattern.test(url)) {
      explorerGraphRequests.push(url);
    }
    if (url.includes('api-maps.yandex.ru')) {
      yandexMapRequests.push(url);
    }
  });
  page.on('console', (message) => {
    if (/hydration|mismatch/iu.test(message.text())) {
      hydrationMessages.push(message.text());
    }
  });
  await page.goto('/815/compare/', { waitUntil: 'networkidle' });

  await expect(page.getByTestId('settlement-card')).toHaveCount(expectedCount);
  const controlElements = page.locator(explorerControlSelector);
  await expect(controlElements).toHaveCount(5);
  for (const control of await controlElements.all()) {
    await expect(control).toBeEnabled();
  }
  expect(explorerDataRequests).toHaveLength(1);
  expect(getExplorerDataVersion(explorerDataRequests[0] ?? '')).toBe(
    createHash('sha256').update(dataBody).digest('hex')
  );
  expect(explorerGraphRequests).toHaveLength(1);
  expect(yandexMapRequests).toHaveLength(0);
  expect(hydrationMessages).toHaveLength(0);
  await expect(page.locator('link[rel="preconnect"][href*="api-maps.yandex.ru"]')).toHaveCount(0);

  await page.getByTestId('map-toggle').click();
  await expect(page.getByTestId('settlement-map')).toBeVisible();
  await expect.poll(() => yandexMapRequests.length).toBe(1);
});

test('keeps SSR cards and retries explorer hydration after a data failure', async ({ page }) => {
  let dataRequests = 0;
  const graphRequests: string[] = [];
  await page.setViewportSize(mobileViewports[1]);
  await page.route(explorerDataPattern, async (route) => {
    dataRequests += 1;
    if (dataRequests === 1) {
      await route.abort('failed');
      return;
    }

    await route.continue();
  });
  page.on('request', (request) => {
    const url = request.url();
    if (explorerGraphPattern.test(url)) graphRequests.push(url);
  });

  await page.goto('/815/compare/', { waitUntil: 'domcontentloaded' });

  expect(await page.getByTestId('settlement-card').count()).toBeGreaterThan(0);
  await expect(page.getByRole('alert')).toBeVisible();
  for (const control of await page.locator(explorerControlSelector).all()) {
    await expect(control).toBeDisabled();
  }
  expect(dataRequests).toBe(1);
  await expect.poll(() => graphRequests.length).toBe(1);

  await page.getByRole('button', { name: 'Попробовать снова' }).click();

  for (const control of await page.locator(explorerControlSelector).all()) {
    await expect(control).toBeEnabled();
  }
  await expect(page.getByRole('alert')).toBeHidden();
  expect(dataRequests).toBe(2);
  expect(graphRequests).toHaveLength(1);
});

test('recovers a failed component after browser reload without an automatic reload loop', async ({
  page
}) => {
  const graphRequests: string[] = [];
  const explorerDataRequests: string[] = [];
  let blocked = true;
  let documents = 0;
  await page.setViewportSize(mobileViewports[1]);
  await page.route(explorerGraphPattern, async (route) => {
    graphRequests.push(route.request().url());
    if (blocked) {
      await route.abort('failed');
      return;
    }

    await route.continue();
  });
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents += 1;
    const url = request.url();
    if (isExplorerDataUrl(url)) {
      explorerDataRequests.push(url);
    }
  });

  await page.goto('/815/compare/', { waitUntil: 'domcontentloaded' });

  for (const documentCount of [1, 2]) {
    await expect(page.getByRole('alert')).toContainText('обновить страницу');
    await expect(page.getByRole('alert').getByRole('button')).toHaveCount(0);
    expect(await page.getByTestId('settlement-card').count()).toBeGreaterThan(0);
    for (const control of await page.locator(explorerControlSelector).all()) {
      await expect(control).toBeDisabled();
    }
    await page.waitForTimeout(500); // Observe persistent failure without a reload loop.
    expect(documents).toBe(documentCount);
    expect(graphRequests.length).toBeGreaterThan(0);
    expect(explorerDataRequests).toHaveLength(documentCount);
    if (documentCount === 1) await page.reload({ waitUntil: 'domcontentloaded' });
  }

  blocked = false;
  await page.reload({ waitUntil: 'domcontentloaded' });
  for (const control of await page.locator(explorerControlSelector).all()) {
    await expect(control).toBeEnabled();
  }
  await expect(page.getByRole('alert')).toBeHidden();
  expect(documents).toBe(3);
  expect(new Set(graphRequests).size).toBe(1);
});

test('reloads Yandex Maps after its ready promise rejects', async ({ page }) => {
  const componentRequests: string[] = [];
  const explorerDataRequests: string[] = [];
  const yandexMapRequests: string[] = [];
  await page.unroute('https://api-maps.yandex.ru/**');
  await page.route('https://api-maps.yandex.ru/**', async (route) => {
    yandexMapRequests.push(route.request().url());
    await route.fulfill({
      contentType: 'application/javascript',
      body:
        yandexMapRequests.length === 1
          ? `
              const ready = Promise.reject(new Error('Yandex Maps initialization failed'));
              ready.catch(() => {});
              window.ymaps3 = { ready };
            `
          : yandexMapsReadyScript
    });
  });
  page.on('request', (request) => {
    const url = request.url();
    if (explorerGraphPattern.test(url)) {
      componentRequests.push(url);
    }
    if (isExplorerDataUrl(url)) {
      explorerDataRequests.push(url);
    }
  });
  await page.setViewportSize(mobileViewports[1]);

  await page.goto('/815/compare/', { waitUntil: 'networkidle' });

  expect(componentRequests).toHaveLength(1);
  expect(explorerDataRequests).toHaveLength(1);
  expect(yandexMapRequests).toHaveLength(0);

  await page.getByTestId('map-toggle').click();

  await expect(page.getByRole('button', { name: 'Попробовать снова' })).toBeVisible();
  expect(yandexMapRequests).toHaveLength(1);
  expect(componentRequests).toHaveLength(1);
  expect(explorerDataRequests).toHaveLength(1);

  await page.getByRole('button', { name: 'Попробовать снова' }).click();

  await expect.poll(() => yandexMapRequests.length).toBe(2);
  await expect(page.getByRole('button', { name: 'Попробовать снова' })).toHaveCount(0);
  await expect(page.getByText('Загрузка карты...')).toHaveCount(0);
  expect(componentRequests).toHaveLength(1);
  expect(explorerDataRequests).toHaveLength(1);
});

test('hydrates filters and sorting from the shared URL', async ({ page, request }) => {
  const dataResponse = await request.get('/815/compare/data/explorer.json');
  const payload = (await dataResponse.json()) as {
    readonly stats: { readonly cheaperCount: number };
  };

  await page.setViewportSize(desktopViewport);
  await page.goto('/815/compare/?sort=tariff_asc&price=cheaper', {
    waitUntil: 'networkidle'
  });

  await expect(page.getByTestId('filtered-map')).toBeVisible();
  await expect(page.getByTestId('price-cheaper')).toBeChecked();
  await expect(page.getByTestId('sort-select')).toHaveValue('tariff_asc');
  await expect(page.getByTestId('settlement-card')).toHaveCount(payload.stats.cheaperCount);
  await expect.poll(() => getYandexMapUpdateCount(page)).toBe(1);
});

test('keeps the desktop list position through hydration', async ({ baseURL, browser, page }) => {
  const noJavaScriptContext = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: desktopViewport
  });
  const noJavaScriptPage = await noJavaScriptContext.newPage();
  let serverListTop: number;

  try {
    await noJavaScriptPage.goto('/815/compare/', {
      waitUntil: 'networkidle'
    });
    serverListTop = await noJavaScriptPage
      .getByTestId('explorer-summary-row')
      .evaluate((element) => element.getBoundingClientRect().top);
  } finally {
    await noJavaScriptContext.close();
  }

  await page.setViewportSize(desktopViewport);
  await page.goto('/815/compare/', { waitUntil: 'networkidle' });
  await expect(page.getByTestId('filtered-map')).toBeVisible();
  const hydratedListTop = await page
    .getByTestId('explorer-summary-row')
    .evaluate((element) => element.getBoundingClientRect().top);

  expect(hydratedListTop).toBeCloseTo(serverListTop, 0);
});

for (const initialWidth of [767, 768]) {
  test(`keeps the initial and manual map choices while resizing from ${initialWidth}px`, async ({
    page
  }) => {
    const hydrationMessages: string[] = [];
    page.on('console', (message) => {
      if (/hydration|mismatch/iu.test(message.text())) hydrationMessages.push(message.text());
    });
    await page.setViewportSize({ width: initialWidth, height: 900 });
    await page.goto('/815/compare/', { waitUntil: 'networkidle' });
    const button = page.getByTestId('map-toggle');
    const map = page.getByTestId('filtered-map');
    await expect(button).toBeEnabled();

    for (const manualChoice of [false, true]) {
      if (manualChoice) await button.click();
      const expectedMap = manualChoice ? initialWidth === 767 : initialWidth === 768;
      for (const width of [initialWidth, initialWidth === 767 ? 768 : 767, initialWidth]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(
          page.getByRole('radio', {
            name: width <= 767 ? 'Дешевле' : 'Дешевле Шелково',
            exact: true
          })
        ).toBeEnabled();
        await expect(
          page.getByRole('radio', {
            name: width <= 767 ? 'Дороже' : 'Дороже Шелково',
            exact: true
          })
        ).toBeEnabled();
        await expect(button).toHaveAttribute('aria-expanded', String(expectedMap));
        await expect(map).toHaveCount(expectedMap ? 1 : 0);
      }
    }
    expect(hydrationMessages).toHaveLength(0);
  });
}

test('releases and reconnects one explorer media subscription through Astro navigation', async ({
  page
}) => {
  const hydrationMessages: string[] = [];
  page.on('console', (message) => {
    if (/hydration|mismatch/iu.test(message.text())) hydrationMessages.push(message.text());
  });
  await page.addInitScript(`
    const matchMedia = window.matchMedia.bind(window);
    const listeners = new Set();
    Object.defineProperty(window, '__explorerMediaSubscriptions', { get: () => listeners.size });
    window.matchMedia = (query) => {
      const media = matchMedia(query);
      if (query !== '(max-width: 767px)') return media;
      const add = media.addEventListener.bind(media);
      const remove = media.removeEventListener.bind(media);
      media.addEventListener = (type, listener, options) => {
        if (type === 'change') listeners.add(listener);
        add(type, listener, options);
      };
      media.removeEventListener = (type, listener, options) => {
        if (type === 'change') listeners.delete(listener);
        remove(type, listener, options);
      };
      return media;
    };
  `);
  const activeSubscriptions = (): Promise<number> =>
    page.evaluate(() => Reflect.get(window, '__explorerMediaSubscriptions') as number);
  await page.setViewportSize(mobileViewports[1]);
  await page.goto('/815/compare/', { waitUntil: 'networkidle' });
  await expect.poll(activeSubscriptions).toBe(1);
  await page.evaluate(() => Reflect.set(window, '__explorerClientNavigation', true));

  for (let visit = 0; visit < 2; visit += 1) {
    await page.getByTestId('rating-help-link').click();
    await expect(page).toHaveURL(/\/815\/compare\/rating\/$/u);
    expect(await page.evaluate(() => Reflect.get(window, '__explorerClientNavigation'))).toBe(true);
    await expect.poll(activeSubscriptions).toBe(0);
    await page
      .getByRole('navigation', { name: 'Хлебные крошки' })
      .getByRole('link', { name: 'Сравнение тарифов' })
      .click();
    await expect(page).toHaveURL(/\/815\/compare\/$/u);
    await expect(page.getByTestId('map-toggle')).toBeEnabled();
    await expect.poll(activeSubscriptions).toBe(1);
    await page.setViewportSize({ width: 768, height: 900 });
    await expect(page.getByRole('radio', { name: /^Дешевле Шелково/ })).toBeEnabled();
    await expect(page.getByTestId('filtered-map')).toHaveCount(0);
    await page.setViewportSize(mobileViewports[1]);
    await expect(page.getByRole('radio', { name: 'Дешевле', exact: true })).toBeEnabled();
    await expect.poll(activeSubscriptions).toBe(1);
  }
  expect(hydrationMessages).toHaveLength(0);
});

test('keeps keyboard-selected tariff filters fully visible on mobile', async ({ page }) => {
  for (const viewport of mobileViewports) {
    await page.setViewportSize(viewport);
    await page.goto('/815/compare/');
    const all = page.getByTestId('price-all');
    const mapButton = page.getByTestId('map-toggle');
    await expect(all).toBeEnabled();
    await mapButton.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(all).toBeFocused();
    const scrollY = await page.evaluate(() => window.scrollY);

    for (const [key, id] of [
      ['ArrowRight', 'cheaper'],
      ['ArrowRight', 'more'],
      ['ArrowRight', 'all'],
      ['ArrowLeft', 'more'],
      ['ArrowLeft', 'cheaper'],
      ['ArrowLeft', 'all']
    ] as const) {
      await page.keyboard.press(key);
      const radio = page.getByTestId(`price-${id}`);
      await expect(radio).toBeChecked();
      await expect(radio).toBeFocused();
      await expect
        .poll(() =>
          page.locator(`[data-testid="price-${id}"] + label`).evaluate((label) => {
            const group = label.closest('[data-testid="price-filter-group"]');
            if (!group) throw new Error('Price filter group is missing');
            const bounds = group.getBoundingClientRect();
            const rect = label.getBoundingClientRect();
            return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
          })
        )
        .toBe(true);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    }

    await page.keyboard.press('Tab');
    await expect(mapButton).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(all).toBeFocused();
  }
});

test('keeps every tariff filter usable beside the map button on mobile', async ({ page }) => {
  for (const viewport of mobileViewports) {
    await test.step(`${viewport.width}px`, async () => {
      await page.setViewportSize(viewport);
      await page.goto('/815/compare/', { waitUntil: 'networkidle' });

      const controls = page.getByTestId('explorer-controls');
      const filterGroup = controls.getByTestId('price-filter-group');
      const radioControls = [
        [
          controls.getByRole('radio', { name: 'Все', exact: true }),
          controls.locator('[data-testid="price-all"] + label')
        ],
        [
          controls.getByRole('radio', { name: /^Дешевле/ }),
          controls.locator('[data-testid="price-cheaper"] + label')
        ],
        [
          controls.getByRole('radio', { name: /^Дороже/ }),
          controls.locator('[data-testid="price-more"] + label')
        ]
      ] as const;
      const mapButton = controls.getByRole('button', {
        name: 'Показать карту'
      });

      await expect(controls).toBeVisible();
      await expect(filterGroup.locator('label')).toHaveCount(3);
      for (const [radio, label] of radioControls) {
        await expect(radio).toBeEnabled();
        await label.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            label.evaluate((element) => {
              const scroller = element.closest<HTMLElement>('[data-testid="price-filter-group"]');

              if (!scroller) return false;

              const scrollerRect = scroller.getBoundingClientRect();
              const labelRect = element.getBoundingClientRect();
              const tolerance = 1;

              return (
                labelRect.left >= scrollerRect.left - tolerance &&
                labelRect.right <= scrollerRect.right + tolerance
              );
            })
          )
          .toBe(true);
        await label.click();
        await expect(radio).toBeChecked();
      }
      await expect(mapButton).toBeVisible();
      await expect(mapButton).toBeEnabled();

      const geometry = await controls.evaluate((root) => {
        const tariffFilters = root.querySelector('[data-testid="price-filter-group"]');
        const mapToggle = root.querySelector('[data-testid="map-toggle"]');

        if (!tariffFilters || !mapToggle) {
          throw new Error('Не удалось измерить элементы фильтра тарифов');
        }

        const filterGroupRect = tariffFilters.getBoundingClientRect();
        const filterRects = [...tariffFilters.querySelectorAll('label')].map((label) =>
          label.getBoundingClientRect()
        );
        const firstFilterRect = filterRects[0];

        if (!firstFilterRect) {
          throw new Error('Не удалось измерить кнопки фильтра тарифов');
        }

        const mapRect = mapToggle.getBoundingClientRect();
        const filterStyle = getComputedStyle(tariffFilters);
        const tolerance = 1;

        return {
          filtersUseHorizontalOverflow:
            filterStyle.overflowX === 'auto' &&
            tariffFilters.scrollWidth > tariffFilters.clientWidth,
          filtersStayOnOneRow: filterRects.every(
            (rect) => Math.abs(rect.top - firstFilterRect.top) <= tolerance
          ),
          controlsStayOnOneRow: Math.abs(filterGroupRect.top - mapRect.top) <= tolerance,
          filterViewportOverlapsMap: filterGroupRect.right > mapRect.left + tolerance,
          mapOutsideViewport:
            mapRect.left < -tolerance || mapRect.right > window.innerWidth + tolerance,
          pageHasHorizontalOverflow:
            document.documentElement.scrollWidth > document.documentElement.clientWidth + tolerance
        };
      });

      expect(geometry).toEqual({
        filtersUseHorizontalOverflow: true,
        filtersStayOnOneRow: true,
        controlsStayOnOneRow: true,
        filterViewportOverlapsMap: false,
        mapOutsideViewport: false,
        pageHasHorizontalOverflow: false
      });

      await mapButton.click();
      await expect(page.getByTestId('settlement-map')).toBeVisible();
      await expect.poll(() => getYandexMapUpdateCount(page)).toBeGreaterThan(0);
    });
  }
});
