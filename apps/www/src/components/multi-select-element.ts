export function syncMultiSelectLabel(
  trigger: HTMLButtonElement,
  label: string,
  selection: readonly string[]
) {
  if (selection.length > 1) {
    const summary = `${label}: ${selection.length}`;
    trigger.textContent = summary;
    trigger.ariaLabel = `${summary} (${selection.join(', ')})`;
  } else {
    trigger.textContent = selection[0] ?? label;
    trigger.ariaLabel = selection[0] ? `${label}: ${selection[0]}` : label;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-multi-select')) {
  class MultiSelect extends HTMLElement {
    private controller?: AbortController;
    private dismissal?: AbortController;

    public connectedCallback() {
      const trigger = this.querySelector<HTMLButtonElement>('.ui-select');
      const panel = this.querySelector('fieldset');
      const label = panel?.querySelector('legend')?.textContent;
      if (!trigger || !panel || !label) {
        return;
      }

      this.controller = new AbortController();
      const listeners = { signal: this.controller.signal };
      const reveal = () => panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });

      const update = () => {
        const selection = Array.from(
          panel.querySelectorAll('input:checked + span'),
          (span) => span.textContent
        );
        syncMultiSelectLabel(trigger, label, selection);
        if (!panel.hidden) {
          reveal();
        }
      };

      const close = () => {
        this.dismissal?.abort();
        panel.hidden = true;
        trigger.ariaExpanded = 'false';
      };

      const finish = () => {
        close();
        trigger.focus();
      };

      const closeOutside = (event: Event) => {
        if (event.composedPath().includes(this)) {
          return;
        }
        close();
        if (document.activeElement === document.body) {
          trigger.focus({ preventScroll: true });
        }
      };

      const onKeydown = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') {
          return;
        }
        event.preventDefault();
        finish();
      };

      const toggle = () => {
        if (!panel.hidden) {
          return close();
        }
        panel.hidden = false;
        trigger.ariaExpanded = 'true';
        panel.scrollTop = 0;
        reveal();

        this.dismissal = new AbortController();
        const { signal } = this.dismissal;
        document.addEventListener('click', closeOutside, {
          signal,
          capture: true
        });
        document.addEventListener('focusin', closeOutside, { signal });
        document.addEventListener('keydown', onKeydown, { signal });
      };

      const clear = () => {
        const checked = panel.querySelectorAll<HTMLInputElement>('input:checked');
        if (!checked.length) {
          return;
        }
        for (const input of checked) {
          input.checked = false;
        }
        panel.dispatchEvent(new Event('change', { bubbles: true }));
      };

      close();
      update();
      trigger.addEventListener('click', toggle, listeners);
      panel.addEventListener('change', update, listeners);
      panel.querySelector('[data-clear]')?.addEventListener('click', clear, listeners);
      panel.querySelector('[data-done]')?.addEventListener('click', finish, listeners);
    }

    public disconnectedCallback() {
      this.dismissal?.abort();
      this.controller?.abort();
    }
  }
  customElements.define('ui-multi-select', MultiSelect);
}
