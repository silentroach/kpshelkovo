import { randomUUIDv7 } from 'node:crypto';

import { describe, expect, test, vi } from 'vitest';

import { parseCommand, runRequest } from '../src/cli/command.ts';
import { formatCard, formatHistory, formatNumber } from '../src/cli/presentation.ts';
import { ReviewError } from '../src/ownership/review.service.ts';
import type { Decision, RequestReview } from '../src/ownership/review.types.ts';

const adminId = randomUUIDv7();
const pending: RequestReview = {
  id: randomUUIDv7(),
  number: 'K7M4XT',
  accountId: randomUUIDv7(),
  registeredAt: new Date('2026-01-01T22:00:00Z'),
  createdAt: new Date('2026-02-02T21:15:00Z'),
  settlementId: randomUUIDv7(),
  settlement: 'Сосновый бор',
  bindingCount: 3,
  related: [],
  status: 'pending',
  canReconsider: false,
  decisions: []
};
const parcel = {
  ...pending,
  settlement: 'Шелково',
  code: 'SHF-A1',
  currentCode: 'SHF-A1',
  cadastralNumber: '50:00:0000000:1'
};
const rejection: Decision = {
  action: 'reject',
  reason: 'Не совпадает номер участка',
  decidedAt: new Date('2026-02-03T08:30:00Z'),
  adminId: null
};
const reconsideration: Decision = {
  action: 'reconsider',
  reason: 'Номер уточнили',
  decidedAt: new Date('2026-02-04T13:00:00Z'),
  adminId
};
const reconsidered: RequestReview = {
  ...parcel,
  status: 'confirmed',
  decidedAt: reconsideration.decidedAt,
  decisions: [rejection, reconsideration]
};
const closedAt = new Date('2026-02-05T05:10:00Z');

describe('kps request', () => {
  test.each(['k7m4xt', 'K7M-4XT', 'K7M4XT', 'k7m-4xt'])('история по номеру %s', (number) => {
    expect(parseCommand(['request', 'history', number])).toEqual({
      action: 'history',
      number: pending.number
    });
  });

  test.each([
    'request reject',
    'request info K-7M4XT',
    'request approve K7M4XT --yes',
    'request approve K7M4XT AAA222',
    'request info K7M4XT --history',
    'request revoke K7M4XT',
    'request approve K7M4X0',
    'request reject К7М4ХТ'
  ])('отклоняет %s', (args) => {
    expect(() => parseCommand(args.split(' '))).toThrow(ReviewError);
  });

  test('справка вместо выполнения команды', () => {
    expect(parseCommand(['request', 'approve', 'K7M4XT', '--help'])).toBeUndefined();
  });

  test.each(['', 'n', 'не уверен'])(
    'без явного согласия (%s) решение не принимается',
    async (answer) => {
      using log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const service = { inspect: async () => pending, decide: vi.fn() };
      const ask = vi.fn().mockResolvedValueOnce('Проверил').mockResolvedValueOnce(answer);
      await runRequest(service, { action: 'reject', number: pending.number }, adminId, ask);
      expect(log).toHaveBeenCalledBefore(ask);
      expect(service.decide).not.toHaveBeenCalled();
    }
  );

  test('пустое обоснование и прерванный ввод не меняют заявку', async () => {
    using _log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const service = { inspect: async () => pending, decide: vi.fn() };
    const command = { action: 'approve', number: pending.number } as const;
    await expect(runRequest(service, command, adminId, async () => ' \u200b ')).rejects.toThrow(
      ReviewError
    );
    const ask = vi.fn().mockResolvedValueOnce('Проверил').mockRejectedValueOnce(new Error('EOF'));
    await expect(runRequest(service, command, adminId, ask)).rejects.toThrow('EOF');
    expect(service.decide).not.toHaveBeenCalled();
  });

  test('approve показывает прежний отказ и отдельно подтверждает пересмотр', async () => {
    using log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const review: RequestReview = {
      ...pending,
      status: 'rejected',
      canReconsider: true,
      decisions: [rejection]
    };
    const service = { inspect: async () => review, decide: vi.fn() };
    const ask = vi.fn().mockResolvedValueOnce('Уточнил').mockResolvedValueOnce('да');
    await runRequest(service, { action: 'approve', number: review.number }, adminId, ask);
    expect(log.mock.calls[0][0]).toContain(rejection.reason);
    expect(ask).toHaveBeenLastCalledWith(expect.stringMatching(/Пересмотр.*K7M-4XT/));
    expect(service.decide).toHaveBeenCalledWith(review, 'approve', adminId, 'Уточнил');
  });
});

describe('Карточка заявки', () => {
  test('показывает номер с дефисом и переводит время в МСК с учётом смены даты', () => {
    expect(formatNumber(pending.number)).toBe('K7M-4XT');
    expect(formatCard(pending, adminId).match(/[\d.]+, [\d:]+ МСК/g)).toMatchInlineSnapshot(`
      [
        "03.02.2026, 00:15:00 МСК",
        "02.01.2026, 01:00:00 МСК",
      ]
    `);
  });

  test('показывает заявителя и его привязки отдельно от других привязок к участку', () => {
    const card = formatCard(
      { ...parcel, firstName: 'Анна', lastName: 'Лесная', email: 'anna@example.org' },
      adminId
    );
    expect(card).toContain(pending.accountId);
    expect(card).toMatch(/Анна Лесная.*anna@example\.org.*заявителя: 3.*к участку: 0/s);
  });

  test('для заявки на посёлок пропускает поля участка и чужие номера', () => {
    const card = formatCard({ ...pending, related: ['ZZZ222'] }, adminId);
    expect(card).toContain(pending.settlement);
    expect(card).not.toMatch(/участ|кадастр|ZZZ|undefined|null|почта|имя:/i);
  });

  test('показывает оба кода при смене кода и номера привязок к тому же участку', () => {
    const card = formatCard(
      { ...parcel, currentCode: 'SHR-B2', related: ['AAA222', 'BBB333'] },
      adminId
    );
    expect(card).toMatch(/Шелково.*SHF-A1.*SHR-B2/s);
    expect(card).toMatch(/50:00:0000000:1.*к участку: 2 \(AAA-222, BBB-333\)/s);
  });

  test('предупреждает, если участок исчез из реестра', () => {
    const card = formatCard({ ...parcel, currentCode: undefined }, adminId);
    expect(card).toContain('участка нет в реестре');
    expect(card).toContain(parcel.cadastralNumber);
  });

  test('предупреждает только о собственной заявке', () => {
    expect(formatCard(pending, pending.accountId)).toContain('это ваша заявка');
    expect(formatCard(pending, adminId)).not.toContain('это ваша заявка');
  });

  test('показывает только последнее решение с датой и обоснованием', () => {
    const card = formatCard(reconsidered, adminId);
    expect(card).toMatch(/после пересмотра.*04\.02\.2026, 16:00:00 МСК.*Номер уточнили/s);
    expect(card).not.toContain(rejection.reason);
  });
});

describe('История и закрытие заявки', () => {
  test('отличает одобрение от пересмотра', () => {
    const approval: Decision = { ...reconsideration, action: 'approve' };
    const history = formatHistory({ ...reconsidered, decisions: [approval] });
    expect(history).toContain('заявка одобрена');
    expect(history).not.toContain('пересмотр');
  });

  test('показывает оба обоснования по порядку до снятия привязки', () => {
    const review = { ...reconsidered, closedAt };
    const history = formatHistory(review);
    expect(formatCard(review, adminId)).toContain('привязка снята');
    expect(history).toMatch(
      /K7M-4XT.*подана.*отклонена.*Не совпадает номер участка.*после пересмотра.*Номер уточнили.*привязка снята/s
    );
  });

  test('сохраняет авторство заявителя и администратора, допускает отсутствие ID', () => {
    const history = formatHistory({ ...reconsidered, closedAt })
      .replaceAll(pending.accountId, 'A')
      .replaceAll(adminId, 'B');
    expect(history.match(/(?:заявитель|администратор) .+/g)).toMatchInlineSnapshot(`
      [
        "заявитель A",
        "администратор (ID недоступен)",
        "администратор B",
        "заявитель A",
      ]
    `);
  });

  test('показывает отмену до решения как действие заявителя', () => {
    const review = { ...pending, closedAt };
    expect(formatCard(review, adminId)).toContain('отменена');
    expect(formatHistory(review)).toContain(`заявка отменена — заявитель ${pending.accountId}`);
  });

  test('различает истечение срока пересмотра и фактическое скрытие', () => {
    const rejected: RequestReview = {
      ...pending,
      status: 'rejected',
      decidedAt: rejection.decidedAt,
      decisions: [rejection]
    };
    expect(formatCard(rejected, adminId)).toContain('срок пересмотра истёк');
    expect(formatHistory(rejected)).not.toContain('скрыла');
    const expiredAt = new Date('2026-03-05T09:00:00Z');
    expect(formatHistory({ ...rejected, expiredAt })).toMatch(/05\.03\.2026, 12:00:00 МСК.*скрыла/);
  });

  test('для старой записи без журнала сохраняет дату и не выдумывает решение', () => {
    const review: RequestReview = {
      ...pending,
      status: 'revoked',
      decidedAt: rejection.decidedAt,
      canReconsider: true
    };
    expect(formatCard(review, adminId)).toMatch(/отозвана.*03\.02\.2026, 11:30:00 МСК/s);
    expect(formatHistory(review)).not.toMatch(/администратор|обоснование|истёк/i);
  });
});

test('данные из БД не могут управлять терминалом или подставить новую строку', () => {
  const attack = '\u001b[31mТекст\u001b[0m\r\nПодмена\u0085\u2028\u2029\u202e\b\t';
  const review = {
    ...reconsidered,
    number: `${pending.number}${attack}`,
    accountId: attack,
    firstName: attack,
    email: attack,
    settlement: attack,
    code: attack,
    cadastralNumber: attack,
    related: [attack],
    decisions: [{ ...reconsideration, reason: attack, adminId: attack }]
  };
  for (const output of [formatCard(review, adminId), formatHistory(review)]) {
    expect(output.replaceAll('\n', '')).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|\[31m|\[0m/u);
    expect(output).not.toMatch(/^Подмена/m);
  }
});
