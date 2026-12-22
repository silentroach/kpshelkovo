import { Inject, Injectable } from '@nestjs/common';
import { and, eq, lte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { Storage } from '../storage.types.ts';
import { storageToken } from '../storage/storage.module.ts';
import { accounts, securityEvents, userAgentLimit } from './accounts.schema.ts';
import type { Account, AccountClient, AccountRow, YandexProfile } from './accounts.types.ts';

const record = (
  db: NodePgDatabase,
  id: string,
  client: AccountClient,
  kind: typeof securityEvents.$inferInsert.kind
) => {
  const agent = client.userAgent?.replace(/\p{Cc}/gu, '').trim();
  const userAgent = agent ? Array.from(agent).slice(0, userAgentLimit).join('') : null;
  // Роль api может вставлять только перечисленные столбцы, даже для DEFAULT нужны права.
  return db.execute(sql`
    insert into
      ${securityEvents} (account_id, kind, ip, user_agent)
    values
      (${id}, ${kind}, ${client.ip}, ${userAgent})
  `);
};

export const deleteExpiredEvents = (db: NodePgDatabase) =>
  db
    .delete(securityEvents)
    .where(lte(securityEvents.occurredAt, sql`now() - interval '2160 hours'`));

const toAccount = (row: AccountRow): Account => ({
  id: row.id,
  version: row.version,
  firstName: row.firstName ?? undefined,
  lastName: row.lastName ?? undefined,
  email: row.email ?? undefined,
  avatarId: row.avatarId ?? undefined
});

const current = (id: string, version: number) =>
  and(eq(accounts.id, id), eq(accounts.version, version));

@Injectable()
export class AccountsService {
  constructor(@Inject(storageToken) private readonly storage: Pick<Storage, 'db'>) {}

  async login<T>(
    profile: YandexProfile,
    client: AccountClient,
    issue: (account: Account) => Promise<T>
  ) {
    return this.storage.db.transaction(async (tx) => {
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
          first_name as "firstName",
          last_name as "lastName",
          email,
          avatar_id as "avatarId",
          old.id is null as created
      `);
      const [row] = result.rows;
      const { id, created } = row;
      if (created) await record(tx, id, client, 'created');
      await record(tx, id, client, 'login');
      const issued = await issue(toAccount(row));
      return { created, issued };
    });
  }

  async find(id: string, version: number) {
    const [row] = await this.storage.db.select().from(accounts).where(current(id, version));
    return row ? toAccount(row) : undefined;
  }

  async logout(
    id: string,
    version: number,
    client: AccountClient,
    all: boolean,
    revoke: () => Promise<boolean>
  ) {
    return this.storage.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(current(id, version))
        .for('update');
      if (!row) return false;
      if (all) {
        await tx
          .update(accounts)
          .set({ version: version + 1 })
          .where(eq(accounts.id, id));
      } else if (!(await revoke())) {
        return false;
      }
      await record(tx, id, client, all ? 'logout_all' : 'logout');
      return true;
    });
  }
}
