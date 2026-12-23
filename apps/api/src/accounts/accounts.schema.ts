import { sql } from 'drizzle-orm';
import {
  index,
  inet,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
  varchar
} from 'drizzle-orm/pg-core';

import { userAgentLimit } from './user-agent.ts';

export const app = pgSchema('app');

export const accounts = app.table(
  'accounts',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .primaryKey(),
    yandexId: text('yandex_id').notNull().unique(),
    version: integer().notNull().default(1),
    firstName: text('first_name'),
    lastName: text('last_name'),
    email: text(),
    avatarId: text('avatar_id'),
    registeredAt: timestamp('registered_at', { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }).notNull().defaultNow(),
    deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true })
  },
  (table) => [
    index('idx_accounts_deletion')
      .on(table.deletionRequestedAt)
      .where(sql`deletion_requested_at is not null`)
  ]
);

export const eventKind = app.enum('event_kind', [
  'created',
  'login',
  'logout',
  'logout_all',
  'deletion_verified',
  'deletion_requested',
  'deletion_cancelled'
]);

export const securityEvents = app.table(
  'security_events',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    kind: eventKind().notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    ip: inet().notNull(),
    userAgent: varchar('user_agent', { length: userAgentLimit })
  },
  (events) => [
    index('idx_security_events_occurred_at').on(events.occurredAt),
    index('idx_security_events_account_id').on(events.accountId)
  ]
);
