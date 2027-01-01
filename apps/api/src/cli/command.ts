import { parseArgs } from 'node:util';

import { ownershipNumberSchema } from '@shelkovo/api-contracts/ownership';

import { checkDecision, ReviewError, type ReviewService } from '../ownership/review.service.ts';
import type { Ask, RequestCommand } from './command.types.ts';
import { formatCard, formatHistory, formatNumber, singleLine } from './presentation.ts';

export const help = `kps request <команда> <номер>

  info      Открыть карточку заявки
  history   Показать историю заявки
  approve   Одобрить заявку или пересмотреть решение
  reject    Отклонить заявку на проверке

Пример: kps request info K7M-4XT
Для решения нужны обоснование и подтверждение в терминале.`;

export function parseCommand(args: string[]): RequestCommand | undefined {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: { help: { type: 'boolean', short: 'h' } }
    });
  } catch {
    throw new ReviewError('Неизвестный параметр. См. kps --help.');
  }
  if (parsed.values.help || !args.length) {
    return;
  }
  const [group, action, input] = parsed.positionals;
  if (
    group !== 'request' ||
    (action !== 'info' && action !== 'history' && action !== 'approve' && action !== 'reject') ||
    parsed.positionals.length !== 3
  ) {
    throw new ReviewError(help);
  }
  const number = ownershipNumberSchema.safeParse(
    /^[a-z0-9]{3}-?[a-z0-9]{3}$/i.test(input) ? input.replace('-', '').toUpperCase() : undefined
  );
  if (!number.success) {
    throw new ReviewError('Проверьте номер заявки. Пример: K7M-4XT.');
  }
  return { action, number: number.data };
}

export async function runRequest(
  service: Pick<ReviewService, 'inspect' | 'decide'>,
  { action, number }: RequestCommand,
  adminId: string,
  ask?: Ask
): Promise<void> {
  const review = await service.inspect(number, adminId);
  if (action === 'history') {
    console.log(formatHistory(review));
    return;
  }
  console.log(formatCard(review, adminId));
  if (action === 'info') {
    return;
  }
  checkDecision(review, action);
  if (!ask) {
    throw new ReviewError('Для решения нужен интерактивный терминал.');
  }
  const reason = singleLine(await ask('Обоснование (без сведений из документов и переписки): '));
  if (!reason) {
    throw new ReviewError('Обоснование пустое. Решение не записано.');
  }
  const intent =
    action === 'reject'
      ? 'Отклонить заявку'
      : review.canReconsider
        ? 'Пересмотреть решение и одобрить заявку'
        : 'Одобрить заявку';
  const answer = await ask(`${intent} ${formatNumber(number)}? [y/N]: `);
  if (!/^(?:y|yes|д|да)$/iu.test(answer.trim())) {
    console.log('Действие отменено.');
    return;
  }
  await service.decide(review, action, adminId, reason);
  console.log(action === 'approve' ? 'Заявка одобрена.' : 'Заявка отклонена.');
}
