import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const storageEnv = () => {
  const local = parseEnv(readFileSync(new URL('../../../.env', import.meta.url), 'utf8'));
  return {
    API_PG_PASSWORD: local.API_PG_PASSWORD,
    API_VALKEY_PASSWORD: local.API_VALKEY_PASSWORD
  };
};
