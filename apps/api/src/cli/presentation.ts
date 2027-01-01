import { stripVTControlCharacters } from 'node:util';

import type { Decision, RequestReview } from '../ownership/review.types.ts';

const moscow = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Europe/Moscow'
});

const time = (date: Date): string => `${moscow.format(date)} МСК`;

export const singleLine = (value: string): string =>
  stripVTControlCharacters(value)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim();

export function formatNumber(number: string): string {
  const value = singleLine(number);
  return `${value.slice(0, 3)}-${value.slice(3)}`;
}

const decisions = {
  approve: 'заявка одобрена',
  reject: 'заявка отклонена',
  reconsider: 'заявка одобрена после пересмотра'
} satisfies Record<Decision['action'], string>;

function state({ status, closedAt, canReconsider }: RequestReview): string {
  switch (status) {
    case 'pending':
      return closedAt ? 'отменена заявителем' : 'на проверке';
    case 'confirmed':
      return closedAt ? 'привязка снята заявителем' : 'привязка действует';
    case 'rejected':
    case 'revoked': {
      const result = status === 'rejected' ? 'отклонена' : 'привязка отозвана';
      return canReconsider ? result : `${result}, срок пересмотра истёк`;
    }
    default:
      throw new Error(`Неизвестный статус заявки: ${singleLine(status satisfies never)}`);
  }
}

export function formatCard(review: RequestReview, adminId: string): string {
  const lines = [
    `Заявка ${formatNumber(review.number)} — ${state(review)}`,
    `Подана: ${time(review.createdAt)}`
  ];
  if (review.accountId === adminId) {
    lines.push('Внимание: это ваша заявка.');
  }

  const latest = review.decisions.at(-1);
  if (latest) {
    lines.push(
      `Последнее решение: ${decisions[latest.action]} (${time(latest.decidedAt)})`,
      `Обоснование: ${singleLine(latest.reason)}`
    );
  } else if (review.decidedAt) {
    lines.push(`Дата решения: ${time(review.decidedAt)}`);
  }

  lines.push('', `Заявитель: ${singleLine(review.accountId)}`);
  const name = singleLine([review.firstName, review.lastName].join(' '));
  if (name) {
    lines.push(`Имя: ${name}`);
  }
  if (review.email) {
    lines.push(`Почта: ${singleLine(review.email)}`);
  }
  lines.push(
    `Регистрация: ${time(review.registeredAt)}`,
    `Действующих привязок у заявителя: ${review.bindingCount}`,
    '',
    `Посёлок: ${singleLine(review.settlement)}`
  );

  const { code, currentCode, cadastralNumber, related } = review;
  if (code && cadastralNumber) {
    lines.push(`Код в заявке: ${singleLine(code)}`);
    if (!currentCode) {
      lines.push('Внимание: участка нет в реестре. Одобрить заявку нельзя.');
    } else if (code !== currentCode) {
      lines.push(`Код в реестре: ${singleLine(currentCode)}`);
    }
    const numbers = related.length ? ` (${related.map(formatNumber).join(', ')})` : '';
    lines.push(
      `Кадастровый номер: ${singleLine(cadastralNumber)}`,
      `Других действующих привязок к участку: ${related.length}${numbers}`
    );
  }
  return lines.join('\n');
}

export function formatHistory(review: RequestReview): string {
  const applicant = `заявитель ${singleLine(review.accountId)}`;
  const lines = [
    `История заявки ${formatNumber(review.number)}`,
    `${time(review.createdAt)} — заявка подана — ${applicant}`
  ];
  for (const decision of review.decisions) {
    const admin = decision.adminId ? singleLine(decision.adminId) : '(ID недоступен)';
    lines.push(
      `${time(decision.decidedAt)} — ${decisions[decision.action]} — администратор ${admin}`,
      `  Обоснование: ${singleLine(decision.reason)}`
    );
  }
  if (review.closedAt) {
    const action = review.status === 'pending' ? 'заявка отменена' : 'привязка снята';
    lines.push(`${time(review.closedAt)} — ${action} — ${applicant}`);
  }
  if (review.expiredAt) {
    lines.push(`${time(review.expiredAt)} — система скрыла заявку по истечении срока пересмотра`);
  }
  return lines.join('\n');
}
