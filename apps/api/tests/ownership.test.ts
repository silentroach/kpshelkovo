import { assert, describe, expect, test } from 'vitest';

import { ParcelRegistry } from '../src/ownership/parcel-registry.ts';
import { requestRow } from '../src/ownership/request-validation.ts';
import { SettlementId } from '../src/ownership/settlement-id.ts';

describe('Проверка записи заявки', () => {
  const at = new Date('2026-01-01T00:00:00Z');
  const pending = {
    number: 'K7M4XT',
    settlementId: SettlementId.Shelkovo,
    code: 'SHF-A1',
    cadastralNumber: '50:00:0000000:1',
    status: 'pending',
    decidedAt: null,
    closedAt: null,
    expiredAt: null
  };
  const other = {
    ...pending,
    settlementId: SettlementId.GreenPark,
    code: null,
    cadastralNumber: null
  };

  test.each([
    'K7M4X',
    'K7M4XTT',
    'K7M-4XT',
    'k7m4xt',
    'K7M4X0',
    'K7M4XO',
    'K7M4X1',
    'K7M4XI',
    'K7M4XL'
  ])('отклоняет неверный номер %s', (number) => {
    expect(requestRow.safeParse({ ...pending, number }).success).toBe(false);
  });

  test.each([
    { ...pending, code: null },
    { ...pending, cadastralNumber: null },
    { ...pending, code: '' },
    { ...pending, cadastralNumber: '50:00: 0000000:1' },
    { ...other, code: pending.code },
    { ...other, cadastralNumber: pending.cadastralNumber },
    { ...other, code: pending.code, cadastralNumber: pending.cadastralNumber }
  ])('отклоняет несогласованные данные участка, пример %$', (row) => {
    expect(requestRow.safeParse(row).success).toBe(false);
  });

  test.each([
    { status: 'pending', decidedAt: at },
    { status: 'pending', expiredAt: at },
    { status: 'confirmed', decidedAt: null },
    { status: 'confirmed', decidedAt: at, expiredAt: at },
    { status: 'rejected', decidedAt: null },
    { status: 'revoked', decidedAt: null },
    { status: 'rejected', decidedAt: at, closedAt: at },
    { status: 'revoked', decidedAt: at, closedAt: at }
  ])('отклоняет несовместимые даты для $status, пример %$', (state) => {
    expect(requestRow.safeParse({ ...pending, ...state }).success).toBe(false);
  });

  test.each([
    pending,
    other,
    { ...pending, closedAt: at },
    { ...other, status: 'confirmed', decidedAt: at, closedAt: at },
    { ...pending, status: 'rejected', decidedAt: at },
    { ...other, status: 'revoked', decidedAt: at, expiredAt: new Date('2026-02-01T00:00:00Z') }
  ])('принимает согласованные данные для $status, пример %$', (row) => {
    expect(requestRow.parse(row)).toEqual(row);
  });
});

describe('Выбор участка для заявки', () => {
  const code = 'SHF-A1';
  const alias = 'SHF-A2';
  const first = { cadastralNumber: '50:00:0000000:1' };
  const second = { cadastralNumber: '50:00:0000000:2', areaM2: 800 };
  const third = { cadastralNumber: '50:00:0000000:3' };
  const single = { code, aliases: [alias], parts: [first] };
  const multiple = { code: 'SHR-A1', aliases: ['SHR-A2'], parts: [second, third] };
  const registry = new ParcelRegistry([single, multiple]);
  const choice = registry.lookup(code);
  assert.isDefined(choice);

  test('одиночный участок скрывает номер и принимает одну версию по обоим обозначениям', () => {
    expect(registry.lookup(alias)).toEqual(choice);
    expect(choice).toEqual({
      code,
      aliases: [alias],
      version: expect.stringMatching(/^[0-9a-f]{16}$/)
    });
    const target = { code, cadastralNumber: first.cadastralNumber };
    expect(registry.resolve(choice)).toEqual(target);
    expect(registry.resolve({ ...choice, code: alias })).toEqual(target);
    expect(registry.resolve(target)).toBeUndefined();
    expect(registry.target(code, first.cadastralNumber)).toEqual({ code });
  });

  test('составная позиция принимает только свой явно выбранный номер', () => {
    expect(registry.lookup(multiple.code)).toEqual(multiple);
    expect(registry.lookup('SHR-A2')).toEqual(multiple);
    expect(registry.lookup('SHF-Z9')).toBeUndefined();
    expect(registry.resolve({ code: 'SHR-A2', cadastralNumber: third.cadastralNumber })).toEqual({
      code: multiple.code,
      cadastralNumber: third.cadastralNumber
    });
    expect(
      registry.resolve({ code: multiple.code, cadastralNumber: first.cadastralNumber })
    ).toBeUndefined();
    expect(registry.resolve({ ...choice, code: multiple.code })).toBeUndefined();
    expect(registry.resolve({ ...choice, code: 'SHF-Z9' })).toBeUndefined();
  });

  test('возвращает только основные коды позиций, где есть заявки на все участки', () => {
    expect(registry.exhaustedCodes([first.cadastralNumber, second.cadastralNumber])).toEqual([
      code
    ]);
    expect(registry.exhaustedCodes([second.cadastralNumber, second.cadastralNumber])).toEqual([]);
    expect(registry.exhaustedCodes([third.cadastralNumber, second.cadastralNumber])).toEqual([
      multiple.code
    ]);
  });

  test('после замены участка старая форма и прежняя привязка не указывают на новый участок', () => {
    const changed = new ParcelRegistry([{ ...single, parts: [second] }]);
    expect(changed.resolve(choice)).toBeUndefined();
    const current = changed.lookup(code);
    assert.isDefined(current);
    expect(changed.resolve(current)).toEqual({
      code,
      cadastralNumber: second.cadastralNumber
    });
    expect(changed.target(code, first.cadastralNumber)).toEqual({ code, missing: true });
    expect(changed.exhaustedCodes([first.cadastralNumber])).toEqual([]);
  });

  test('для поданной заявки находит новый код и текущий состав по кадастровому номеру', () => {
    const changed = new ParcelRegistry([
      { ...single, parts: [third] },
      { code: 'SHF-B1', aliases: [], parts: [first, second] }
    ]);
    expect(changed.target(code, first.cadastralNumber)).toEqual({
      code: 'SHF-B1',
      cadastralNumber: first.cadastralNumber
    });
    expect(changed.target(multiple.code, third.cadastralNumber)).toEqual({ code });
    expect(changed.exhaustedCodes([first.cadastralNumber, second.cadastralNumber])).toEqual([
      'SHF-B1'
    ]);
  });
});
