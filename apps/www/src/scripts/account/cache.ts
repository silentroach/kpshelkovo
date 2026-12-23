import * as z from 'zod/mini';

import { cacheKey } from './session';
import type { Identity } from './types';

const entry = z.strictObject({
  name: z.string(),
  avatarId: z.optional(z.string()),
  marker: z.string(),
  received: z.number()
});

export function cachedIdentity(marker: string): Identity | undefined {
  try {
    const value = sessionStorage.getItem(cacheKey);
    if (!value) {
      return;
    }
    const data = entry.parse(JSON.parse(value));
    const age = Date.now() - data.received;
    if (marker === data.marker && age >= 0 && age < 15 * 60_000) {
      return { name: data.name, avatarId: data.avatarId };
    }
  } catch {
    // Браузер может запрещать доступ к хранилищу.
  }
  return;
}

export function remember(marker: string, { name, avatarId }: Identity) {
  try {
    sessionStorage.setItem(
      cacheKey,
      JSON.stringify({ name, avatarId, marker, received: Date.now() })
    );
  } catch {
    // Без кеша следующий переход заново запросит шапку.
  }
}
