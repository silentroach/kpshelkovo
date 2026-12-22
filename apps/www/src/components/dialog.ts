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

export function openDialog(dialog: HTMLDialogElement, event?: MouseEvent) {
  if (dialog.open) {
    return;
  }
  // Safari не фокусирует кнопку по клику. showModal запомнит её для возврата.
  if (event?.target instanceof Element) {
    event.target.closest('button')?.focus({ preventScroll: true });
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
