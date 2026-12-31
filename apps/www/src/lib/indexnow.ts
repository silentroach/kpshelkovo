import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { submitToIndexNow, validateIndexNowKey } from '@jdevalk/seo-graph-core';
import { z } from 'zod';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const INDEXNOW_RESERVED_KEYS: ReadonlySet<string> = new Set(['llms-full']);
const INDEXNOW_SITE = new URL('https://kpshelkovo.online');
const INDEXNOW_TIMEOUT_MS = 15_000;
const INDEXNOW_URL_MANIFEST_SCHEMA = z.array(z.string().url()).min(1);
// This deploy sends local files to the remote host; rsync marks them with "<".
const RSYNC_NEW_FILE_CHANGE = '<f+++++++++';

const assertSiteKey = (key: string): void => {
  if (!validateIndexNowKey(key)) {
    throw new Error('INDEXNOW_KEY must contain 8-128 ASCII letters, numbers, or dashes');
  }

  if (INDEXNOW_RESERVED_KEYS.has(key)) {
    throw new Error('INDEXNOW_KEY must not match a generated root text route');
  }
};

const canonicalSiteUrl = (value: string): string => {
  const url = new URL(value);

  if (url.origin !== INDEXNOW_SITE.origin) {
    throw new Error(`IndexNow URL must use ${INDEXNOW_SITE.origin}`);
  }

  return url.toString();
};

const readIndexNowUrls = async (manifestPath: string): Promise<ReadonlySet<string>> => {
  const urls = INDEXNOW_URL_MANIFEST_SCHEMA.parse(JSON.parse(await readFile(manifestPath, 'utf8')));

  return new Set(urls.map(canonicalSiteUrl));
};

const htmlFileUrl = (file: string): string | undefined => {
  const normalized = file.replace(/^\.\//u, '');

  if (
    normalized.startsWith('/') ||
    normalized.split('/').includes('..') ||
    (normalized !== 'index.html' && !normalized.endsWith('/index.html'))
  ) {
    return;
  }

  const pathname = `/${normalized.slice(0, -'index.html'.length)}`;

  return new URL(pathname, INDEXNOW_SITE).toString();
};

const newIndexableUrls = async (
  urlManifestPath: string,
  changesPath: string
): Promise<readonly string[]> => {
  const indexNowUrls = await readIndexNowUrls(urlManifestPath);
  const changes = await readFile(changesPath, 'utf8');
  const urls = new Set<string>();

  for (const line of changes.split('\n')) {
    const separator = line.indexOf('|');

    if (separator < 0) {
      continue;
    }

    const itemizedChange = line.slice(0, separator);
    const url = htmlFileUrl(line.slice(separator + 1));

    if (itemizedChange === RSYNC_NEW_FILE_CHANGE && url && indexNowUrls.has(url)) {
      urls.add(url);
    }
  }

  return [...urls].sort();
};

export const writeIndexNowKeyFile = async (siteRoot: string, key: string): Promise<void> => {
  assertSiteKey(key);
  await writeFile(join(siteRoot, `${key}.txt`), key, {
    encoding: 'utf8',
    flag: 'wx'
  });
};

export const submitNewIndexNowPages = async (
  urlManifestPath: string,
  changesPath: string,
  key: string,
  request: typeof fetch = fetch
) => {
  assertSiteKey(key);
  const urls = await newIndexableUrls(urlManifestPath, changesPath);
  const keyLocation = new URL(`/${key}.txt`, INDEXNOW_SITE).href;
  const send: typeof fetch = (url, init) =>
    request(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(INDEXNOW_TIMEOUT_MS) });
  const response = await send(keyLocation, { cache: 'no-store' });
  if (!response.ok || (await response.text()) !== key) {
    throw new Error('deployed IndexNow key file could not be verified');
  }

  const results = await submitToIndexNow({
    host: INDEXNOW_SITE.hostname,
    endpoint: INDEXNOW_ENDPOINT,
    key,
    keyLocation,
    urls,
    fetch: send
  });
  const failure = results.find((result) => !result.ok);
  if (failure) {
    console.warn(
      'IndexNow submission failed:',
      failure.status ? `HTTP ${failure.status}` : failure.message
    );
    return;
  }

  return { urls, requestCount: results.length };
};
