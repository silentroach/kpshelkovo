import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { parse } from 'yaml';

import { RawParcelSchema } from './raw-schema.ts';
import { parcelRecordPath } from './source.ts';
import type { SavedParcel } from './types.ts';

export type { SavedParcel } from './types.ts';

const parseRecord = (source: string, path: string): SavedParcel => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(source);
  if (!match) {
    throw new Error(`${path}: missing Markdown frontmatter`);
  }
  const data = RawParcelSchema.parse(parse(match[1] ?? ''));
  if (path !== parcelRecordPath(data.code)) {
    throw new Error(`${path}: path does not match ${data.code}`);
  }
  return { path, data, body: source.slice(match[0].length) };
};

export const readSavedParcels = async (directory: string): Promise<readonly SavedParcel[]> => {
  const records: SavedParcel[] = [];
  const used = new Set<string>();
  const numbers = new Set<string>();
  // glob пропускает недоступные каталоги, и обновление может затереть историю цен и заметки.
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).replaceAll(sep, '/'));
  for (const path of paths.sort()) {
    const record = parseRecord(await readFile(join(directory, path), 'utf8'), path);
    for (const code of [record.data.code, ...record.data.aliases]) {
      if (used.has(code)) {
        throw new Error(`duplicate saved code ${code}`);
      }
      used.add(code);
    }
    for (const number of record.data.cadastral_parts?.map((part) => part.cadastral_number) ?? [
      record.data.cadastral_number!
    ]) {
      if (numbers.has(number)) {
        throw new Error(`duplicate saved cadastral number ${number}`);
      }
      numbers.add(number);
    }
    records.push(record);
  }
  return records;
};
