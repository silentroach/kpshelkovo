export interface Identity {
  readonly name: string;
  readonly avatarId?: string;
}

export interface Account extends Identity {
  readonly pending?: boolean;
  readonly email?: string;
  readonly csrfToken?: string;
}

export interface AccountState {
  readonly menu: HTMLElement;
  readonly triggers: NodeListOf<HTMLButtonElement>;
  readonly profile: boolean;
  readonly signal: AbortSignal;
  ownership?: AbortController;
  expected?: string;
  account?: Account;
  notice?: string;
  grant?: string;
}
