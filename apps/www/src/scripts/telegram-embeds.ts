const placeholderSelector =
  '.telegram-embed__widget > blockquote.telegram-post[data-telegram-post]';
const requested = new WeakSet<Element>();
let loading = false;

const connect = (): void => {
  const placeholders = [...document.querySelectorAll(placeholderSelector)].filter(
    (placeholder) => !requested.has(placeholder)
  );
  if (placeholders.length === 0) {
    return;
  }

  for (const placeholder of placeholders) {
    requested.add(placeholder);
  }
  if (loading) {
    return;
  }
  loading = true;

  // Telegram scans the current document each time its script runs and exposes no rescan API.
  const script = document.createElement('script');
  script.src = 'https://telegram.org/js/telegram-widget.js?24';
  script.async = true;
  // The browser runs this appended script; Astro must not run it again during navigation.
  script.dataset.astroExec = '';
  const finish = (): void => {
    loading = false;
    script.remove();
  };
  script.addEventListener(
    'load',
    () => {
      for (const frame of document.querySelectorAll<HTMLIFrameElement>(
        '.telegram-embed__widget > iframe'
      )) {
        frame.title = 'Сообщение в Telegram';
      }
      finish();
    },
    { once: true }
  );
  script.addEventListener('error', finish, { once: true });
  document.head.append(script);
};

document.addEventListener('astro:page-load', connect);
connect();

export {};
