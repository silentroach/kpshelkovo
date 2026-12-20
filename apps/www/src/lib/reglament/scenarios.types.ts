/** Включённая галочка сохраняет условие исходной сметы. */
export interface TariffScenario {
  readonly area: boolean;
  readonly frequency: boolean;
  readonly wages: boolean;
  readonly profit: boolean;
  /** Рубли за сотку в месяц до округления. */
  readonly rate: number;
  readonly difference: number;
}
