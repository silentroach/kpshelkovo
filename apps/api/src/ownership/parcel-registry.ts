import { hash } from 'node:crypto';

import type { OwnershipParcel, OwnershipRequest } from '@shelkovo/api-contracts/ownership';

import type { ParcelChoice, ParcelRecord } from './ownership.types.ts';

const versionFor = (code: string, cadastralNumber: string) =>
  hash('sha256', `${code}:${cadastralNumber}`).slice(0, 16);

export class ParcelRegistry {
  private readonly byCode = new Map<string, ParcelRecord>();
  private readonly byNumber = new Map<string, ParcelRecord>();

  public constructor(records: readonly ParcelRecord[]) {
    for (const record of records) {
      const { code, aliases, parts } = record;
      for (const key of [code, ...aliases]) {
        this.byCode.set(key, record);
      }
      for (const part of parts) {
        this.byNumber.set(part.cadastralNumber, record);
      }
    }
  }

  public lookup(key: string): OwnershipParcel | undefined {
    const record = this.byCode.get(key);
    if (!record) {
      return;
    }
    const { code, aliases, parts } = record;
    return parts.length === 1
      ? { code, aliases, version: versionFor(code, parts[0].cadastralNumber) }
      : { code, aliases, parts };
  }

  public exhaustedCodes(cadastralNumbers: readonly string[]): string[] {
    const blocked = new Set(cadastralNumbers);
    const candidates = new Set<ParcelRecord>();
    for (const number of blocked) {
      const current = this.byNumber.get(number);
      if (current) {
        candidates.add(current);
      }
    }
    return [...candidates]
      .filter(({ parts }) => parts.every(({ cadastralNumber }) => blocked.has(cadastralNumber)))
      .map(({ code }) => code);
  }

  public resolve({ code, version, cadastralNumber }: ParcelChoice) {
    const record = this.byCode.get(code);
    if (!record) {
      return;
    }
    if (record.parts.length === 1) {
      const only = record.parts[0].cadastralNumber;
      if (version === versionFor(record.code, only)) {
        return { code: record.code, cadastralNumber: only };
      }
    } else if (cadastralNumber && this.byNumber.get(cadastralNumber) === record) {
      return { code: record.code, cadastralNumber };
    }
  }

  public target(
    originalCode: string,
    cadastralNumber: string
  ): Extract<OwnershipRequest['target'], { code: string }> {
    // Код мог перейти к другой позиции. Уже поданную заявку ищем только по участку.
    const current = this.byNumber.get(cadastralNumber);
    if (!current) {
      return { code: originalCode, missing: true };
    }
    return current.parts.length === 1
      ? { code: current.code }
      : { code: current.code, cadastralNumber };
  }
}
