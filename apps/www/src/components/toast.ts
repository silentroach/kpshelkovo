let active: HTMLElement | undefined;
let timer: number | undefined;

export function clearToast() {
  window.clearTimeout(timer);
  active?.closest('dialog')?.removeEventListener('close', clearToast);
  active?.replaceChildren();
  active = undefined;
}

export function showToast(container: HTMLElement, message: string) {
  const toast = container.matches('[data-toast]')
    ? container
    : container.querySelector<HTMLElement>('[data-toast]');
  if (!toast) {
    return;
  }

  clearToast();
  active = toast;
  toast.closest('dialog')?.addEventListener('close', clearToast);
  // Скринридеру нужно заметить пустой статус перед повтором того же сообщения.
  timer = window.setTimeout(() => {
    toast.textContent = message;
    timer = window.setTimeout(clearToast, 4000);
  }, 100);
}
