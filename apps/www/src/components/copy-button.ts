import { clearToast, showToast } from './toast';

let latestAttempt = 0;

class CopyButton extends HTMLElement {
  public connectedCallback() {
    const button = this.querySelector('button');
    const manual = this.querySelector('label');
    const input = this.querySelector('input');
    if (!button || !manual || !input) {
      return;
    }

    button.hidden = false;
    manual.hidden = true;
    input.onfocus = () => input.select();
    button.onclick = async () => {
      const attempt = ++latestAttempt;
      clearToast();
      const value = button.value;
      const isCurrent = () =>
        attempt === latestAttempt &&
        button.isConnected &&
        button.value === value &&
        !button.closest('dialog:not([open])');
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        if (!isCurrent()) {
          return;
        }
        input.value = value;
        manual.hidden = false;
        showToast(this, 'Не удалось скопировать. Скопируйте текст вручную.');
        return;
      }
      if (!isCurrent()) {
        return;
      }
      manual.hidden = true;
      showToast(this, button.dataset.success ?? 'Скопировано');
    };
  }
}

customElements.define('ui-copy-button', CopyButton);
