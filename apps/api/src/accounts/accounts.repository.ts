import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { DatabaseTransaction } from '../storage.types.ts';
import { accounts, securityEvents } from './accounts.schema.ts';
import type { Account, AccountClient, AccountRow, YandexProfile } from './accounts.types.ts';

const toAccount = (row: AccountRow): Account => ({
  id: row.id,
  version: row.version,
  deletionRequestedAt: row.deletionRequestedAt ? new Date(row.deletionRequestedAt) : undefined,
  firstName: row.firstName ?? undefined,
  lastName: row.lastName ?? undefined,
  email: row.email ?? undefined,
  avatarId: row.avatarId ?? undefined
});

const current = (id: string, version: number) =>
  and(eq(accounts.id, id), eq(accounts.version, version));

@Injectable()
export class AccountsRepository {
  public constructor(@Inject(NodePgDatabase) private readonly db: NodePgDatabase) {}

  public transaction<T>(run: (tx: DatabaseTransaction) => Promise<T>) {
    return this.db.transaction(run);
  }

  public async upsertProfile(tx: DatabaseTransaction, profile: YandexProfile) {
    // PostgreSQL 18: OLD отсутствует только при вставке, в том числе при гонке входов.
    const result = await tx.execute<AccountRow & { readonly created: boolean }>(sql`
      insert into
        ${accounts} as a (
          yandex_id,
          first_name,
          last_name,
          email,
          avatar_id
        )
      values
        (
          ${profile.yandexId},
          ${profile.firstName ?? null},
          ${profile.lastName ?? null},
          ${profile.email ?? null},
          ${profile.avatarId ?? null}
        )
      on conflict (yandex_id) do update
      set
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        email = coalesce(excluded.email, a.email),
        avatar_id = excluded.avatar_id,
        last_login_at = clock_timestamp()
      returning
        id,
        version,
        deletion_requested_at as "deletionRequestedAt",
        first_name as "firstName",
        last_name as "lastName",
        email,
        avatar_id as "avatarId",
        old.id is null as created
    `);
    const [row] = result.rows;
    return { account: toAccount(row), created: row.created };
  }

  public async find(id: string, version: number) {
    const [row] = await this.db.select().from(accounts).where(current(id, version));
    return row ? toAccount(row) : undefined;
  }

  public async lockCurrent(
    tx: DatabaseTransaction,
    id: string,
    version: number,
    scope: 'all' | 'active' = 'all'
  ) {
    const [row] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          current(id, version),
          scope === 'active' ? isNull(accounts.deletionRequestedAt) : undefined
        )
      )
      // Сериализуем изменения аккаунта, не блокируя проверку внешнего ключа автора решения.
      .for('no key update');
    return Boolean(row);
  }

  public async incrementVersion(tx: DatabaseTransaction, id: string) {
    await tx
      .update(accounts)
      .set({ version: sql`${accounts.version} + 1` })
      .where(eq(accounts.id, id));
  }

  public async logSecurityEvent(
    tx: DatabaseTransaction,
    id: string,
    client: AccountClient,
    kind: typeof securityEvents.$inferInsert.kind
  ) {
    // Роль api может вставлять только перечисленные столбцы, даже для DEFAULT нужны права.
    await tx.execute(sql`
      insert into
        ${securityEvents} (account_id, kind, ip, user_agent)
      values
        (${id}, ${kind}, ${client.ip}, ${client.userAgent ?? null})
    `);
  }

  public async verifyIdentity(tx: DatabaseTransaction, account: Account, yandexId: string) {
    const [row] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          current(account.id, account.version),
          eq(accounts.yandexId, yandexId),
          isNull(accounts.deletionRequestedAt)
        )
      )
      .for('update');
    return !!row;
  }

  public async changeDeletion(tx: DatabaseTransaction, account: Account, cancel: boolean) {
    const [row] = await tx
      .update(accounts)
      .set({
        deletionRequestedAt: cancel ? null : sql`clock_timestamp()`,
        version: sql`${accounts.version} + 1`
      })
      .where(
        and(
          current(account.id, account.version),
          cancel ? isNotNull(accounts.deletionRequestedAt) : isNull(accounts.deletionRequestedAt)
        )
      )
      .returning({ version: accounts.version });
    return row?.version;
  }
}
