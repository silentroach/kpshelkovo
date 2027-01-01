import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, isNull, ne, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { accounts } from '../accounts/accounts.schema.ts';
import parcels from '../generated/parcels.json' with { type: 'json' };
import type { DatabaseTransaction } from '../storage.types.ts';
import {
  ownershipDecisions as decisions,
  ownershipRequests as requests,
  settlements
} from './ownership.schema.ts';
import { ParcelRegistry } from './parcel-registry.ts';
import { requestRow } from './request-validation.ts';
import type { DecisionCommand, RequestReview } from './review.types.ts';

const registry = new ParcelRegistry(parcels);
const active = and(eq(requests.status, 'confirmed'), isNull(requests.closedAt));
const withinDeadline = sql<boolean>`${requests.decidedAt} > clock_timestamp() - interval '720 hours'`;

// Только ошибки с заранее заданным текстом можно показать в терминале.
export class ReviewError extends Error {}

export function checkDecision(review: RequestReview, command: DecisionCommand): void {
  if (review.closedAt || review.expiredAt) {
    throw new ReviewError('Заявка закрыта.');
  }
  if (review.status !== 'pending' && (command !== 'approve' || !review.canReconsider)) {
    throw new ReviewError('В текущем состоянии заявки это действие недоступно.');
  }
  if (command === 'approve' && review.cadastralNumber && !review.currentCode) {
    throw new ReviewError('В реестре нет участка с этим кадастровым номером.');
  }
}

async function checkAdmin(db: NodePgDatabase, adminId: string): Promise<void> {
  const [admin] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, adminId), isNull(accounts.deletionRequestedAt)));
  if (!admin) {
    throw new ReviewError('Проверьте аккаунт администратора.');
  }
}

async function readReview(tx: DatabaseTransaction, number: string): Promise<RequestReview> {
  const [row] = await tx
    .select({
      request: requests,
      firstName: accounts.firstName,
      lastName: accounts.lastName,
      email: accounts.email,
      registeredAt: accounts.registeredAt,
      settlement: settlements.name,
      withinDeadline
    })
    .from(requests)
    .innerJoin(accounts, eq(accounts.id, requests.accountId))
    .innerJoin(settlements, eq(settlements.id, requests.settlementId))
    .where(eq(requests.number, number));
  if (!row) {
    throw new ReviewError('Заявка не найдена.');
  }
  const { id, accountId, createdAt } = row.request;
  const { code, cadastralNumber, status, closedAt, expiredAt, decidedAt } = requestRow.parse(
    row.request
  );
  const target = code && cadastralNumber ? registry.target(code, cadastralNumber) : undefined;
  const [bindings] = await tx
    .select({ total: count() })
    .from(requests)
    .where(and(active, eq(requests.accountId, accountId)));
  const related = cadastralNumber
    ? await tx
        .select({ number: requests.number })
        .from(requests)
        .where(
          and(
            active,
            eq(requests.cadastralNumber, cadastralNumber),
            ne(requests.accountId, accountId)
          )
        )
        .orderBy(requests.number)
    : [];
  const history = await tx
    .select()
    .from(decisions)
    .where(eq(decisions.requestId, id))
    .orderBy(decisions.decidedAt, decisions.id);
  return {
    id,
    number,
    accountId,
    firstName: row.firstName ?? undefined,
    lastName: row.lastName ?? undefined,
    email: row.email ?? undefined,
    registeredAt: row.registeredAt,
    createdAt,
    settlementId: row.request.settlementId,
    settlement: row.settlement,
    code: code ?? undefined,
    currentCode: target?.missing ? undefined : target?.code,
    cadastralNumber: cadastralNumber ?? undefined,
    bindingCount: bindings.total,
    related: related.map((binding) => binding.number),
    status,
    decidedAt: decidedAt ?? undefined,
    closedAt: closedAt ?? undefined,
    expiredAt: expiredAt ?? undefined,
    canReconsider:
      (status === 'rejected' || status === 'revoked') && !expiredAt && row.withinDeadline,
    decisions: history
  };
}

@Injectable()
export class ReviewService {
  public constructor(@Inject(NodePgDatabase) private readonly db: NodePgDatabase) {}

  public inspect(number: string, adminId: string): Promise<RequestReview> {
    return this.db.transaction(
      async (tx) => {
        await checkAdmin(tx, adminId);
        return readReview(tx, number);
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  }

  public async decide(
    review: RequestReview,
    command: DecisionCommand,
    adminId: string,
    reason: string
  ): Promise<void> {
    const explanation = reason.trim();
    if (!explanation) {
      throw new ReviewError('Нужно указать обоснование.');
    }
    checkDecision(review, command);
    await this.db.transaction(async (tx) => {
      // Берём блокировку только после диалога. Срок проверяем уже после ожидания.
      const [current] = await tx
        .select()
        .from(requests)
        .where(eq(requests.id, review.id))
        .for('update');
      if (
        !current ||
        current.closedAt ||
        current.expiredAt ||
        current.number !== review.number ||
        current.status !== review.status ||
        current.decidedAt?.getTime() !== review.decidedAt?.getTime() ||
        current.accountId !== review.accountId ||
        current.settlementId !== review.settlementId ||
        (current.cadastralNumber ?? undefined) !== review.cadastralNumber ||
        (current.code ?? undefined) !== review.code
      ) {
        throw new ReviewError('Заявка изменилась. Проверьте её заново.');
      }
      await checkAdmin(tx, adminId);
      const reconsider = current.status !== 'pending';
      const [saved] = await tx
        .update(requests)
        .set({
          status: command === 'approve' ? 'confirmed' : 'rejected',
          decidedAt: sql`clock_timestamp()`
        })
        .where(and(eq(requests.id, review.id), reconsider ? withinDeadline : undefined))
        .returning({ at: sql<string>`${requests.decidedAt}::text` });
      if (!saved) {
        throw new ReviewError('Срок пересмотра истёк.');
      }
      // Сохраняем точное время PostgreSQL без округления до миллисекунд в JS.
      await tx.execute(sql`
        insert into
          ${decisions} (request_id, admin_id, action, reason, decided_at)
        values
          (${review.id}, ${adminId}, ${reconsider ? 'reconsider' : command}, ${explanation}, ${saved.at})
      `);
    });
  }
}
