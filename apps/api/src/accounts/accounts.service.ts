import { Inject, Injectable } from '@nestjs/common';

import { AccountsRepository } from './accounts.repository.ts';
import type { Account, AccountClient, YandexProfile } from './accounts.types.ts';

@Injectable()
export class AccountsService {
  public constructor(@Inject(AccountsRepository) private readonly repository: AccountsRepository) {}

  public login<T>(
    profile: YandexProfile,
    client: AccountClient,
    issue: (account: Account) => Promise<T>
  ) {
    return this.repository.transaction(async (tx) => {
      const { account, created } = await this.repository.upsertProfile(tx, profile);
      if (created) {
        await this.repository.logSecurityEvent(tx, account.id, client, 'created');
      }
      await this.repository.logSecurityEvent(tx, account.id, client, 'login');
      const issued = await issue(account);
      return { created, issued, pending: !!account.deletionRequestedAt };
    });
  }

  public find(id: string, version: number) {
    return this.repository.find(id, version);
  }

  public verifyDeletion(account: Account, client: AccountClient, yandexId: string) {
    return this.repository.transaction(async (tx) => {
      if (!(await this.repository.verifyIdentity(tx, account, yandexId))) {
        return false;
      }
      await this.repository.logSecurityEvent(tx, account.id, client, 'deletion_verified');
      return true;
    });
  }

  public changeDeletion(account: Account, client: AccountClient, action: 'request' | 'cancel') {
    return this.repository.transaction(async (tx) => {
      const cancel = action === 'cancel';
      const version = await this.repository.changeDeletion(tx, account, cancel);
      if (!version) {
        return;
      }
      await this.repository.logSecurityEvent(
        tx,
        account.id,
        client,
        cancel ? 'deletion_cancelled' : 'deletion_requested'
      );
      return version;
    });
  }

  public logout(
    id: string,
    version: number,
    client: AccountClient,
    all: boolean,
    revoke: () => Promise<boolean>
  ) {
    return this.repository.transaction(async (tx) => {
      if (!(await this.repository.lockCurrent(tx, id, version))) {
        return false;
      }
      if (all) {
        await this.repository.incrementVersion(tx, id);
      } else if (!(await revoke())) {
        return false;
      }
      await this.repository.logSecurityEvent(tx, id, client, all ? 'logout_all' : 'logout');
      return true;
    });
  }
}
