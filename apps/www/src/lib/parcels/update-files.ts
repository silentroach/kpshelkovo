import { randomUUIDv7 } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

import { stringify, Scalar } from 'yaml';

import type { ParcelUpdate } from './update-types.ts';

export const writeAtomic = async (file: string, text: string): Promise<void> => {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUIDv7()}.tmp`;
  try {
    await writeFile(temporary, text, { flag: 'wx' });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
};

export const writeParcelUpdate = async (directory: string, update: ParcelUpdate): Promise<void> => {
  for (const record of update.records) {
    const file = join(directory, record.path);
    // Astro's Markdown frontmatter reader interprets unquoted YAML ISO dates as Date objects.
    const data = {
      ...record.data,
      aliases: record.data.aliases.length ? record.data.aliases : undefined,
      price_history: record.data.price_history.map(({ on, price, house }) => {
        const quoted = new Scalar(on);
        quoted.type = Scalar.QUOTE_SINGLE;
        return { on: quoted, price, house };
      })
    };
    const text = `---\n${stringify(data, { lineWidth: 0 })}---\n${record.body}`;
    const old = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        return undefined;
      }
      throw error;
    });
    if (old !== text) {
      await writeAtomic(file, text);
    }
  }
  for (const path of update.deleted) {
    await rm(join(directory, path));
  }
};
