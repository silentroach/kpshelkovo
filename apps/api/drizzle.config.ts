import { argv, env, loadEnvFile } from 'node:process';

import { defineConfig } from 'drizzle-kit';

const migrationCredentials = () => {
  if (!env.MIGRATOR_PASSWORD) {
    loadEnvFile('docker/.env');
  }
  const password = env.MIGRATOR_PASSWORD;
  if (!password) {
    throw new Error('Укажите MIGRATOR_PASSWORD в docker/.env');
  }

  return {
    host: '127.0.0.1',
    port: 15432,
    database: 'kps',
    user: 'migrator',
    password,
    ssl: false
  };
};

export default defineConfig({
  dialect: 'postgresql',
  schema: './drizzle/schema.ts',
  out: './drizzle',
  dbCredentials: argv.includes('migrate') ? migrationCredentials() : undefined
});
