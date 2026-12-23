import { openDialog } from '@/components/dialog';

import type { Identity } from './types';

export function showDialog(id: string, event?: MouseEvent, message?: string) {
  const dialog = document.getElementById(id);
  if (!(dialog instanceof HTMLDialogElement)) {
    return;
  }
  const text = dialog.querySelector('[data-message]');
  if (text && message) {
    text.textContent = message;
  }
  openDialog(dialog, event);
  const login = dialog.querySelector<HTMLButtonElement>('[data-login]');
  if (login) {
    login.focus();
    return;
  }
  const title = dialog.querySelector('h2');
  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}

export function selectSection() {
  const section =
    location.hash === '#security' || location.hash === '#parcels'
      ? location.hash.slice(1)
      : 'profile';
  document.querySelectorAll<HTMLElement>('#account-page [data-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== section;
  });
  document.querySelectorAll<HTMLElement>('#account-page [data-section]').forEach((link) => {
    if (link.dataset.section === section) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

export function show(selector: string, visible: boolean, root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>(selector).forEach((element) => {
    element.toggleAttribute('hidden', !visible);
  });
}

export function renderIdentity(identity?: Identity, email?: string) {
  const name = identity?.name.trim() ?? '';
  document.querySelectorAll('[data-name]').forEach((element) => {
    element.textContent =
      identity && element.closest('#account-page') ? name || 'Мой профиль' : name;
  });
  const address = document.querySelector('#account-page [data-email]');
  if (address) {
    address.textContent = email ?? '';
  }
  show('[data-email-row]', !!email);
  renderAvatar(document, identity);
}

export function renderAvatar(root: ParentNode, identity?: Identity) {
  show('[data-avatar]', !!identity, root);
  show('[data-guest]', !identity, root);
  const initials = (identity?.name.trim() ?? '')
    .split(/\s+/, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  root.querySelectorAll<HTMLElement>('[data-initials]').forEach((element) => {
    element.textContent = initials;
    element.hidden = !initials;
  });
  show('[data-fallback]', !initials, root);
  root.querySelectorAll<HTMLImageElement>('[data-avatar] img').forEach((image) => {
    if (!identity?.avatarId || !/^[\w-]+(?:\/[\w-]+)*$/u.test(identity.avatarId)) {
      image.hidden = true;
      image.removeAttribute('src');
      return;
    }
    const url = `https://avatars.yandex.net/get-yapic/${identity.avatarId}/islands-200`;
    if (image.src === url) {
      return;
    }
    image.onload = () => {
      image.hidden = false;
    };
    image.onerror = () => {
      image.hidden = true;
    };
    image.src = url;
    image.hidden = !image.complete || !image.naturalWidth;
  });
}
