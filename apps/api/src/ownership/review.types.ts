import type { ownershipDecisions, ownershipRequests } from './ownership.schema.ts';

export type Decision = Readonly<
  Pick<typeof ownershipDecisions.$inferSelect, 'action' | 'reason' | 'adminId' | 'decidedAt'>
>;

export interface RequestReview {
  readonly id: string;
  readonly number: string;
  readonly accountId: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly registeredAt: Date;
  readonly createdAt: Date;
  readonly settlementId: string;
  readonly settlement: string;
  readonly code?: string;
  readonly currentCode?: string;
  readonly cadastralNumber?: string;
  readonly bindingCount: number;
  readonly related: readonly string[];
  readonly status: typeof ownershipRequests.$inferSelect.status;
  readonly decidedAt?: Date;
  readonly closedAt?: Date;
  readonly expiredAt?: Date;
  readonly canReconsider: boolean;
  readonly decisions: readonly Decision[];
}

export type DecisionCommand = 'approve' | 'reject';
