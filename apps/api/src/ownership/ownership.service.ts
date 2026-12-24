import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type {
  OwnershipList,
  OwnershipParcelResult,
  OwnershipRequest,
  OwnershipResults,
  OwnershipSubmission
} from '@shelkovo/api-contracts/ownership';

import { AccountsRepository } from '../accounts/accounts.repository.ts';
import type { Account } from '../accounts/accounts.types.ts';
import parcels from '../generated/parcels.json' with { type: 'json' };
import { OwnershipRepository } from './ownership.repository.ts';
import type { RequestTarget, SubmissionChoices } from './ownership.types.ts';
import { ParcelRegistry } from './parcel-registry.ts';
import { SettlementId } from './settlement-id.ts';

const registry = new ParcelRegistry(parcels);
const acceptsShelkovo = (active: Readonly<OwnershipList['settlements']>) =>
  active.some(({ id }) => id === SettlementId.Shelkovo);

function resolveTargets(
  { parcels, settlements = [] }: SubmissionChoices,
  active: ReadonlySet<string>
): (RequestTarget | undefined)[] {
  if (parcels) {
    return parcels.map((choice) => {
      const parcel = registry.resolve(choice);
      if (parcel && active.has(SettlementId.Shelkovo)) {
        return { settlementId: SettlementId.Shelkovo, parcel };
      }
    });
  }
  return settlements.map((id) => {
    const settlementId = id.toLowerCase();
    if (settlementId !== SettlementId.Shelkovo && active.has(settlementId)) {
      return { settlementId };
    }
  });
}

@Injectable()
export class OwnershipService {
  public constructor(@Inject(AccountsRepository) private readonly accounts: AccountsRepository) {}

  private transaction<T>(account: Account, run: (repo: OwnershipRepository) => Promise<T>) {
    return this.accounts.transaction(async (tx) => {
      if (
        account.deletionRequestedAt ||
        !(await this.accounts.lockCurrent(tx, account.id, account.version, 'active'))
      ) {
        throw new ForbiddenException();
      }
      return run(new OwnershipRepository(tx, account.id));
    });
  }

  public list(account: Account): Promise<OwnershipList> {
    return this.transaction(account, async (repo) => {
      const active = await repo.activeSettlements();
      const visible = await repo.visible();
      const shelkovoEnabled = acceptsShelkovo(active);
      return {
        shelkovoEnabled,
        exhaustedCodes: shelkovoEnabled
          ? registry.exhaustedCodes(visible.flatMap((row) => row.cadastralNumber ?? []))
          : [],
        settlements: active
          .filter(({ id }) => id !== SettlementId.Shelkovo)
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        requests: visible.map((row): OwnershipRequest => {
          const { number, status, code, cadastralNumber, settlementId, name, decidedAt } = row;
          const target =
            code && cadastralNumber
              ? registry.target(code, cadastralNumber)
              : { settlementId, name };
          switch (status) {
            case 'pending':
            case 'confirmed':
              return { number, status, target };
            case 'rejected':
            case 'revoked':
              return { number, status, target, decidedAt: decidedAt.toISOString() };
            default:
              throw new Error(`Неизвестный статус заявки: ${status satisfies never}`);
          }
        })
      };
    });
  }

  public parcel(account: Account, code: string): Promise<OwnershipParcelResult> {
    return this.transaction(account, async (repo) => {
      if (!acceptsShelkovo(await repo.activeSettlements())) {
        return {};
      }
      const parcel = registry.lookup(code);
      return parcel ? { parcel } : {};
    });
  }

  public submit(account: Account, input: OwnershipSubmission): Promise<OwnershipResults> {
    return this.transaction(account, async (repo) => {
      const active = await repo.activeSettlements();
      const targets = resolveTargets(input, new Set(active.map(({ id }) => id)));
      const visible = await repo.visible();
      const numbers = new Map(
        visible.map((row) => [row.cadastralNumber ?? row.settlementId, row.number])
      );
      const results: OwnershipResults['results'] = [];
      for (const target of targets) {
        if (!target) {
          results.push({ outcome: 'unavailable' });
          continue;
        }
        const key = target.parcel?.cadastralNumber ?? target.settlementId;
        const existing = numbers.get(key);
        if (existing) {
          results.push({ outcome: 'existing', number: existing });
          continue;
        }
        const number = await repo.create(target);
        numbers.set(key, number);
        results.push({ outcome: 'created', number });
      }
      return { results };
    });
  }

  public close(account: Account, number: string, action: 'cancel' | 'unlink'): Promise<boolean> {
    return this.transaction(account, (repo) =>
      repo.close(number, action === 'cancel' ? 'pending' : 'confirmed')
    );
  }
}
