import type { Rolldown } from 'vite';

// Astro masks the extension of virtual prerender pages; client entries use the real path.
const pageName = (id: string): string | undefined => {
  const route = /(?:^|[/:])src\/pages\/(.+?)(?:@_@|\.)astro(?:\?|$)/.exec(id)?.[1];
  if (!route) {
    return;
  }
  return (
    route
      .replace(/(?:^|\/)index$/, '')
      .replace(/\/\[\.\.\.\w+\]$/, '')
      .replaceAll(/\[(?:\.\.\.)?([\w-]+)\]/g, '$1')
      .replaceAll('/', '-') || 'home'
  );
};

export const clientAssetName = (
  asset: Pick<Rolldown.PreRenderedAsset, 'names' | 'originalFileNames'>
): string => {
  const name = asset.names[0] ?? '';
  const page = name.endsWith('.css') && pageName(asset.originalFileNames[0] ?? '');
  const base = page || (name.includes('@_@') ? name.split('@_@')[0] : '[name]');
  return `static/${base}.[hash][extname]`;
};

export const clientScriptName = (
  chunk: Pick<Rolldown.PreRenderedChunk, 'name' | 'facadeModuleId' | 'moduleIds'>
): string => {
  const id = chunk.facadeModuleId ?? '';
  const script = /\/([^/]+)\.astro\?(.*)$/.exec(id);
  let name = chunk.name;
  if (script) {
    const index = new URLSearchParams(script[2]).get('index');
    name = pageName(id) ?? script[1] ?? name;
    if (index && index !== '0') {
      name += `-script-${index}`;
    }
  } else if (name === 'index-client') {
    const entry = chunk.moduleIds.find((module) => module.endsWith('/index-client.js'));
    const source = entry?.match(/\/node_modules\/([^/]+)\/src\/(?:(.+)\/)?index-client\.js$/);
    if (source) {
      name = [source[1], source[2]].filter(Boolean).join('-').replaceAll('/', '-');
    }
  } else if (name === 'client' && chunk.moduleIds.includes('\0astro:transitions/client')) {
    name = 'astro-transitions';
  } else if (
    name === 'client' &&
    chunk.moduleIds.includes('\0virtual:astro:adapter-config/client')
  ) {
    name = 'astro-adapter-config';
  } else if (name === 'esm' || name === 'client') {
    const pkg = id
      .split('/node_modules/')
      .at(-1)
      ?.match(/^(?:@[^/]+\/)?([^/]+)\//)?.[1];
    if (pkg) {
      name = name === 'client' ? `${pkg}-client` : pkg;
    }
  } else if (name === 'api' || name === 'lazy') {
    const parent = id.match(/\/([^/]+)\/(?:api|lazy)\.ts$/)?.[1];
    if (parent) {
      name = `${parent}-${name}`;
    }
  }
  return `static/${name}.[hash].js`;
};
