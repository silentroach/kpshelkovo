import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, watch } from 'node:fs';
import { parseEnv } from 'node:util';

import { z } from 'zod';

const api = 'apps/api';
const wwwEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('API_'))
);
const children = new Set();
let stopping = false;
let watcher;

function stop() {
  stopping = true;
  watcher?.close();
  for (const child of children) {
    child.kill('SIGTERM');
  }
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

function launch(cwd, command, ...args) {
  const env = cwd === 'apps/www' ? wwwEnv : process.env;
  const child = spawn(command, args, { cwd, env, stdio: 'inherit' });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
}

async function run(cwd, command, ...args) {
  if (stopping) {
    return;
  }
  const [code, signal] = await once(launch(cwd, command, ...args), 'exit');
  if (!stopping && code !== 0) {
    throw new Error(`${[command, ...args].join(' ')} (${cwd}): ${signal ?? code}`);
  }
}

async function serveApi() {
  let changed = true;
  let server;
  watcher = watch(`${api}/src`, { recursive: true }, (_, filename) => {
    if (filename === 'generated' || filename?.startsWith('generated/')) {
      return;
    }
    changed = true;
    server?.kill('SIGTERM');
  });
  while (changed && !stopping) {
    changed = false;
    await run(api, 'pnpm', 'build');
    if (changed || stopping) {
      continue;
    }
    server = launch(api, process.execPath, '--env-file=../../.env', 'dist/local.js');
    await once(server, 'exit');
    server = undefined;
  }
}

async function start() {
  const config = z.object({
    API_SITE_ORIGIN: z.literal('https://kpshelkovo.test'),
    API_YANDEX_ENABLED: z.literal('true'),
    API_YANDEX_CLIENT_ID: z.string().trim().min(1),
    API_YANDEX_CLIENT_SECRET: z.string().trim().min(1)
  });
  const env = parseEnv(readFileSync('.env', 'utf8'));
  const settings = config.safeParse({ ...env, ...process.env });
  if (!settings.success) {
    throw new Error('Проверьте настройки Яндекс ID в корневом .env и переменных окружения');
  }
  await run('.', 'caddy', 'validate', '--config', 'dev/Caddyfile');
  await run(api, 'pnpm', 'storage', 'up', '-d', '--wait');
  await run(api, 'pnpm', 'db:migrate');
  await run('packages/api-contracts', 'pnpm', 'build');
  wwwEnv.API_YANDEX_ENABLED = settings.data.API_YANDEX_ENABLED;
  await run('apps/www', 'pnpm', 'search:prepare');
  if (stopping) {
    return;
  }
  console.log('Локальный сайт: https://kpshelkovo.test');
  // Astro может отсоединиться от родителя при запуске из агентской сессии.
  wwwEnv.ASTRO_DEV_BACKGROUND = '0';
  await Promise.race([
    serveApi(),
    run(
      'apps/www',
      'node_modules/.bin/astro',
      'dev',
      '--host',
      '127.0.0.1',
      '--allowed-hosts',
      'kpshelkovo.test'
    ),
    run('.', 'caddy', 'run', '--config', 'dev/Caddyfile')
  ]);
  if (!stopping) {
    throw new Error('Один из процессов разработки завершился');
  }
}

try {
  await start();
} catch (error) {
  console.error(
    error.code === 'ENOENT' && error.path === 'caddy'
      ? 'Установите Caddy 2 и проверьте, что команда caddy доступна в PATH'
      : error.message
  );
  process.exitCode = 1;
} finally {
  stop();
}
