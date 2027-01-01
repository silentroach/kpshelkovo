import { randomUUIDv7 } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { ForbiddenException } from '@nestjs/common';
import type { OwnershipResults } from '@shelkovo/api-contracts/ownership';
import { eq, inArray, sql, type SQL } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { ZodError } from 'zod';

import { AccountsRepository } from '../src/accounts/accounts.repository.ts';
import { accounts } from '../src/accounts/accounts.schema.ts';
import type { Account } from '../src/accounts/accounts.types.ts';
import { apiDatabaseConfig } from '../src/config/config.ts';
import parcels from '../src/generated/parcels.json' with { type: 'json' };
import { OwnershipRepository } from '../src/ownership/ownership.repository.ts';
import {
  ownershipDecisions,
  ownershipRequests as requests,
  settlements
} from '../src/ownership/ownership.schema.ts';
import { OwnershipService } from '../src/ownership/ownership.service.ts';
import type { ParcelChoice } from '../src/ownership/ownership.types.ts';
import * as numbers from '../src/ownership/request-number.ts';
import { ReviewError, ReviewService } from '../src/ownership/review.service.ts';
import { SettlementId } from '../src/ownership/settlement-id.ts';
import type { DatabaseTransaction } from '../src/storage.types.ts';
import { storageEnv } from './storage-env.ts';

const requestNumber = (result: OwnershipResults['results'][number]) => {
  if (result.outcome === 'unavailable') {
    throw new Error('Ожидался номер заявки');
  }
  return result.number;
};

describe.runIf(process.env.RUN_STORAGE_TESTS === '1')('Заявки в PostgreSQL', () => {
  let api: Pool;
  let migrator: Pool;
  let db: NodePgDatabase;
  let service: OwnershipService;
  const ids: string[] = [];
  const settlementId = randomUUIDv7();
  const name = `Ясный ${settlementId}`;
  const compound = parcels.find((parcel) => parcel.parts.length > 1);
  if (!compound) {
    throw new Error('Нужна составная позиция');
  }
  const parts = compound.parts.map(({ cadastralNumber }) => ({
    code: compound.code,
    cadastralNumber
  }));
  const [first, second] = parts;

  beforeAll(() => {
    const config = apiDatabaseConfig('local', storageEnv())();
    const docker = parseEnv(readFileSync('docker/.env', 'utf8'));
    api = new Pool(config);
    migrator = new Pool({ ...config, user: 'migrator', password: docker.MIGRATOR_PASSWORD });
    db = drizzle(migrator);
    service = new OwnershipService(new AccountsRepository(drizzle(api)));
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    try {
      if (ids.length) {
        await db.delete(accounts).where(inArray(accounts.id, ids));
        await db.delete(settlements).where(eq(settlements.id, settlementId));
      }
    } finally {
      await Promise.all([api?.end(), migrator?.end()]);
    }
  });

  const register = async (): Promise<Account> => {
    const [account] = await db
      .insert(accounts)
      .values({ yandexId: randomUUIDv7() })
      .returning({ id: accounts.id, version: accounts.version });
    ids.push(account.id);
    return account;
  };

  const submitFirst = async (account: Account) => {
    const { results } = await service.submit(account, { parcels: [first] });
    expect(results[0].outcome).toBe('created');
    return requestNumber(results[0]);
  };

  const decide = (number: string, status: 'confirmed' | 'rejected' | 'revoked') =>
    db
      .update(requests)
      .set({ status, decidedAt: sql`now()` })
      .where(eq(requests.number, number));

  // Откатываем общие для всех аккаунтов изменения и вложенные операции сервиса.
  const withRollback = async (
    run: (tx: DatabaseTransaction, scoped: OwnershipService) => Promise<void>
  ) => {
    const rollback = new Error('rollback');
    await expect(
      db.transaction(async (tx) => {
        await run(tx, new OwnershipService(new AccountsRepository(tx)));
        throw rollback;
      })
    ).rejects.toBe(rollback);
  };

  describe('Проверка владельцем сайта', () => {
    let review: ReviewService;
    let admin: Account;

    beforeAll(async () => {
      review = new ReviewService(db);
      admin = await register();
    });

    test('совладелец и сосед под тем же кодом, пересмотр, отвязка', async () => {
      const owner = await register();
      const other = await register();
      const binding = await submitFirst(other);
      const neighbor = await service.submit(other, { parcels: [second] });
      await decide(binding, 'confirmed');
      const neighborNumber = requestNumber(neighbor.results[0]);
      await decide(neighborNumber, 'confirmed');
      const number = await submitFirst(owner);
      const pending = await review.inspect(number, admin.id);
      expect(pending.related).toContain(binding);
      expect(pending.related).not.toContain(neighborNumber);
      await review.decide(pending, 'reject', admin.id, 'Не удалось проверить');
      await expect(review.decide(pending, 'approve', admin.id, 'Старая карточка')).rejects.toThrow(
        ReviewError
      );
      const rejected = await review.inspect(number, admin.id);
      await review.decide(rejected, 'approve', admin.id, '  Проверил лично  ');
      const approved = await review.inspect(number, admin.id);
      expect(approved.bindingCount).toBe(1);
      await expect(review.decide(approved, 'reject', admin.id, 'Отзыв')).rejects.toThrow(
        ReviewError
      );
      expect((await service.list(owner)).requests[0].status).toBe('confirmed');
      expect(await service.close(owner, number, 'unlink')).toBe(true);
      const closed = await review.inspect(number, admin.id);
      expect(closed.closedAt).toBeInstanceOf(Date);
      expect(
        closed.decisions.map(({ action, reason, adminId }) => [
          action,
          reason,
          adminId === admin.id
        ])
      ).toMatchInlineSnapshot(`
          [
            [
              "reject",
              "Не удалось проверить",
              true,
            ],
            [
              "reconsider",
              "Проверил лично",
              true,
            ],
          ]
        `);
      expect((await review.inspect(binding, admin.id)).bindingCount).toBe(2);
    });

    test('самостоятельная отмена во время диалога исключает решение', async () => {
      const owner = await register();
      const number = await submitFirst(owner);
      const pending = await review.inspect(number, admin.id);
      await service.close(owner, number, 'cancel');
      await expect(review.decide(pending, 'approve', admin.id, 'Проверил')).rejects.toThrow(
        ReviewError
      );
      expect((await review.inspect(number, admin.id)).decisions).toEqual([]);
    });

    test('решение своей заявки не ждёт блокировку аккаунта при отмене из кабинета', async () => {
      const owner = await register();
      const number = await submitFirst(owner);
      const pending = await review.inspect(number, owner.id);
      const web = new AccountsRepository(drizzle(api));
      await web.transaction(async (tx) => {
        expect(await web.lockCurrent(tx, owner.id, owner.version, 'active')).toBe(true);
        // Между проверкой аккаунта и отменой CLI успевает занять заявку и записать решение.
        await db.transaction(async (cli) => {
          await cli.execute(sql`set local lock_timeout = '250ms'`);
          await new ReviewService(cli).decide(pending, 'approve', owner.id, 'Проверил');
        });
        expect(await new OwnershipRepository(tx, owner.id).close(number, 'pending')).toBe(false);
      });
      expect((await review.inspect(number, owner.id)).status).toBe('confirmed');
    });

    test('решения по посёлку во время удаления не меняют его срок, журнал удаляется каскадно', async () => {
      const owner = await register();
      const { results } = await service.submit(owner, { settlements: [SettlementId.River] });
      const number = requestNumber(results[0]);
      const pending = await review.inspect(number, admin.id);
      expect(pending.related).toEqual([]);
      await withRollback(async (tx) => {
        const scoped = new ReviewService(tx);
        const [before] = await tx
          .update(accounts)
          .set({ deletionRequestedAt: sql`now() - interval '25 hours'` })
          .where(eq(accounts.id, owner.id))
          .returning({ at: accounts.deletionRequestedAt });
        await scoped.decide(pending, 'approve', admin.id, 'Проверил');
        const [after] = await tx
          .select({ at: accounts.deletionRequestedAt })
          .from(accounts)
          .where(eq(accounts.id, owner.id));
        expect(after).toEqual(before);
        expect((await scoped.inspect(number, admin.id)).status).toBe('confirmed');
        await tx.execute(sql`select * from app.cleanup()`);
        await expect(scoped.inspect(number, admin.id)).rejects.toThrow(ReviewError);
        expect(
          await tx
            .select()
            .from(ownershipDecisions)
            .where(eq(ownershipDecisions.requestId, pending.id))
        ).toHaveLength(0);
      });
    });

    test('после 720 часов пересмотр закрыт ещё до очистки', async () => {
      const number = await submitFirst(await register());
      await decide(number, 'revoked');
      const recent = await review.inspect(number, admin.id);
      expect(recent.canReconsider).toBe(true);
      await db
        .update(requests)
        .set({ decidedAt: sql`now() - interval '720 hours'` })
        .where(eq(requests.number, number));
      const expired = await review.inspect(number, admin.id);
      expect(expired.canReconsider).toBe(false);
      // Диалог начат, когда пересмотр ещё был разрешён. При записи важны часы PostgreSQL.
      await expect(
        review.decide({ ...expired, canReconsider: true }, 'approve', admin.id, 'Поздно')
      ).rejects.toThrow('Срок пересмотра истёк');
      expect((await review.inspect(number, admin.id)).decisions).toEqual([]);
    });

    test('переименование позиции сохраняет участок, пропавший номер запрещает одобрение', async () => {
      const number = await submitFirst(await register());
      await db.update(requests).set({ code: 'SHF-Z9999' }).where(eq(requests.number, number));
      const pending = await review.inspect(number, admin.id);
      expect(pending.currentCode).toBe(first.code);
      await db
        .update(requests)
        .set({ cadastralNumber: '00:00:0000000:0' })
        .where(eq(requests.number, number));
      await expect(review.decide(pending, 'approve', admin.id, 'Проверил')).rejects.toThrow(
        ReviewError
      );
      const missing = await review.inspect(number, admin.id);
      await expect(review.decide(missing, 'approve', admin.id, 'Проверил')).rejects.toThrow(
        ReviewError
      );
      await review.decide(missing, 'reject', admin.id, 'Участок не найден');
      await db
        .update(requests)
        .set({ cadastralNumber: first.cadastralNumber })
        .where(eq(requests.number, number));
      const renamed = await review.inspect(number, admin.id);
      await review.decide(renamed, 'approve', admin.id, 'Проверил новый код');
      expect((await review.inspect(number, admin.id)).status).toBe('confirmed');
    });

    test('ошибка добавления обоснования откатывает статус, при гонке проходит одно решение', async () => {
      const number = await submitFirst(admin);
      const pending = await review.inspect(number, admin.id);
      await expect(review.decide(pending, 'approve', admin.id, ' \t ')).rejects.toThrow(
        ReviewError
      );
      await expect(review.decide(pending, 'approve', randomUUIDv7(), 'Проверил')).rejects.toThrow(
        ReviewError
      );
      // PostgreSQL не принимает нулевой байт в text. Ошибка возникает после смены статуса.
      await expect(review.decide(pending, 'approve', admin.id, 'ошибка\0')).rejects.toThrow();
      expect((await review.inspect(number, admin.id)).status).toBe('pending');
      const attempts = await Promise.allSettled([
        review.decide(pending, 'reject', admin.id, 'Отказ'),
        review.decide(pending, 'approve', admin.id, 'Проверил')
      ]);
      expect(attempts.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      expect((await review.inspect(number, admin.id)).decisions).toHaveLength(1);
    });
  });

  test('повтор по алиасу, неверная пара и другой участок в одной отправке', async () => {
    const account = await register();
    const single = parcels.find((p) => p.parts.length === 1 && p.aliases.length);
    if (!single) {
      throw new Error('Нужна одиночная позиция с алиасом');
    }
    const aliasCode = single.aliases[0];
    const choice: ParcelChoice | undefined = (await service.parcel(account, aliasCode)).parcel;
    if (!choice?.version) {
      throw new Error('Нет версии одиночной позиции');
    }
    const primary = { code: single.code, version: choice.version };
    const alias = { code: aliasCode, version: choice.version };
    const wrong = { code: first.code, cadastralNumber: single.parts[0].cadastralNumber };
    const { results } = await service.submit(account, { parcels: [alias, wrong, first, primary] });
    const number = requestNumber(results[0]);
    expect(results.map((r) => r.outcome)).toEqual([
      'created',
      'unavailable',
      'created',
      'existing'
    ]);
    expect(requestNumber(results[3])).toBe(number);
    const list = await service.list(account);
    expect(list.exhaustedCodes).toEqual([single.code]);
    expect(list.requests.map((r) => r.target)).toEqual([{ code: single.code }, first]);
    const [saved] = await db.select().from(requests).where(eq(requests.number, number));
    expect(saved.code).toBe(single.code);
    expect(saved.cadastralNumber).toBe(single.parts[0].cadastralNumber);
    expect((await service.submit(account, { parcels: [alias] })).results).toEqual([
      { outcome: 'existing', number }
    ]);
  });

  test('флаг активности Шелково не влияет на проверку кода, список и подачу', async () => {
    const account = await register();
    const { results } = await service.submit(account, { parcels: parts });
    await decide(requestNumber(results[0]), 'confirmed');
    const before = await service.list(account);
    expect(before.exhaustedCodes).toEqual([compound.code]);
    await withRollback(async (tx, scoped) => {
      await tx
        .update(settlements)
        .set({ isActive: false })
        .where(eq(settlements.id, SettlementId.Shelkovo));
      expect(await scoped.parcel(account, compound.code)).toEqual({ parcel: compound });
      expect(await scoped.list(account)).toEqual(before);
      expect(await scoped.close(account, requestNumber(results[1]), 'cancel')).toBe(true);
      expect((await scoped.submit(account, { parcels: [second] })).results).toEqual([
        { outcome: 'created', number: expect.any(String) }
      ]);
    });
  });

  test('совместные отправки пересекаются по одному участку составной позиции', async () => {
    const account = await register();
    const [a, b] = await Promise.all([
      service.submit(account, { parcels: [first] }),
      service.submit(account, { parcels: [first, second] })
    ]);
    expect([a.results[0].outcome, b.results[0].outcome].sort()).toEqual(['created', 'existing']);
    expect(requestNumber(a.results[0])).toBe(requestNumber(b.results[0]));
    expect(b.results[1].outcome).toBe('created');
    expect((await service.list(account)).requests).toHaveLength(2);
  });

  test('конфликт номера при второй вставке не отменяет первую', async () => {
    const account = await register();
    const duplicate = numbers.generateNumber();
    vi.spyOn(numbers, 'generateNumber')
      .mockReturnValueOnce(duplicate)
      .mockReturnValueOnce(duplicate);
    const { results } = await service.submit(account, { parcels: [first, second] });
    expect(results.map((r) => r.outcome)).toEqual(['created', 'created']);
    expect(requestNumber(results[0])).toBe(duplicate);
    expect(requestNumber(results[1])).not.toBe(duplicate);
    expect((await service.list(account)).requests.map((r) => r.number)).toEqual(
      results.map(requestNumber)
    );
  });

  test('не записывает неверный номер и несовместимые с посёлком данные участка', async () => {
    const account = await register();
    vi.spyOn(numbers, 'generateNumber').mockReturnValueOnce('000000');
    await expect(service.submit(account, { parcels: [first] })).rejects.toThrow(ZodError);
    await drizzle(api).transaction(async (tx) => {
      const repo = new OwnershipRepository(tx, account.id);
      await expect(repo.create({ settlementId: SettlementId.Shelkovo })).rejects.toThrow(ZodError);
      await expect(
        repo.create({ settlementId: SettlementId.River, parcel: first })
      ).rejects.toThrow(ZodError);
    });
    expect(await db.select().from(requests).where(eq(requests.accountId, account.id))).toHaveLength(
      0
    );
  });

  test('несогласованное решение блокирует чтение, повтор и отвязку без изменения записи', async () => {
    const account = await register();
    const number = await submitFirst(account);
    await db.update(requests).set({ status: 'confirmed' }).where(eq(requests.number, number));
    await expect(service.list(account)).rejects.toThrow(ZodError);
    await expect(service.submit(account, { parcels: [first] })).rejects.toThrow(ZodError);
    await expect(service.close(account, number, 'unlink')).rejects.toThrow(ZodError);
    const [saved] = await db.select().from(requests).where(eq(requests.number, number));
    expect(saved.closedAt).toBeNull();
  });

  test('ошибка уникальности участка на второй вставке откатывает всю отправку', async () => {
    const account = await register();
    const existing = await submitFirst(account);
    // Имитируем пропущенную при чтении заявку, чтобы повтор дошёл до уникального индекса.
    vi.spyOn(OwnershipRepository.prototype, 'visible').mockResolvedValueOnce([]);
    await expect(service.submit(account, { parcels: [second, first] })).rejects.toMatchObject({
      cause: { code: '23505', constraint: 'idx_ownership_requests_active_parcel' }
    });
    expect((await service.list(account)).requests.map((r) => r.number)).toEqual([existing]);
  });

  test('после отключения посёлок остаётся только в прежней привязке', async () => {
    const account = await register();
    await db.insert(settlements).values({ id: settlementId, name });
    const list = (await service.list(account)).settlements;
    expect(list).toContainEqual({ id: settlementId, name });
    expect(list.map((s) => s.id)).not.toContain(SettlementId.Shelkovo);
    expect(list).toEqual(list.toSorted((a, b) => a.name.localeCompare(b.name, 'ru')));
    const { results } = await service.submit(account, {
      settlements: [settlementId, SettlementId.Shelkovo, randomUUIDv7(), settlementId]
    });
    const number = requestNumber(results[0]);
    expect(results.map((r) => r.outcome)).toEqual([
      'created',
      'unavailable',
      'unavailable',
      'existing'
    ]);
    expect(requestNumber(results[3])).toBe(number);
    await decide(number, 'confirmed');
    await db.update(settlements).set({ isActive: false }).where(eq(settlements.id, settlementId));
    const current = await service.list(account);
    expect(current.settlements.map((s) => s.id)).not.toContain(settlementId);
    expect(current.requests).toEqual([
      { number, status: 'confirmed', target: { settlementId, name } }
    ]);
    const other = await register();
    expect((await service.submit(other, { settlements: [settlementId] })).results).toEqual([
      { outcome: 'unavailable' }
    ]);
    expect((await service.list(other)).requests).toEqual([]);
  });

  test('исчезнувший номер не мешает новой заявке на тот же код и допускает отвязку', async () => {
    const account = await register();
    const old = await submitFirst(account);
    await decide(old, 'confirmed');
    await db
      .update(requests)
      .set({ cadastralNumber: '00:00:0000000:0' })
      .where(eq(requests.number, old));
    const current = await submitFirst(account);
    const list = await service.list(account);
    expect(list.exhaustedCodes).toEqual([]);
    expect(list.requests.map((r) => r.target)).toEqual([
      { code: first.code, missing: true },
      first
    ]);
    expect(await service.close(account, old, 'unlink')).toBe(true);
    expect((await service.list(account)).requests.map((r) => r.number)).toEqual([current]);
  });

  test.each([
    ['rejected', 720],
    ['revoked', 720],
    ['rejected', 721],
    ['revoked', 721]
  ] as const)(
    '%s: через %i ч повтор открывается только после очистки, история остаётся',
    async (status, hours) => {
      const account = await register();
      const number = await submitFirst(account);
      await withRollback(async (tx, scoped) => {
        const setDecision = (decidedAt: SQL) =>
          tx
            .update(requests)
            .set({ status, decidedAt })
            .where(eq(requests.number, number))
            .returning({ decidedAt: requests.decidedAt });
        const submit = async () => (await scoped.submit(account, { parcels: [first] })).results;
        await setDecision(sql`now() - interval '720 hours' + interval '1 microsecond'`);
        await tx.execute(sql`select * from app.cleanup()`);
        expect(await submit()).toEqual([{ outcome: 'existing', number }]);

        const [decision] = await setDecision(sql`now() - ${hours} * interval '1 hour'`);
        expect((await scoped.list(account)).requests).toEqual([
          { number, status, decidedAt: decision.decidedAt?.toISOString(), target: first }
        ]);
        expect(await submit()).toEqual([{ outcome: 'existing', number }]);
        const rest = parts.slice(1);
        await scoped.submit(account, { parcels: rest });
        expect((await scoped.list(account)).exhaustedCodes).toEqual([compound.code]);

        await tx.execute(sql`select * from app.cleanup()`);
        const cleaned = await scoped.list(account);
        expect(cleaned.exhaustedCodes).toEqual([]);
        expect(cleaned.requests.map((r) => r.target)).toEqual(rest);
        const [current] = await submit();
        expect(current.outcome).toBe('created');
        expect(requestNumber(current)).not.toBe(number);
        const [history] = await tx.select().from(requests).where(eq(requests.number, number));
        expect(history).toMatchObject({
          status,
          decidedAt: decision.decidedAt,
          closedAt: null,
          expiredAt: expect.any(Date)
        });
      });
    }
  );

  test.each(['rejected', 'revoked'] as const)(
    'пересмотр %s сохраняет привязку при очистке и запоздалой отмене',
    async (status) => {
      const account = await register();
      const number = await submitFirst(account);
      await decide(number, status);
      await decide(number, 'confirmed');
      await withRollback(async (tx, scoped) => {
        await tx
          .update(requests)
          .set({ decidedAt: sql`now() - interval '721 hours'` })
          .where(eq(requests.number, number));
        await tx.execute(sql`select * from app.cleanup()`);
        expect((await scoped.list(account)).requests).toEqual([
          { number, status: 'confirmed', target: first }
        ]);
      });
      expect(await service.close(account, number, 'cancel')).toBe(false);
      expect((await service.list(account)).requests).toEqual([
        { number, status: 'confirmed', target: first }
      ]);
      expect(await service.close(account, number, 'unlink')).toBe(true);
      expect((await service.list(account)).requests).toEqual([]);
      expect(await submitFirst(account)).not.toBe(number);
    }
  );

  test('отмена доступна только владельцу и не затрагивает повторную заявку', async () => {
    const account = await register();
    const number = await submitFirst(account);
    expect(await service.close(await register(), number, 'cancel')).toBe(false);
    expect(await service.close(account, number, 'unlink')).toBe(false);
    expect(await service.close(account, number, 'cancel')).toBe(true);
    const current = await submitFirst(account);
    expect(current).not.toBe(number);
    expect(await service.close(account, number, 'cancel')).toBe(false);
    expect((await service.list(account)).requests.map((r) => r.number)).toEqual([current]);
    const [closed] = await db.select().from(requests).where(eq(requests.number, number));
    expect(closed).toMatchObject({ status: 'pending', closedAt: expect.any(Date) });
  });

  test('все операции повторно проверяют версию и запрос удаления в базе', async () => {
    const account = await register();
    const number = await submitFirst(account);
    const forbidden = async (caller: Account) => {
      await expect(service.list(caller)).rejects.toThrow(ForbiddenException);
      await expect(service.parcel(caller, first.code)).rejects.toThrow(ForbiddenException);
      await expect(service.submit(caller, { parcels: [second] })).rejects.toThrow(
        ForbiddenException
      );
      await expect(service.close(caller, number, 'cancel')).rejects.toThrow(ForbiddenException);
    };
    await forbidden({ ...account, version: account.version + 1 });
    await db
      .update(accounts)
      .set({ deletionRequestedAt: sql`clock_timestamp()` })
      .where(eq(accounts.id, account.id));
    await forbidden(account);
  });
});
