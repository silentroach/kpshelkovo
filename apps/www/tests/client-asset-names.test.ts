import { expect, test } from 'vitest';

import { clientAssetName, clientScriptName } from '@/integrations/client-asset-names';

const script = (source: string, index = 0) =>
  clientScriptName({
    name: 'index',
    facadeModuleId: `/project/src/${source}.astro?astro&type=script&index=${index}&lang.ts`,
    moduleIds: []
  });

test.each([
  ['index', 'home'],
  ['auth/callback/index', 'auth-callback'],
  ['kb/[...slug]', 'kb'],
  ['profile/[...path]', 'profile'],
  ['status/calendar/[year]/[month]/index', 'status-calendar-year-month']
])('names prerender CSS and client scripts after %s', (route, name) => {
  expect(
    clientAssetName({
      names: ['index@_@astro.css'],
      originalFileNames: [`virtual:astro:page:src/pages/${route}@_@astro`]
    })
  ).toBe(`static/${name}.[hash][extname]`);
  expect(script(`pages/${route}`)).toBe(`static/${name}.[hash].js`);
});

test('keeps local script indices independent of other entries', () => {
  const first = script('components/Menu');
  expect(script('components/Menu', 1)).toBe('static/Menu-script-1.[hash].js');
  expect([script('pages/menu/index'), script('components/Menu')]).toEqual([
    'static/menu.[hash].js',
    first
  ]);
});

test.each([
  ['/project/src/lib/search/client.ts', 'client'],
  ['\0astro:transitions/client', 'astro-transitions'],
  ['\0virtual:astro:adapter-config/client', 'astro-adapter-config']
])('distinguishes shared client chunks containing %s', (moduleId, name) => {
  expect(clientScriptName({ name: 'client', facadeModuleId: null, moduleIds: [moduleId] })).toBe(
    `static/${name}.[hash].js`
  );
});

test('distinguishes shared index-client entries and ignores pnpm directories', () => {
  const root = '/project/node_modules/.pnpm/svelte@5/node_modules/svelte/src/';
  const entry = (path: string) =>
    clientScriptName({
      name: 'index-client',
      facadeModuleId: null,
      moduleIds: [`${root}${path}index-client.js`]
    });
  expect([entry(''), entry('reactivity/')]).toEqual([
    'static/svelte.[hash].js',
    'static/svelte-reactivity.[hash].js'
  ]);
  expect(
    clientScriptName({
      name: 'client',
      facadeModuleId: '/project/node_modules/.pnpm/pkg/node_modules/@astrojs/svelte/dist/client.js',
      moduleIds: []
    })
  ).toBe('static/svelte-client.[hash].js');
});
