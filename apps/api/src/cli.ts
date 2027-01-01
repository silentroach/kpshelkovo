import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

import { NestFactory } from '@nestjs/core';
import { z } from 'zod';

import { help, parseCommand, runRequest } from './cli/command.ts';
import { ReviewError, ReviewService } from './ownership/review.service.ts';

async function main(): Promise<void> {
  const command = parseCommand(process.argv.slice(2));
  if (!command) {
    console.log(help);
    return;
  }
  const interactive = command.action === 'approve' || command.action === 'reject';
  if (interactive && !(process.stdin.isTTY && process.stdout.isTTY)) {
    throw new ReviewError('Для решения нужен интерактивный терминал.');
  }
  const adminId = z
    .uuidv7()
    .toLowerCase()
    .parse(readFileSync('/run/secrets/cli-admin', 'utf8').trim());
  const { CliModule } = await import('./cli/cli.module.ts');
  const app = await NestFactory.createApplicationContext(CliModule, {
    logger: false,
    abortOnError: false
  });
  try {
    const service = app.get(ReviewService);
    if (!interactive) {
      return await runRequest(service, command, adminId);
    }
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    const controller = new AbortController();
    terminal.once('SIGINT', () => terminal.close());
    terminal.once('close', () => controller.abort());
    try {
      await runRequest(service, command, adminId, (prompt) =>
        terminal.question(prompt, { signal: controller.signal })
      );
    } finally {
      terminal.close();
    }
  } finally {
    await app.close();
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof ReviewError) {
    console.error(error.message);
  } else if (error instanceof Error && error.name === 'AbortError') {
    console.error('Ввод прерван.');
  } else {
    console.error('Не удалось выполнить команду. Проверьте настройки CLI и доступ к базе.');
  }
  process.exitCode = 1;
}
