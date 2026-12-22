import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';

import { format } from 'sql-formatter';

import config from '../.sql-formatter.json' with { type: 'json' };

const [mode, ...staged] = process.argv.slice(2);
if (mode !== '--write' && mode !== '--check') {
  throw new Error('Укажите --write или --check');
}

const files = staged.length
  ? staged
  : execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', '*.sql'], {
      encoding: 'utf8'
    })
      .split('\0')
      .filter(Boolean);

for (const file of files) {
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    continue;
  }
  const source = readFileSync(file, 'utf8');
  const formatted = `${format(source, config)}\n`;
  if (source === formatted) {
    continue;
  }
  if (mode === '--write') {
    writeFileSync(file, formatted);
  } else {
    console.error(`Нужно отформатировать SQL: ${file}`);
    process.exitCode = 1;
  }
}
