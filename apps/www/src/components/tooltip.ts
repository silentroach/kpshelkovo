if (typeof customElements !== 'undefined' && !customElements.get('ui-tooltip')) {
  let dismissActive: (() => void) | undefined;

  class Tooltip extends HTMLElement {
    private controller?: AbortController;
    private dismissal?: AbortController;

    public connectedCallback() {
      const trigger = this.firstElementChild;
      const tip = this.querySelector<HTMLElement>(':scope > [role="tooltip"]');
      if (!(trigger instanceof HTMLElement) || !tip || trigger === tip) {
        return;
      }

      this.controller = new AbortController();
      const listeners = { signal: this.controller.signal };
      let hovered = false;

      const close = () => {
        this.dismissal?.abort();
        if (dismissActive === close) {
          dismissActive = undefined;
        }
        if (tip.matches(':popover-open')) {
          tip.hidePopover();
        }
      };

      const position = (event?: Event) => {
        const anchor = trigger.getBoundingClientRect();
        const { clientWidth, clientHeight } = document.documentElement;
        const scroller = event?.target;
        const bounds =
          scroller instanceof Element && scroller.contains(trigger)
            ? scroller.getBoundingClientRect()
            : undefined;
        if (
          anchor.bottom <= Math.max(0, bounds?.top ?? 0) ||
          anchor.top >= Math.min(clientHeight, bounds?.bottom ?? clientHeight) ||
          anchor.right <= Math.max(0, bounds?.left ?? 0) ||
          anchor.left >= Math.min(clientWidth, bounds?.right ?? clientWidth)
        ) {
          close();
          return;
        }
        const { width, height } = tip.getBoundingClientRect();
        const center = anchor.left + (anchor.width - width) / 2;
        const above = anchor.top - height;
        const top = above >= 8 ? above : anchor.bottom;
        tip.style.left = `${Math.max(8, Math.min(center, clientWidth - width - 8))}px`;
        tip.style.top = `${Math.max(8, Math.min(top, clientHeight - height - 8))}px`;
      };

      const open = () => {
        if (dismissActive === close) {
          return;
        }
        dismissActive?.();
        tip.showPopover();
        dismissActive = close;
        this.dismissal = new AbortController();
        const { signal } = this.dismissal;
        position();
        window.addEventListener('resize', position, { signal });
        document.addEventListener('scroll', position, {
          signal,
          capture: true
        });
        document.addEventListener(
          'pointerdown',
          (event) => {
            if (!event.composedPath().includes(this)) {
              close();
            }
          },
          { signal, capture: true }
        );
        document.addEventListener(
          'keydown',
          (event) => {
            if (event.key !== 'Escape') {
              return;
            }
            event.preventDefault();
            close();
          },
          { signal }
        );
      };

      this.controller.signal.addEventListener('abort', close);
      this.addEventListener(
        'pointerenter',
        (event) => {
          if (event.pointerType === 'touch') {
            return;
          }
          hovered = true;
          open();
        },
        listeners
      );
      this.addEventListener(
        'pointerleave',
        (event) => {
          if (event.pointerType === 'touch') {
            return;
          }
          hovered = false;
          if (document.activeElement !== trigger) {
            close();
          }
        },
        listeners
      );
      trigger.addEventListener('focus', open, listeners);
      trigger.addEventListener(
        'blur',
        () => {
          if (!hovered) {
            close();
          }
        },
        listeners
      );
      if (this.hasAttribute('data-open-on-click')) {
        trigger.addEventListener('click', open, listeners);
      }
    }

    public disconnectedCallback() {
      this.controller?.abort();
    }
  }

  customElements.define('ui-tooltip', Tooltip);
}
