export interface ProfileFields {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly avatarId?: string;
}

export interface Account extends ProfileFields {
  readonly id: string;
  readonly version: number;
}

export interface YandexProfile extends ProfileFields {
  readonly yandexId: string;
}

export interface AccountClient {
  readonly ip: string;
  readonly userAgent?: string;
}

export type AccountRow = Pick<
  typeof import('./accounts.schema.ts').accounts.$inferSelect,
  keyof Account
>;
