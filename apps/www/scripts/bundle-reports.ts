import { Document, parse, stringify } from 'yaml';
import { z } from 'zod';

import type { readBundleAssetSizes } from './bundle-asset-sizes.ts';

const chunks = z.record(z.string(), z.record(z.string(), z.object({ rendered: z.number() })));

const byName = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]): number =>
  a < b ? -1 : a > b ? 1 : 0;

const sortedFiles = <T>(entries: readonly (readonly [string, T])[]) => {
  const files = new Map<string, T>();
  for (const [file, value] of entries) {
    const key = file.replace(/^static\//, '').replace(/\.[\w-]{8}(?=\.(?:js|css)$)/, '');
    if (files.has(key)) {
      throw new Error(`Duplicate bundle report key: ${key}`);
    }
    files.set(key, value);
  }
  return [...files].sort(byName);
};

export const formatClientReport = (source: string): string => {
  const files = sortedFiles(Object.entries(chunks.parse(parse(source))));
  const report = new Map<string, Map<string, number>>();
  for (const [file, modules] of files) {
    const sizes = new Map<string, number>();
    for (const [path, { rendered }] of Object.entries(modules).sort(byName)) {
      sizes.set(path, rendered);
    }
    report.set(file, sizes);
  }
  return stringify(report, { lineWidth: 0 });
};

export const formatAssetReport = (
  assets: readonly (readonly [string, Awaited<ReturnType<typeof readBundleAssetSizes>>])[]
): string => {
  const report = new Document(new Map());
  for (const [file, sizes] of sortedFiles(assets)) {
    const row = report.createNode({ raw: sizes.bytes, brotli: sizes.brotli, gzip: sizes.gzip });
    row.flow = true;
    report.setIn([file, 'bytes'], row);
  }
  return report.toString({ lineWidth: 0 });
};
