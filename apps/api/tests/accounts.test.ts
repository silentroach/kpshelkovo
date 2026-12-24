import { randomUUIDv7 } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq, inArray, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';

import { AccountsModule } from '../src/accounts/accounts.module.ts';
import { accounts, securityEvents } from '../src/accounts/accounts.schema.ts';
import { AccountsService } from '../src/accounts/accounts.service.ts';
import type { Account, YandexProfile } from '../src/accounts/accounts.types.ts';
import { normalizeUserAgent } from '../src/accounts/user-agent.ts';
import { auditClient } from '../src/api/auth-access.ts';
import { createApp } from '../src/app.ts';
import { apiDatabaseConfig } from '../src/config/config.ts';
import { storageEnv } from './storage-env.ts';

describe('normalizeUserAgent', () => {
  test.each([undefined, '', ' \t\r\n\u0000 '])('пропускает пустое значение %j', (value) => {
    expect(normalizeUserAgent(value)).toBeUndefined();
  });

  test('убирает управляющие символы и сохраняет пробелы внутри строки', () => {
    expect(normalizeUserAgent('  A\r\n\u0000B Browser/1.0  ')).toBe('AB Browser/1.0');
  });

  test('сохраняет целиком символ на границе 512 кодовых точек', () => {
    const prefix = 'a'.repeat(511);
    expect(normalizeUserAgent(`${prefix}🙂x`)).toBe(`${prefix}🙂`);
  });
});

test('подставленные адреса из заголовков не заменяют адрес соединения', async ({
  onTestFinished
}) => {
  const app = await createApp();
  onTestFinished(() => app.close());
  const server: FastifyInstance = app.getHttpAdapter().getInstance();
  server.get('/client', async (request) => auditClient(request));
  await app.init();
  const result = await server.inject({
    url: '/client',
    remoteAddress: '192.0.2.3',
    headers: { 'x-forwarded-for': '192.0.2.4', 'x-real-ip': '192.0.2.5', 'user-agent': 'Ag\tent' }
  });
  expect(result.json()).toEqual({ ip: '192.0.2.3', userAgent: 'Agent' });
});

describe.runIf(process.env.RUN_STORAGE_TESTS === '1')('аккаунты в локальном PostgreSQL', () => {
  const client = { ip: '2001:db8::1', userAgent: 'Agent' };
  const ids: string[] = [];
  const nextId = () => {
    const id = randomUUIDv7();
    ids.push(id);
    return id;
  };
  let module: TestingModule;
  let owner: Pool;
  let db: NodePgDatabase;
  let store: AccountsService;

  beforeAll(async () => {
    const { API_PG_PASSWORD } = storageEnv();
    const docker = parseEnv(readFileSync('docker/.env', 'utf8'));
    module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [apiDatabaseConfig('local', { API_PG_PASSWORD })]
        }),
        AccountsModule
      ]
    }).compile();
    await module.init();
    store = module.get(AccountsService);
    owner = new Pool({
      host: '127.0.0.1',
      port: 15432,
      database: 'kps',
      user: 'migrator',
      password: docker.MIGRATOR_PASSWORD
    });
    db = drizzle(owner);
  });

  afterAll(async () => {
    try {
      if (!ids.length) {
        return;
      }
      const ours = inArray(accounts.yandexId, ids);
      const accountIds = db.select({ id: accounts.id }).from(accounts).where(ours);
      await db.delete(securityEvents).where(inArray(securityEvents.accountId, accountIds));
      await db.delete(accounts).where(ours);
    } finally {
      await Promise.all([module?.close(), owner?.end()]);
    }
  });

  const login = async (profile: YandexProfile) => {
    const { created, issued } = await store.login(
      profile,
      client,
      async (account: Account) => account
    );
    return { created, account: issued };
  };

  const events = (id: string) =>
    db
      .select()
      .from(securityEvents)
      .where(eq(securityEvents.accountId, id))
      .orderBy(securityEvents.kind);

  test('два одновременных входа без почты создают один аккаунт и три события', async () => {
    const profile = { yandexId: nextId(), token: 'secret' };
    const [first, second] = await Promise.all([login(profile), login(profile)]);
    expect(first.created).not.toBe(second.created);
    expect(first.account).toEqual(second.account);
    const rows = await events(first.account.id);
    z.uuidv7().parse(first.account.id);
    z.array(z.uuidv7()).parse(rows.map((row) => row.id));
    expect(rows.map((row) => row.kind)).toEqual(['created', 'login', 'login']);
    expect(rows[0]).toEqual({
      id: expect.any(String),
      accountId: first.account.id,
      kind: 'created',
      occurredAt: expect.any(Date),
      ip: client.ip,
      userAgent: client.userAgent
    });
  });

  test('почта не связывает аккаунты; пропуск почты сохраняет адрес, отсутствие фото убирает аватар', async () => {
    const yandexId = nextId();
    const email = 'a@example.org';
    const { account } = await login({
      yandexId,
      email,
      firstName: 'А',
      lastName: 'Б',
      avatarId: 'pic'
    });
    const other = await login({ yandexId: nextId(), email });
    expect(other.account.id).not.toBe(account.id);
    await login({ yandexId, firstName: 'В', lastName: 'Г' });
    expect(await store.find(account.id, account.version)).toEqual({
      id: account.id,
      version: account.version,
      email,
      firstName: 'В',
      lastName: 'Г',
      avatarId: undefined
    });
    const updated = await login({ yandexId, email: 'b@example.org' });
    expect(updated.account.email).toBe('b@example.org');
    const [row] = await db.select().from(accounts).where(eq(accounts.id, account.id));
    expect(row.lastLoginAt.getTime()).toBeGreaterThan(row.registeredAt.getTime());
  });

  test('сбой выдачи сессии отменяет регистрацию и запись событий', async () => {
    const yandexId = nextId();
    await expect(
      store.login({ yandexId }, client, async () => {
        throw new Error('offline');
      })
    ).rejects.toThrow('offline');
    expect((await login({ yandexId })).created).toBe(true);
  });

  test('в журнал попадают только успешные выходы, версия меняется один раз', async () => {
    const {
      account: { id, version }
    } = await login({ yandexId: nextId() });
    const revoke = vi.fn(async () => true).mockResolvedValueOnce(false);
    const device = { ip: '192.0.2.1' };
    expect(await store.logout(id, version, client, false, revoke)).toBe(false);
    expect(await store.logout(id, version, device, false, revoke)).toBe(true);
    const everywhere = () => store.logout(id, version, client, true, revoke);
    expect((await Promise.all([everywhere(), everywhere()])).sort()).toEqual([false, true]);
    expect(await store.logout(id, version, client, false, revoke)).toBe(false);
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(await store.find(id, version)).toBeUndefined();
    expect(await store.find(id, version + 1)).toBeDefined();
    const rows = await events(id);
    expect(rows.map((row) => row.kind)).toEqual(['created', 'login', 'logout', 'logout_all']);
    expect(rows[2].userAgent).toBeNull();
  });

  test('отмена меняет версию, повторный запрос получает новые сутки', async () => {
    const profile = { yandexId: nextId() };
    const { account } = await login(profile);
    const { id } = account;
    expect(await store.verifyDeletion(account, client, profile.yandexId)).toBe(true);
    const request = () => store.changeDeletion(account, client, 'request');
    expect(await request()).toBe(2);
    expect(await request()).toBeUndefined();
    const [requested] = await db
      .update(accounts)
      .set({ deletionRequestedAt: sql`now() - interval '26 hours'` })
      .where(eq(accounts.id, id))
      .returning({ at: accounts.deletionRequestedAt });
    const pending = (await login({ ...profile, firstName: 'Другое имя' })).account;
    expect(pending.firstName).toBe('Другое имя');
    expect(pending.deletionRequestedAt).toEqual(requested.at);
    const cancel = () => store.changeDeletion(pending, client, 'cancel');
    expect((await Promise.all([cancel(), cancel()])).sort()).toEqual([3, undefined]);
    const restored = (await login(profile)).account;
    expect(restored.deletionRequestedAt).toBeUndefined();
    expect(await store.changeDeletion(restored, client, 'request')).toBe(4);
    expect(await cancel()).toBeUndefined();
    expect((await events(id)).map((row) => row.kind).filter((kind) => kind.startsWith('deletion')))
      .toMatchInlineSnapshot(`
      [
        "deletion_verified",
        "deletion_requested",
        "deletion_requested",
        "deletion_cancelled",
      ]
    `);
    const other = (await login({ yandexId: nextId() })).account;
    const rollback = new Error('rollback');
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`select * from app.cleanup()`);
        const history = (key: string) =>
          tx.select().from(securityEvents).where(eq(securityEvents.accountId, key));
        expect(await history(id)).not.toHaveLength(0);
        await tx
          .update(accounts)
          .set({ deletionRequestedAt: sql`now() - interval '24 hours'` })
          .where(eq(accounts.id, id));
        await tx.execute(sql`select * from app.cleanup()`);
        expect(await history(id)).toHaveLength(0);
        expect(await history(other.id)).toHaveLength(2);
        throw rollback;
      })
    ).rejects.toBe(rollback);
  });

  test('каждое событие истекает через 90 суток независимо от новых входов', async () => {
    const yandexId = nextId();
    const { account } = await login({ yandexId });
    const [created, firstLogin] = await events(account.id);
    await login({ yandexId });
    // Вся очистка откатывается, включая возможные чужие просроченные записи.
    const rollback = new Error('rollback');
    await expect(
      db.transaction(async (tx) => {
        await tx
          .update(securityEvents)
          .set({ occurredAt: sql`now() - interval '2160 hours'` })
          .where(eq(securityEvents.id, created.id));
        await tx
          .update(securityEvents)
          .set({ occurredAt: sql`now() - interval '2159 hours'` })
          .where(eq(securityEvents.id, firstLogin.id));
        await tx.execute(sql`select * from app.cleanup()`);
        const rows = await tx
          .select()
          .from(securityEvents)
          .where(eq(securityEvents.accountId, account.id));
        expect(rows.map((row) => row.kind)).toEqual(['login', 'login']);
        throw rollback;
      })
    ).rejects.toBe(rollback);
  });
});
