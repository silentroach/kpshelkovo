// В WebKit closedby="any" на касание пропускает следующий клик к кнопке под окном.
function backdrop(event: MouseEvent) {
  const dialog = event.target;
  if (!(dialog instanceof HTMLDialogElement) || !dialog.matches('.ui-dialog[open]')) {
    return;
  }
  const rect = dialog.getBoundingClientRect();
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  ) {
    return dialog;
  }
  return;
}

let pressed: HTMLDialogElement | undefined;

function rememberBackdrop(event: PointerEvent) {
  pressed = backdrop(event);
}

function restoreTrigger(dialog: HTMLDialogElement, trigger: HTMLButtonElement) {
  const root = dialog.ownerDocument;
  function restore() {
    if (
      !dialog.open &&
      root.activeElement === root.body &&
      trigger.isConnected &&
      !trigger.matches(':disabled') &&
      !trigger.closest('[inert], [hidden]')
    ) {
      trigger.focus({ preventScroll: true });
    }
  }

  if (dialog.open) {
    return;
  }
  // В WebKit при close фокус может оставаться внутри окна до конца его скрытия.
  if (dialog.contains(root.activeElement)) {
    dialog.addEventListener('focusout', () => queueMicrotask(restore), { once: true });
  } else {
    restore();
  }
}

export function openDialog(dialog: HTMLDialogElement, event?: MouseEvent) {
  if (dialog.open) {
    return;
  }
  const trigger = event?.target instanceof Element ? event.target.closest('button') : undefined;
  const root = dialog.ownerDocument;
  if (trigger && root.activeElement === root.body) {
    // Предварительный focus() в Safari оставляет клавиатурный контур после касания.
    dialog.addEventListener('close', () => restoreTrigger(dialog, trigger), { once: true });
  } else if (trigger && root.activeElement !== trigger) {
    trigger.focus({ preventScroll: true });
  }
  dialog.toggleAttribute('data-pointer', (event?.detail ?? 0) > 0);
  dialog.showModal();
  dialog.querySelector(':scope > .content')?.scrollTo(0, 0);
}

function handleClick(event: MouseEvent) {
  const start = pressed;
  pressed = undefined;
  if (start && start === backdrop(event)) {
    start.close();
    return;
  }
  if (!(event.target instanceof Element)) {
    return;
  }
  const trigger = event.target.closest('button[data-dialog-open][aria-controls]');
  const id = trigger?.getAttribute('aria-controls');
  if (!id) {
    return;
  }
  const dialog = event.target.ownerDocument.getElementById(id);
  if (dialog instanceof HTMLDialogElement) {
    openDialog(dialog, event);
  }
}

// Одинаковые обработчики регистрируются один раз для всех экземпляров Astro и Svelte.
export function setupDialogs(root: Document) {
  root.addEventListener('pointerdown', rememberBackdrop);
  root.addEventListener('click', handleClick);
}
