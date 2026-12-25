import { randomUUIDv7 } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { callbackResponseSchema } from '@shelkovo/api-contracts';
import {
  ownershipListSchema,
  ownershipParcelResultSchema,
  ownershipResultsSchema,
  type OwnershipSubmission
} from '@shelkovo/api-contracts/ownership';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { accounts } from '../src/accounts/accounts.schema.ts';
import { bootstrap } from '../src/app.ts';
import { AuthService } from '../src/auth/auth.service.ts';
import { apiDatabaseConfig } from '../src/config/config.ts';
import parcels from '../src/generated/parcels.json' with { type: 'json' };
import { ownershipRequests } from '../src/ownership/ownership.schema.ts';
import type { ParcelChoice } from '../src/ownership/ownership.types.ts';
import { jar, origin, useAccess, yandexEnv } from './access-http.ts';
import { storageEnv } from './storage-env.ts';

const path = 'ownership';
const parcelPath = `${path}/parcel`;
const cancel = (number: string) => `${path}/requests/${number}`;
const unlink = (number: string) => `${path}/bindings/${number}`;

test.each([
  ['без настроек входа', 404, {}],
  ['при выключенном входе', 404, { ...yandexEnv, API_YANDEX_ENABLED: 'false' }],
  ['при включённом входе без сеанса', 401, yandexEnv]
] as const)('маршруты заявок %s возвращают %i', async (_, status, env) => {
  const app = await bootstrap('local', {
    API_PG_PASSWORD: 'a'.repeat(64),
    API_VALKEY_PASSWORD: 'b'.repeat(64),
    ...env
  });
  using _connect = vi.spyOn(app.get(Redis), 'connect').mockResolvedValue(undefined);
  try {
    await app.init();
    for (const [method, route] of [
      ['GET', path],
      ['POST', parcelPath],
      ['POST', path],
      ['DELETE', cancel('K7M4XT')],
      ['DELETE', unlink('K7M4XT')]
    ] as const) {
      const response = await app.inject({ method, url: `/api/v1/${route}`, headers: { origin } });
      expect(response.statusCode, `${method} ${route}`).toBe(status);
      if (status === 401) {
        expect(response.headers['cache-control']).toBe('no-store');
      }
    }
  } finally {
    await app.close();
  }
});

const checked = async (request: Promise<Response>, status: number) => {
  const response = await request;
  expect(response.status, response.url).toBe(status);
  expect(response.headers.get('cache-control')).toBe('no-store');
  if (status === 204 || status === 409) {
    expect(await response.text()).toBe('');
  }
  return response;
};

describe.runIf(process.env.RUN_STORAGE_TESTS === '1')('заявки через две реплики API', () => {
  const api = useAccess();
  const ids: string[] = [];
  let pool: Pool;
  let db: NodePgDatabase;

  beforeAll(() => {
    const docker = parseEnv(readFileSync('docker/.env', 'utf8'));
    pool = new Pool({
      ...apiDatabaseConfig('local', storageEnv())(),
      user: 'migrator',
      password: docker.MIGRATOR_PASSWORD
    });
    db = drizzle(pool);
  });
  afterAll(async () => {
    try {
      if (ids.length) {
        await db.delete(accounts).where(inArray(accounts.yandexId, ids));
      }
    } finally {
      await pool?.end();
    }
  });

  const login = async () => {
    const yandexId = randomUUIDv7();
    ids.push(yandexId);
    const cookie = jar(await api.login(yandexId));
    return { yandexId, cookie, csrf: await api.token(cookie) };
  };
  const list = async (cookie: string) => {
    const response = await checked(api.b.request(path, cookie), 200);
    return ownershipListSchema.parse(await response.json());
  };
  const lookup = async ({ cookie, csrf }: Awaited<ReturnType<typeof login>>, code: string) => {
    const response = await checked(api.a.post(parcelPath, cookie, csrf, { code }), 200);
    return ownershipParcelResultSchema.parse(await response.json());
  };
  const submit = async (
    replica: typeof api.a,
    { cookie, csrf }: Awaited<ReturnType<typeof login>>,
    body: OwnershipSubmission
  ) => {
    const response = await checked(replica.post(path, cookie, csrf, body), 200);
    const { results } = ownershipResultsSchema.parse(await response.json());
    return results.map((result) => {
      if (result.outcome === 'unavailable') {
        throw new Error('Выбор из актуального списка недоступен');
      }
      return result;
    });
  };
  const confirmOwnership = async (yandexId: string, number: string) => {
    const own = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.yandexId, yandexId));
    await db
      .update(ownershipRequests)
      .set({ status: 'confirmed', decidedAt: sql`now()` })
      .where(and(inArray(ownershipRequests.accountId, own), eq(ownershipRequests.number, number)));
  };

  test('проверяет Origin и токен текущего сеанса до разбора формы', async () => {
    const { a } = api;
    const { cookie, csrf } = await login();
    const other = await login();
    for (const route of [path, parcelPath]) {
      await checked(a.post(route, cookie, csrf, {}, ''), 403);
      await checked(a.post(route, cookie, csrf, {}, 'https://other.example'), 403);
      await checked(a.post(route, cookie, '', {}), 403);
      await checked(a.post(route, cookie, other.csrf, {}), 403);
      await checked(a.post(route, cookie, csrf, {}), 400);
    }
    for (const route of [cancel('K7M-4XT'), unlink('K7M-4XT')]) {
      await checked(a.request(route, cookie, 'DELETE', csrf, ''), 403);
      await checked(a.request(route, cookie, 'DELETE', csrf, 'https://other.example'), 403);
      await checked(a.request(route, cookie, 'DELETE'), 403);
      await checked(a.request(route, cookie, 'DELETE', other.csrf), 403);
      await checked(a.request(route, cookie, 'DELETE', csrf), 400);
    }
  });

  test('принимает только полный код в верхнем регистре без дополнительных полей', async () => {
    const { cookie, csrf } = await login();
    for (const body of [
      { code: 'V1' },
      { code: 'shf-v1' },
      { code: 'SHF-V1 ' },
      { code: 'SHF-V1', accountId: randomUUIDv7() }
    ]) {
      const response = await checked(api.a.post(parcelPath, cookie, csrf, body), 400);
      expect(await response.text()).not.toContain(body.code);
    }
  });

  test('возвращает одну позицию по коду или алиасу и пустой объект по неизвестному коду', async () => {
    const user = await login();
    const single = parcels.find((p) => p.parts.length === 1 && p.aliases.length);
    const compound = parcels.find((p) => p.parts.length > 1);
    if (!single || !compound) {
      throw new Error('Нужны одиночная позиция с алиасом и составная позиция');
    }
    const result = await lookup(user, single.code);
    expect(result).toEqual({
      parcel: { code: single.code, aliases: single.aliases, version: expect.any(String) }
    });
    expect(await lookup(user, single.aliases[0])).toEqual(result);
    expect(await lookup(user, compound.code)).toEqual({ parcel: compound });
    expect(await lookup(user, 'SHF-Z99999999')).toEqual({});
    expect(await list(user.cookie)).toEqual({
      exhaustedCodes: [],
      settlements: expect.any(Array),
      requests: []
    });
  });

  test('отклоняет смешанные формы, лишние поля и неверный элемент целиком', async () => {
    const { a } = api;
    const { cookie, csrf } = await login();
    const { settlements } = await list(cookie);
    const id = settlements[0].id;
    const parcel = { code: 'SHF-V1', version: 'a'.repeat(16) };
    for (const body of [
      { settlements: [id], parcels: [parcel] },
      { settlements: [id], document: 'test' },
      { parcels: [{ ...parcel, comment: 'test' }] },
      { settlements: [id, 'invalid'] }
    ]) {
      await checked(a.post(path, cookie, csrf, body), 400);
    }
    expect((await list(cookie)).requests).toEqual([]);
  });

  test('обе вкладки получают один номер заявки на общий участок, совладелец — свой', async () => {
    const { a, b } = api;
    const user = await login();
    const coowner = await login();
    const record = parcels.find((p) => p.parts.length === 1);
    if (!record) {
      throw new Error('Нужна позиция с одним участком');
    }
    const single: ParcelChoice | undefined = (await lookup(user, record.code)).parcel;
    if (!single?.version) {
      throw new Error('Нет версии одиночной позиции');
    }
    const body = { parcels: [{ code: single.code, version: single.version }] };
    const [[one], [same], [other]] = await Promise.all([
      submit(a, user, body),
      submit(b, user, body),
      submit(b, coowner, body)
    ]);
    expect([one.outcome, same.outcome].sort()).toEqual(['created', 'existing']);
    expect(same.number).toBe(one.number);
    expect(other.outcome).toBe('created');
    expect(other.number).not.toBe(one.number);
    const pending = (number: string) => ({
      number,
      status: 'pending',
      target: { code: single.code }
    });
    expect(await list(user.cookie)).toMatchObject({
      exhaustedCodes: [single.code],
      requests: [pending(one.number)]
    });
    expect((await list(coowner.cookie)).requests).toEqual([pending(other.number)]);
    await checked(a.request(cancel(one.number), user.cookie, 'DELETE', user.csrf), 204);
    expect(await list(user.cookie)).toMatchObject({ exhaustedCodes: [], requests: [] });
    expect(await lookup(user, single.code)).toEqual({ parcel: single });
  });

  test('чужой, устаревший и отсутствующий номера дают одинаковый пустой 409', async () => {
    const { a, b } = api;
    const owner = await login();
    const other = await login();
    const { settlements } = await list(owner.cookie);
    const [pending, link] = await submit(a, owner, {
      settlements: [settlements[0].id, settlements[1].id]
    });
    await confirmOwnership(owner.yandexId, link.number);
    await checked(a.request(cancel(link.number), owner.cookie, 'DELETE', owner.csrf), 409);
    await checked(a.request(unlink(pending.number), owner.cookie, 'DELETE', owner.csrf), 409);
    const actions = [
      [cancel, pending],
      [unlink, link]
    ] as const;
    for (const [route, { number }] of actions) {
      await checked(b.request(route(number), other.cookie, 'DELETE', other.csrf), 409);
      await checked(a.request(route(number), owner.cookie, 'DELETE', owner.csrf), 204);
      await checked(b.request(route(number), owner.cookie, 'DELETE', owner.csrf), 409);
    }
    expect((await list(owner.cookie)).requests).toEqual([]);
    // После каскада те же номера заведомо отсутствуют.
    await db.delete(accounts).where(eq(accounts.yandexId, owner.yandexId));
    for (const [route, { number }] of actions) {
      await checked(b.request(route(number), other.cookie, 'DELETE', other.csrf), 409);
    }
  });

  const prepareDeletion = async ({ cookie, csrf, yandexId }: Awaited<ReturnType<typeof login>>) => {
    const attempt = await api.verify(cookie);
    vi.mocked(api.b.yandex.exchange).mockResolvedValueOnce({ yandexId });
    const response = await api.b.callback(attempt);
    const { deletion } = callbackResponseSchema.parse(await response.json());
    if (!deletion || deletion === 'retry') {
      throw new Error('Проверка не прошла');
    }
    return () => api.b.confirm(cookie, csrf, deletion);
  };

  test('удаление между проверкой сеанса и записью блокирует подачу до отмены', async () => {
    const { a, b } = api;
    const user = await login();
    const { settlements } = await list(user.cookie);
    const [pending, link] = await submit(a, user, {
      settlements: [settlements[0].id, settlements[1].id]
    });
    const body = { settlements: [settlements[2].id] };
    const remove = await prepareDeletion(user);
    const auth = a.app.get(AuthService);
    const read = auth.access.bind(auth);
    let deletion: Response | undefined;
    using _race = vi.spyOn(auth, 'access').mockImplementationOnce(async (sid) => {
      const access = await read(sid);
      deletion = await remove();
      return access;
    });
    await checked(a.post(path, user.cookie, user.csrf, body), 403);
    if (!deletion) {
      throw new Error('Запрос удаления не выполнен');
    }
    expect(deletion.status).toBe(204);
    await checked(b.request(path, user.cookie), 401);
    const limited = jar(deletion);
    const token = await api.token(limited);
    await confirmOwnership(user.yandexId, link.number);
    await checked(a.request(path, limited), 403);
    await checked(b.post(parcelPath, limited, token, { code: 'SHF-V1' }), 403);
    await checked(b.post(path, limited, token, body), 403);
    await checked(a.request(cancel(pending.number), limited, 'DELETE', token), 403);
    await checked(b.request(unlink(link.number), limited, 'DELETE', token), 403);
    const restored = await a.request('deletion', limited, 'DELETE', token);
    expect(restored.status).toBe(204);
    const { requests } = await list(jar(restored));
    expect(Object.fromEntries(requests.map(({ number, status }) => [number, status]))).toEqual({
      [pending.number]: 'pending',
      [link.number]: 'confirmed'
    });
  });

  test('app.cleanup() удаляет заявки, привязки и скрытые записи только удаляемого аккаунта', async () => {
    const user = await login();
    const coowner = await login();
    const { settlements } = await list(user.cookie);
    const results = await submit(api.a, user, {
      settlements: settlements.slice(0, 3).map(({ id }) => id)
    });
    const [other] = await submit(api.b, coowner, { settlements: [settlements[0].id] });
    await confirmOwnership(user.yandexId, results[1].number);
    await checked(api.b.request(cancel(results[2].number), user.cookie, 'DELETE', user.csrf), 204);
    const remove = await prepareDeletion(user);
    expect((await remove()).status).toBe(204);

    // Функция затрагивает всю базу, поэтому сдвиг времени и очистку всегда откатываем.
    const rollback = new Error('rollback');
    await expect(
      db.transaction(async (tx) => {
        const numbers = [...results, other].map(({ number }) => number);
        const rows = () =>
          tx
            .select({ number: ownershipRequests.number })
            .from(ownershipRequests)
            .where(inArray(ownershipRequests.number, numbers));
        expect(await rows()).toHaveLength(4);
        await tx
          .update(accounts)
          .set({ deletionRequestedAt: sql`now() - interval '24 hours'` })
          .where(eq(accounts.yandexId, user.yandexId));
        await tx.execute(sql`select * from app.cleanup()`);
        expect(await rows()).toEqual([{ number: other.number }]);
        throw rollback;
      })
    ).rejects.toBe(rollback);
  });
});
