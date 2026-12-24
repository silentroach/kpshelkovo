import type { OwnershipRequest } from '@shelkovo/api-contracts/ownership';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text) {
    node.textContent = text;
  }
  return node;
}

export function button(text: string, style: 'solid' | 'outline' | 'ghost' = 'outline') {
  const control = element('button', `ui-btn ui-btn-md ui-btn-${style}`, text);
  control.type = 'button';
  return control;
}

export const statusText = {
  pending: 'На проверке',
  confirmed: 'Подтверждено',
  rejected: 'Заявка отклонена',
  revoked: 'Привязка отозвана'
} satisfies Record<OwnershipRequest['status'], string>;
