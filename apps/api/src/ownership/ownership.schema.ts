import { sql } from 'drizzle-orm';
import { boolean, index, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { accounts, app } from '../accounts/accounts.schema.ts';

export const settlements = app.table('settlements', {
  id: uuid()
    .default(sql`uuidv7()`)
    .primaryKey(),
  name: text().notNull().unique(),
  isActive: boolean('is_active').notNull().default(true)
});

export const ownershipRequestStatus = app.enum('ownership_request_status', [
  'pending',
  'confirmed',
  'rejected',
  'revoked'
]);

const active = sql`closed_at is null and status in ('pending', 'confirmed')`;

export const ownershipRequests = app.table(
  'ownership_requests',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .primaryKey(),
    number: text().notNull().unique(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    settlementId: uuid('settlement_id')
      .notNull()
      .references(() => settlements.id),
    code: text(),
    cadastralNumber: text('cadastral_number'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    status: ownershipRequestStatus().notNull().default('pending'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true })
  },
  (requests) => [
    index('idx_ownership_requests_account_id').on(requests.accountId),
    index('idx_ownership_requests_expiry')
      .on(requests.decidedAt)
      .where(sql`closed_at is null and expired_at is null and status in ('rejected', 'revoked')`),
    uniqueIndex('idx_ownership_requests_active_parcel')
      .on(requests.accountId, requests.cadastralNumber)
      .where(sql`${active} and cadastral_number is not null`),
    uniqueIndex('idx_ownership_requests_active_settlement')
      .on(requests.accountId, requests.settlementId)
      .where(sql`${active} and cadastral_number is null`)
  ]
);

export const decisionAction = app.enum('ownership_decision_action', [
  'approve',
  'reject',
  'reconsider'
]);

export const ownershipDecisions = app.table(
  'ownership_decisions',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => ownershipRequests.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id').references(() => accounts.id, { onDelete: 'set null' }),
    action: decisionAction().notNull(),
    reason: text().notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }).notNull()
  },
  (decisions) => [
    index('idx_ownership_decisions_request').on(decisions.requestId, decisions.decidedAt),
    index('idx_ownership_decisions_admin').on(decisions.adminId)
  ]
);
