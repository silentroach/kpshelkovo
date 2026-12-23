import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { mode: { type: 'string', short: 'm', default: 'web' } }
});

if (values.mode === 'worker') {
  const { startWorker } = await import('./worker.ts');
  await startWorker();
} else if (values.mode === 'web') {
  const { startStorageApp } = await import('./storage-app.ts');
  await startStorageApp('server');
} else {
  throw new Error('Допустимые режимы: web, worker');
}
