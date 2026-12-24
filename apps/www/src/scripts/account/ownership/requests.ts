import type { OwnershipList, OwnershipRequest } from '@shelkovo/api-contracts/ownership';
import { formatDate } from '@shelkovo/format';

import '@/components/copy-button';

import { showDialog } from '../view';
import { button, element, statusText } from './dom';
import type { Close, OwnershipFeedback, Target } from './view.types';

const requestNumber = (number: string) => `${number.slice(0, 3)}-${number.slice(3)}`;

const parcelName = ({
  code,
  cadastralNumber
}: {
  readonly code: string;
  readonly cadastralNumber?: string;
}) => (cadastralNumber ? `${code}, ${cadastralNumber}` : code);

export function submissionNotice(
  feedback: OwnershipFeedback,
  { requests, shelkovoEnabled }: OwnershipList
) {
  const notice = element('div', 'ownership-notice');
  notice.tabIndex = -1;
  notice.setAttribute('role', 'status');
  if (typeof feedback === 'string') {
    notice.textContent = feedback;
    return notice;
  }
  const { input, previous, results } = feedback;
  const names = input.parcels
    ? input.parcels.map(parcelName)
    : input.settlements.map(
        (id) => previous.settlements.find((s) => s.id === id)?.name ?? 'Посёлок'
      );
  const list = element('ul');
  results.results.forEach((result, index) => {
    const item = element('li');
    item.append(element('strong', 'ui-num', `${names[index]}: `));
    if (result.outcome === 'unavailable') {
      if (input.parcels) {
        item.append(
          shelkovoEnabled
            ? 'заявку не приняли. Выберите участок заново.'
            : 'приём заявок на участки в Шелково закрыт.'
        );
      } else {
        item.append('на этот посёлок больше нельзя подать заявку.');
      }
    } else {
      const current = requests.find(({ number }) => number === result.number);
      if (!current) {
        item.append('заявки уже нет в списке.');
      } else if (current.status === 'confirmed') {
        item.append('привязка подтверждена.');
      } else {
        const number = requestNumber(current.number);
        const status =
          current.status === 'pending' && result.outcome === 'created'
            ? 'отправлена'
            : statusText[current.status].toLowerCase();
        item.append(`№ ${number} · ${status}.`);
      }
    }
    list.append(item);
  });
  notice.append(element('h3', 'ui-section-label', 'Последняя отправка'), list);
  return notice;
}

function linkButton(text: string, label: string) {
  const control = element('button', 'ui-link', text);
  control.type = 'button';
  control.setAttribute('aria-label', label);
  return control;
}

function copyNumber(number: string) {
  const copy = document.createElement('ui-copy-button');
  const control = linkButton('Скопировать', `Скопировать номер ${number}`);
  control.value = number;
  control.dataset.success = 'Номер заявки скопирован';
  const manual = element('label', '', 'Скопируйте номер вручную');
  const field = element('input', 'ui-input');
  field.readOnly = true;
  field.autocomplete = 'off';
  manual.append(field);
  const toast = element('span');
  toast.dataset.toast = '';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-atomic', 'true');
  copy.append(control, manual, toast);
  return copy;
}

function unlinkDialog(signal: AbortSignal) {
  const dialog = element('dialog', 'ui-dialog ownership-unlink');
  dialog.id = 'account-unlink';
  const header = element('header');
  const heading = element('h2', 'ui-card-title');
  heading.id = `${dialog.id}-title`;
  dialog.setAttribute('aria-labelledby', heading.id);
  const dismiss = element('form');
  dismiss.method = 'dialog';
  const cross = button('×', 'ghost');
  cross.type = 'submit';
  cross.setAttribute('aria-label', 'Закрыть');
  dismiss.append(cross);
  header.append(heading, dismiss);

  const content = element('div', 'content');
  const explanation = element(
    'p',
    '',
    'Привязка перестанет действовать сразу. Чтобы её восстановить, понадобится новая заявка.'
  );
  explanation.id = `${dialog.id}-description`;
  dialog.setAttribute('aria-describedby', explanation.id);
  const actions = element('form', 'ownership-actions');
  actions.method = 'dialog';
  const cancel = button('Отмена');
  cancel.type = 'submit';
  cancel.autofocus = true;
  const confirm = button('Снять привязку', 'solid');
  confirm.classList.add('ui-btn-danger');
  actions.append(cancel, confirm);
  content.append(explanation, actions);
  dialog.append(header, content);
  signal.addEventListener('abort', () => dialog.close(), { once: true });

  return {
    dialog,
    open(event: MouseEvent, name: string, unlink: () => void) {
      if (dialog.open) {
        return;
      }
      heading.textContent = `Снять привязку к ${name}?`;
      confirm.onclick = () => {
        if (dialog.open) {
          dialog.close();
          unlink();
        }
      };
      showDialog(dialog.id, event);
    }
  };
}

function requestItem(
  request: OwnershipRequest,
  close: Close,
  signal: AbortSignal,
  unlink: ReturnType<typeof unlinkDialog>
) {
  const item = element('li');
  const target: Target = request.target;
  const title = target.code === undefined ? target.name : parcelName(target);
  const header = element('div', 'ownership-header');
  const status = element(
    'span',
    `ownership-status ownership-${request.status}`,
    statusText[request.status]
  );
  header.append(element('strong', 'ui-num', title), status);
  item.append(header);
  if (target.code !== undefined && target.missing) {
    item.append(element('p', 'ui-muted', 'Этого участка больше нет в реестре сайта.'));
  }
  const actions = element('div', 'ownership-actions');
  if (request.status !== 'confirmed') {
    const number = requestNumber(request.number);
    actions.append(element('span', 'ui-num', `№ ${number}`), copyNumber(number));
  }
  switch (request.status) {
    case 'pending': {
      const cancel = linkButton(
        'Отменить заявку',
        `Отменить заявку ${requestNumber(request.number)}`
      );
      cancel.addEventListener(
        'click',
        () => {
          cancel.textContent = 'Отменяем…';
          close(request.number, 'cancel');
        },
        { signal }
      );
      actions.append(cancel);
      break;
    }
    case 'confirmed': {
      const trigger = linkButton('Снять привязку', `Снять привязку: ${title}`);
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-controls', unlink.dialog.id);
      const name = target.code === undefined ? `посёлку «${title}»` : `участку ${title}`;
      trigger.addEventListener(
        'click',
        (event) =>
          unlink.open(event, name, () => {
            trigger.textContent = 'Снимаем привязку…';
            close(request.number, 'unlink');
          }),
        { signal }
      );
      actions.append(trigger);
      break;
    }
    case 'rejected':
    case 'revoked': {
      const date = element('time', '', formatDate(request.decidedAt));
      date.dateTime = request.decidedAt;
      status.append(', ', date);
      break;
    }
    default:
      request satisfies never;
  }
  item.append(actions);
  return item;
}

export function requestList(
  requests: readonly OwnershipRequest[],
  close: Close,
  signal: AbortSignal
) {
  const section = element('section', 'ownership-requests');
  const contact = element('p');
  const link = element('a', 'ui-link', 'администратору в Telegram');
  link.href = 'https://t.me/silentroach';
  link.rel = 'noreferrer';
  if (requests.some(({ status }) => status === 'pending')) {
    contact.append('Отправьте ', link, ' номер каждой заявки со статусом «На проверке».');
  } else if (requests.some(({ status }) => status !== 'confirmed')) {
    contact.append('Чтобы уточнить решение, напишите ', link, ' и укажите номер заявки.');
  }
  const list = element('ul');
  const unlink = unlinkDialog(signal);
  // У инструкции про Telegram первыми нужны номера заявок на проверке.
  for (const request of requests.toSorted(
    (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')
  )) {
    list.append(requestItem(request, close, signal, unlink));
  }
  section.append(element('h3', 'ui-card-title', 'Мои заявки'));
  if (contact.hasChildNodes()) {
    section.append(contact);
  }
  section.append(list);
  if (requests.some(({ status }) => status === 'confirmed')) {
    section.append(unlink.dialog);
  }
  if (requests.some(({ status }) => status === 'rejected' || status === 'revoked')) {
    section.append(
      element(
        'p',
        'ui-muted',
        'После отказа или отзыва привязки запись остаётся в списке не меньше 30 суток. Когда она исчезнет, можно подать новую заявку.'
      )
    );
  }
  return section;
}
