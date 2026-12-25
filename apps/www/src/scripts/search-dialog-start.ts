import { loadSearchDialog } from '@/scripts/search-dialog-loader';

declare global {
  interface Window {
    __shelkovoSearchDialogLoader?: boolean;
  }
}

const SEARCH_DIALOG_HYDRATED_ATTR = 'data-search-dialog-hydrated';
const SEARCH_DIALOG_LOAD_DELAY_MS = 200;
const SEARCH_DIALOG_LOAD_ANNOUNCEMENT_SELECTOR = '[data-search-load-announcement]';
const SEARCH_DIALOG_LOAD_MESSAGE_SELECTOR = '[data-search-load-message]';
const SEARCH_DIALOG_LOAD_STATUS_SELECTOR = '[data-search-load-status]';
const SEARCH_DIALOG_ROOT_SELECTOR = '[data-search-dialog-root]';
const SEARCH_DIALOG_SELECTOR = '[data-search-dialog]';
const SEARCH_INPUT_SELECTOR = '[data-search-input]';
const SEARCH_CLOSE_SELECTOR = '[data-search-close]';
export const SEARCH_TRIGGER_SELECTOR = '[data-search-trigger]';

let latestSearchDialogRequest = 0;
let nativeSearchDialogOpener: HTMLElement | undefined;
let nativeSearchDialogLoadTimer: number | undefined;

const clearNativeSearchDialogLoadTimer = (): void => {
  window.clearTimeout(nativeSearchDialogLoadTimer);
  nativeSearchDialogLoadTimer = undefined;
};

const setNativeSearchDialogLoadStatus = (root: HTMLElement, message: string): void => {
  const status = root.querySelector<HTMLElement>(SEARCH_DIALOG_LOAD_STATUS_SELECTOR);
  const visibleMessage = root.querySelector<HTMLElement>(SEARCH_DIALOG_LOAD_MESSAGE_SELECTOR);
  const announcement = root.querySelector<HTMLElement>(SEARCH_DIALOG_LOAD_ANNOUNCEMENT_SELECTOR);
  const hasMessage = message.length > 0;
  if (status) {
    status.hidden = !hasMessage;
  }
  if (visibleMessage) {
    visibleMessage.textContent = message;
  }
  if (announcement) {
    announcement.textContent = message;
  }
};

const requestSearchDialog = async (
  root: HTMLElement,
  opener: HTMLElement,
  requestId: number
): Promise<void> => {
  const { openSearchDialog } = await loadSearchDialog();
  const dialog = root.querySelector<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
  const input = root.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR);
  if (requestId !== latestSearchDialogRequest || !root.isConnected || !dialog?.open || !input) {
    return;
  }

  clearNativeSearchDialogLoadTimer();
  setNativeSearchDialogLoadStatus(root, '');
  openSearchDialog(root, opener, input.value);
  nativeSearchDialogOpener = undefined;
};

const loadNativeSearchDialog = (root: HTMLElement, opener: HTMLElement): void => {
  clearNativeSearchDialogLoadTimer();
  const requestId = ++latestSearchDialogRequest;
  if (!root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)) {
    nativeSearchDialogLoadTimer = window.setTimeout(() => {
      nativeSearchDialogLoadTimer = undefined;
      const dialog = root.querySelector<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
      if (
        requestId === latestSearchDialogRequest &&
        root.isConnected &&
        dialog?.open &&
        !root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)
      ) {
        setNativeSearchDialogLoadStatus(root, 'Загружаем поиск…');
      }
    }, SEARCH_DIALOG_LOAD_DELAY_MS);
  }
  void requestSearchDialog(root, opener, requestId).catch((error: unknown) => {
    const dialog = root.querySelector<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
    if (
      requestId !== latestSearchDialogRequest ||
      !root.isConnected ||
      !dialog?.open ||
      root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)
    ) {
      return;
    }

    clearNativeSearchDialogLoadTimer();
    console.error('Не удалось загрузить модуль поиска.', error);
    setNativeSearchDialogLoadStatus(root, 'Поиск не загрузился. Попробуйте обновить страницу');
  });
};

const closeNativeSearchDialog = (target: Element): void => {
  const closeButton = target.closest(SEARCH_CLOSE_SELECTOR);
  const dialog =
    target instanceof HTMLDialogElement && target.matches(SEARCH_DIALOG_SELECTOR)
      ? target
      : closeButton?.closest<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
  const root = dialog?.closest<HTMLElement>(SEARCH_DIALOG_ROOT_SELECTOR);
  if (!dialog?.open || !root || root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)) {
    return;
  }

  dialog.close();
};

const finishNativeSearchDialogClose = (dialog: HTMLDialogElement): void => {
  const root = dialog.closest<HTMLElement>(SEARCH_DIALOG_ROOT_SELECTOR);
  if (!root || root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)) {
    return;
  }

  latestSearchDialogRequest += 1;
  clearNativeSearchDialogLoadTimer();
  setNativeSearchDialogLoadStatus(root, '');
  const opener = nativeSearchDialogOpener;
  nativeSearchDialogOpener = undefined;
  const input = dialog.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR);
  if (input) {
    input.value = '';
  }
  if (opener?.isConnected) {
    opener.focus();
  }
};

export const bindSearchDialogLoader = (): void => {
  if (window.__shelkovoSearchDialogLoader) {
    return;
  }

  window.__shelkovoSearchDialogLoader = true;
  document.addEventListener('astro:before-swap', () => {
    latestSearchDialogRequest += 1;
    clearNativeSearchDialogLoadTimer();
    nativeSearchDialogOpener = undefined;
    const root = document.querySelector<HTMLElement>(SEARCH_DIALOG_ROOT_SELECTOR);
    if (!root || root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)) {
      return;
    }

    const dialog = root.querySelector<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
    if (dialog?.open) {
      dialog.close();
    }
  });
  document.addEventListener(
    'close',
    (event) => {
      if (event.target instanceof HTMLDialogElement) {
        finishNativeSearchDialogClose(event.target);
      }
    },
    true
  );
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }

    const trigger = event.target.closest(SEARCH_TRIGGER_SELECTOR);
    if (!(trigger instanceof HTMLElement)) {
      closeNativeSearchDialog(event.target);
      return;
    }

    const root = document.querySelector<HTMLElement>(SEARCH_DIALOG_ROOT_SELECTOR);
    const dialog = root?.querySelector<HTMLDialogElement>(SEARCH_DIALOG_SELECTOR);
    const input = root?.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR);
    if (!root || !dialog || !input) {
      return;
    }

    event.preventDefault();
    input.value = '';
    setNativeSearchDialogLoadStatus(root, '');
    if (!root.hasAttribute(SEARCH_DIALOG_HYDRATED_ATTR)) {
      nativeSearchDialogOpener = trigger;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    input.focus();

    loadNativeSearchDialog(root, trigger);
  });
};
