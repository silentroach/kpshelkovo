import { syncFieldError } from './field-error';
import { parseNumberField } from './number-field';

export function syncNumberField(field: HTMLElement, value?: string) {
  const input = field.querySelector('input');
  const error = field.querySelector<HTMLElement>('.ui-field-error');
  if (!input || !error) {
    return;
  }

  const { kind } = parseNumberField(value ?? input.value, input.hasAttribute('data-integer'));
  input.dataset.state = kind;
  input.setCustomValidity(kind === 'invalid' ? error.textContent.trim() : '');
  syncFieldError(input, error);
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-number-field')) {
  class NumberField extends HTMLElement {
    public connectedCallback() {
      this.addEventListener('input', this.update);
      this.update();
    }

    private update() {
      syncNumberField(this);
    }
  }
  customElements.define('ui-number-field', NumberField);
}
