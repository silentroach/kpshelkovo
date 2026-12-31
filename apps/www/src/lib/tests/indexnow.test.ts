import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { submitNewIndexNowPages, writeIndexNowKeyFile } from '../indexnow';

const TEST_KEY = 'indexnow-test-key';
const temporaryDirectories: string[] = [];

const createTemporaryDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'indexnow-test-'));
  temporaryDirectories.push(directory);
  return directory;
};

const writeUrlManifest = async (manifestPath: string, urls: readonly string[]): Promise<void> =>
  writeFile(manifestPath, JSON.stringify(urls));

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

describe('writeIndexNowKeyFile', () => {
  it('writes the validated UTF-8 ownership file at the site root', async () => {
    const siteRoot = await createTemporaryDirectory();

    await writeIndexNowKeyFile(siteRoot, TEST_KEY);

    expect(await readFile(join(siteRoot, `${TEST_KEY}.txt`), 'utf8')).toBe(TEST_KEY);
  });

  it('rejects keys that could escape the site root', async () => {
    const siteRoot = await createTemporaryDirectory();

    await expect(
      writeIndexNowKeyFile(siteRoot, '../../not-a-key')
    ).rejects.toThrowErrorMatchingInlineSnapshot(
      `[Error: INDEXNOW_KEY must contain 8-128 ASCII letters, numbers, or dashes]`
    );
  });

  it('rejects keys reserved by generated root text routes', async () => {
    const siteRoot = await createTemporaryDirectory();

    await expect(
      writeIndexNowKeyFile(siteRoot, 'llms-full')
    ).rejects.toThrowErrorMatchingInlineSnapshot(
      `[Error: INDEXNOW_KEY must not match a generated root text route]`
    );
  });
});

describe('submitNewIndexNowPages', () => {
  it('submits only new indexable pages after verifying the key', async () => {
    const siteRoot = await createTemporaryDirectory();
    const urlManifestPath = join(siteRoot, 'indexnow-urls.json');
    const changesPath = join(siteRoot, 'rsync-changes.txt');

    await writeUrlManifest(urlManifestPath, [
      'https://kpshelkovo.online/',
      'https://kpshelkovo.online/news/new/',
      'https://kpshelkovo.online/news/received/',
      'https://kpshelkovo.online/news/tags/%D0%B2%D0%BE%D0%B4%D0%B0/'
    ]);
    await writeFile(
      changesPath,
      [
        '>fcst......|index.html',
        '<f+++++++++|news/new/index.html',
        '>f+++++++++|news/received/index.html',
        '>fcst......|news/tags/вода/index.html',
        '>fcst......|kb/noindex/index.html',
        '*deleting  |news/old/index.html',
        '>fcst......|robots.txt'
      ].join('\n')
    );

    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(TEST_KEY))
      .mockResolvedValueOnce(new Response('', { status: 202 }));

    await expect(submitNewIndexNowPages(urlManifestPath, changesPath, TEST_KEY, request)).resolves
      .toMatchInlineSnapshot(`
      {
        "requestCount": 1,
        "urls": [
          "https://kpshelkovo.online/news/new/",
        ],
      }
    `);

    expect(
      request.mock.calls.map(([url, init]) => ({
        url: String(url),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "body": undefined,
          "method": "GET",
          "url": "https://kpshelkovo.online/indexnow-test-key.txt",
        },
        {
          "body": {
            "host": "kpshelkovo.online",
            "key": "indexnow-test-key",
            "keyLocation": "https://kpshelkovo.online/indexnow-test-key.txt",
            "urlList": [
              "https://kpshelkovo.online/news/new/",
            ],
          },
          "method": "POST",
          "url": "https://api.indexnow.org/indexnow",
        },
      ]
    `);
  });

  it('logs a rejected batch without reporting success or retrying it', async () => {
    using warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const siteRoot = await createTemporaryDirectory();
    const manifest = join(siteRoot, 'indexnow-urls.json');
    const changes = join(siteRoot, 'rsync-changes.txt');
    const pages = Array.from({ length: 10_001 }, (_, index) => `page-${index}`);
    await writeUrlManifest(
      manifest,
      pages.map((page) => `https://kpshelkovo.online/${page}/`)
    );
    await writeFile(changes, pages.map((page) => `<f+++++++++|${page}/index.html`).join('\n'));
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(TEST_KEY))
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 200 }));

    await expect(
      submitNewIndexNowPages(manifest, changes, TEST_KEY, request)
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('IndexNow submission failed:', 'HTTP 429');
    expect(
      request.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)).urlList.length)
    ).toEqual([10_000, 1]);
  });
});
