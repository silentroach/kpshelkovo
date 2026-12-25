import { and, eq, isNull, sql } from 'drizzle-orm';

import type { DatabaseTransaction } from '../storage.types.ts';
import { ownershipRequests as requests, settlements } from './ownership.schema.ts';
import type { RequestTarget } from './ownership.types.ts';
import { generateNumber } from './request-number.ts';
import { requestData, requestRow } from './request-validation.ts';

const fields = {
  number: requests.number,
  settlementId: requests.settlementId,
  code: requests.code,
  cadastralNumber: requests.cadastralNumber,
  status: requests.status,
  decidedAt: requests.decidedAt,
  closedAt: requests.closedAt,
  expiredAt: requests.expiredAt
};

const visible = (accountId: string) =>
  and(eq(requests.accountId, accountId), isNull(requests.closedAt), isNull(requests.expiredAt));

export class OwnershipRepository {
  public constructor(
    private readonly tx: DatabaseTransaction,
    private readonly accountId: string
  ) {}

  public activeSettlements() {
    return this.tx
      .select({ id: settlements.id, name: settlements.name })
      .from(settlements)
      .where(eq(settlements.isActive, true));
  }

  public async visible() {
    const rows = await this.tx
      .select({ ...fields, name: settlements.name })
      .from(requests)
      .innerJoin(settlements, eq(settlements.id, requests.settlementId))
      .where(visible(this.accountId))
      .orderBy(requests.createdAt, requests.id);
    return rows.map((row) => ({ ...requestRow.parse(row), name: row.name }));
  }

  public async create({ settlementId, parcel }: RequestTarget): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const data = requestData.parse({
        number: generateNumber(),
        settlementId,
        code: parcel?.code ?? null,
        cadastralNumber: parcel?.cadastralNumber ?? null
      });
      // У api есть права INSERT только на эти пять столбцов, без явных DEFAULT.
      const result = await this.tx.execute(sql`
        insert into
          ${requests} (
            number,
            account_id,
            settlement_id,
            code,
            cadastral_number
          )
        values
          (
            ${data.number},
            ${this.accountId},
            ${data.settlementId},
            ${data.code},
            ${data.cadastralNumber}
          )
        on conflict (number) do nothing
        returning
          number
      `);
      if (result.rows.length) {
        return data.number;
      }
    }
    throw new Error('Не удалось выделить номер заявки');
  }

  public async close(number: string, status: 'pending' | 'confirmed'): Promise<boolean> {
    const [closed] = await this.tx
      .update(requests)
      .set({ closedAt: sql`clock_timestamp()` })
      .where(and(visible(this.accountId), eq(requests.number, number), eq(requests.status, status)))
      .returning(fields);
    if (!closed) {
      return false;
    }
    requestRow.parse(closed);
    return true;
  }
}
