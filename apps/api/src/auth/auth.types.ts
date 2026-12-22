import type { Account } from '../accounts/accounts.types.ts';

export interface Access {
  readonly account: Account;
  readonly sid: string;
  readonly csrfToken: string;
}

export interface Confirmation {
  readonly state: string;
  readonly code?: string;
  readonly error?: string;
}
