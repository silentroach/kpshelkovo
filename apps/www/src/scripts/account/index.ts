import { navigate } from 'astro:transitions/client';

import { Changed, Expired, expire, forget, marker } from './session';
import type { Account, AccountState } from './types';
import { renderAvatar, renderIdentity, show, showDialog } from './view';

const unavailable = 'Личный кабинет временно недоступен.';
const changed = 'Не удалось проверить сеанс. Обновите страницу.';
const retryVerification =
  'Не удалось подтвердить Яндекс ID. Повторите проверку с тем же аккаунтом Яндекса, с которым вошли на сайт.';

function render(
  context: AccountState,
  state: 'loading' | 'guest' | 'expired' | 'offline' | 'signed',
  data?: Account
) {
  context.account = data;
  if (context.profile) {
    syncOwnership(context);
  }
  const notice = state === 'offline' ? unavailable : '';
  context.notice = notice;
  renderIdentity(data, data?.email);
  show('[data-loading]', state === 'loading');
  if (state !== 'loading') {
    show('[data-account-nav]', !!data && !data.pending);
  }
  show('[data-signed]', !!data && !data.pending);
  show('[data-pending]', !!data?.pending);
  show('[data-unsigned]', state === 'guest' || state === 'expired');
  show('[data-offline]', state === 'offline');
  show('[data-expired]', state === 'expired');
  show('[data-intro]', state !== 'expired');
  context.triggers.forEach((button) => {
    button.disabled = state === 'loading';
    button.title = data ? 'Меню профиля' : notice ? 'Кабинет недоступен' : 'Войти';
    button.setAttribute('aria-label', button.title);
    button.setAttribute(
      'aria-controls',
      data ? 'account-menu' : notice ? 'account-notice' : 'account-login'
    );
    button.popoverTargetElement = data ? context.menu : null;
    if (data) {
      button.removeAttribute('aria-haspopup');
      button.setAttribute('aria-expanded', 'false');
    } else {
      button.setAttribute('aria-haspopup', 'dialog');
      button.removeAttribute('aria-expanded');
    }
  });
}

function stale(state: AccountState) {
  forget();
  render(state, 'offline');
  state.notice = changed;
  showDialog('account-notice', undefined, changed);
}

function handleError(state: AccountState, error: unknown, onFailure: () => void) {
  if (state.signal.aborted) {
    return;
  }
  if (error instanceof Changed || marker() !== state.expected) {
    return stale(state);
  }
  if (error instanceof Expired) {
    expire();
    render(state, state.expected ? 'expired' : 'guest');
    state.expected = undefined;
    return;
  }
  onFailure();
}

function syncOwnership(state: AccountState) {
  const token = state.account?.csrfToken;
  if (state.signal.aborted || !token || state.account?.pending) {
    state.ownership?.abort();
    state.ownership = undefined;
    return;
  }
  if (state.ownership) {
    return;
  }
  const root = document.querySelector<HTMLElement>('[data-ownership]');
  const status = document.querySelector<HTMLElement>('[data-ownership-status]');
  const retry = document.querySelector<HTMLButtonElement>('[data-ownership-retry]');
  if (!root || !status || !retry) {
    return;
  }
  state.ownership = new AbortController();
  const { signal } = state.ownership;
  // Копирование и открытие диалога работают без запроса к API.
  const guard = (event: Event) => {
    if (marker() !== state.expected) {
      event.preventDefault();
      event.stopImmediatePropagation();
      stale(state);
    }
  };
  root.addEventListener('click', guard, { capture: true, signal });
  root.addEventListener('copy', guard, { capture: true, signal });
  const fail = (error: unknown) => {
    if (!signal.aborted) {
      handleError(state, error, () => {
        status.textContent = 'Не удалось загрузить заявки.';
        retry.hidden = false;
      });
    }
  };
  const load = async () => {
    retry.hidden = true;
    status.textContent = 'Загружаем заявки…';
    const { mountOwnership } = await import('./ownership');
    if (!signal.aborted) {
      mountOwnership(root, status, signal, token, state.expected, fail);
    }
  };
  signal.addEventListener('abort', () => {
    root.replaceChildren();
    root.inert = false;
    status.textContent = '';
    retry.hidden = true;
  });
  retry.addEventListener('click', () => void load().catch(fail), { signal });
  void load().catch(fail);
}

let loadedApi: typeof import('./api') | undefined;

async function run(
  state: AccountState,
  operation: (api: typeof import('./api')) => Promise<void>,
  onFailure: () => void,
  button?: HTMLButtonElement
) {
  if (button) {
    button.disabled = true;
  }
  try {
    // Гостю на публичной странице не нужны схемы API и кеша.
    const api = (loadedApi ??= await import('./api'));
    if (state.signal.aborted) {
      return;
    }
    api.checkSession(state.expected);
    await operation(api);
  } catch (error) {
    handleError(state, error, onFailure);
  } finally {
    if (button) {
      button.disabled = false;
    }
  }
}

function readAccount(state: AccountState, button?: HTMLButtonElement) {
  void run(
    state,
    async (api) => {
      const data = await api.readAccount(state.profile, state.signal, state.expected);
      if (!state.signal.aborted) {
        render(state, 'signed', data);
        if (
          !data.pending &&
          location.pathname === '/profile/security/' &&
          document.getElementById('account-deletion')
        ) {
          const grant = api.takeGrant();
          if (grant === 'retry') {
            showDialog('account-notice', undefined, retryVerification);
          } else if (grant) {
            state.grant = grant;
            document.querySelector<HTMLButtonElement>('[data-start-deletion]')?.focus();
            showDialog('account-deletion');
          }
        }
      }
    },
    () => render(state, 'offline'),
    button
  );
}

function login(state: AccountState, button: HTMLButtonElement) {
  const errorText = button.parentElement?.querySelector<HTMLElement>('[data-login-error]');
  if (errorText) {
    errorText.hidden = true;
  }
  void run(
    state,
    async (api) => {
      const url = await api.login(state.signal);
      if (!state.signal.aborted) {
        location.assign(url);
      }
    },
    () => {
      if (errorText) {
        errorText.textContent = 'Не удалось начать вход. Попробуйте ещё раз.';
        errorText.hidden = false;
      }
    },
    button
  );
}

function logout(state: AccountState, button: HTMLButtonElement) {
  state.menu.hidePopover();
  button.closest('dialog')?.close();
  const all = button.matches('[data-logout-all]');
  void run(
    state,
    async (api) => {
      await api.logout(all, state.signal, state.expected, state.account?.csrfToken);
      if (state.signal.aborted) {
        return;
      }
      forget();
      state.expected = undefined;
      render(state, 'guest');
      if (state.profile) {
        location.replace('/');
      }
    },
    () =>
      showDialog('account-notice', undefined, 'Не удалось подтвердить выход. Попробуйте ещё раз.'),
    button
  );
}

function deletion(state: AccountState, button: HTMLButtonElement) {
  const action = button.dataset.deletion;
  const token = state.account?.csrfToken;
  if (!token || !state.profile) {
    return;
  }
  const grant = state.grant;
  state.grant = undefined;
  button.closest('dialog')?.close();
  void run(
    state,
    async (api) => {
      if (action === 'verify') {
        const url = await api.login(state.signal, token);
        state.signal.throwIfAborted();
        api.checkSession(state.expected);
        location.assign(url);
        return;
      }
      if (action !== 'confirm' && action !== 'cancel') {
        return;
      }
      const result = await api.changeDeletion(state.signal, token, action, grant);
      state.signal.throwIfAborted();
      if (result === 'retry') {
        api.checkSession(state.expected);
        showDialog('account-notice', undefined, retryVerification);
        return;
      }
      forget();
      const previous = state.expected;
      state.expected = marker();
      if (!state.expected || state.expected === previous) {
        throw new Changed();
      }
      render(state, 'loading');
      if (action === 'cancel' && location.pathname !== '/profile/') {
        // Новая страница сама проверит восстановленную сессию.
        await navigate('/profile/', { history: 'replace' });
        if (location.pathname === '/profile/' && document.activeElement === document.body) {
          document.querySelector<HTMLElement>('#account-page h1')?.focus();
        }
        return;
      }
      const data = await api.readAccount(true, state.signal, state.expected);
      state.signal.throwIfAborted();
      if (!!data.pending !== (action === 'confirm')) {
        throw new Changed();
      }
      render(state, 'signed', data);
      document
        .querySelector<HTMLElement>(
          data.pending ? '[data-deletion="cancel"]' : '[data-section="profile"]'
        )
        ?.focus();
    },
    () => {
      if (action === 'verify') {
        showDialog('account-notice', undefined, 'Не удалось начать проверку. Попробуйте ещё раз.');
        return;
      }
      forget();
      render(state, 'offline');
      showDialog(
        'account-notice',
        undefined,
        'Не удалось узнать, прошёл ли запрос. Обновите страницу и проверьте статус в кабинете. Если потребуется, войдите снова.'
      );
    },
    button
  );
}

function bindMenu(state: AccountState) {
  const { triggers, menu, signal } = state;
  triggers.forEach((button) =>
    button.addEventListener(
      'click',
      (event) => {
        const mobile = document.querySelector<HTMLDetailsElement>('.site-header-menu');
        if (mobile) {
          mobile.open = false;
        }
        if (!state.account) {
          showDialog(state.notice ? 'account-notice' : 'account-login', event, state.notice);
          return;
        }
        if (marker() !== state.expected) {
          event.preventDefault();
          stale(state);
          return;
        }
        const rect = button.getBoundingClientRect();
        menu.style.top = `${rect.bottom + 6}px`;
        menu.style.right = `${Math.max(8, innerWidth - rect.right)}px`;
        button.focus({ preventScroll: true });
      },
      { signal }
    )
  );
  menu.addEventListener(
    'toggle',
    () => {
      const open = menu.matches(':popover-open');
      if (state.account) {
        triggers.forEach((button) => button.setAttribute('aria-expanded', String(open)));
      }
      if (open) {
        menu.querySelector('a')?.focus();
      }
    },
    { signal }
  );
}

function bindActions(state: AccountState) {
  const { signal } = state;
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : undefined;
      if (!button || button.disabled) {
        return;
      }
      if (button.matches('[data-login]')) {
        return login(state, button);
      }
      if (button.matches('[data-retry]')) {
        state.expected = marker();
        return readAccount(state, button);
      }
      if (!state.account) {
        return;
      }
      if (button.matches('[data-start-deletion]')) {
        return showDialog('account-deletion-start', event);
      }
      if (button.matches('[data-deletion]')) {
        return deletion(state, button);
      }
      if (button.matches('[data-confirm]')) {
        showDialog('account-confirm', event);
      }
      if (button.matches('[data-logout],[data-logout-all]')) {
        logout(state, button);
      }
    },
    { signal }
  );

  if (state.profile) {
    document.getElementById('account-deletion')?.addEventListener(
      'close',
      () => {
        state.grant = undefined;
      },
      { signal }
    );
  }
}

function mount(menu: HTMLElement) {
  const controller = new AbortController();
  const state: AccountState = {
    menu,
    triggers: document.querySelectorAll<HTMLButtonElement>('[data-account-trigger]'),
    profile: !!document.getElementById('account-page'),
    signal: controller.signal,
    expected: marker()
  };
  bindMenu(state);
  bindActions(state);
  const recheck = () => {
    if (!document.hidden && marker() !== state.expected) {
      forget();
      stop();
      start();
    }
  };
  document.addEventListener('visibilitychange', recheck, { signal: state.signal });
  window.addEventListener('focus', recheck, { signal: state.signal });
  if (!state.expected) {
    forget();
  }
  // При переходе Astro восстанавливаем шапку до первого кадра новой страницы.
  const cached = state.expected ? loadedApi?.cachedIdentity(state.expected) : undefined;
  if (cached && !state.profile) {
    render(state, 'signed', cached);
  } else if (state.profile || state.expected) {
    render(state, 'loading');
    if (cached) {
      state.triggers.forEach((button) => renderAvatar(button, cached));
    }
    readAccount(state);
  } else {
    render(state, 'guest');
  }

  return () => {
    controller.abort();
    menu.hidePopover();
    document
      .querySelectorAll<HTMLDialogElement>('dialog[id^="account-"][open]')
      .forEach((dialog) => dialog.close());
    render(state, 'loading');
  };
}

let dispose: (() => void) | undefined;
function start() {
  const menu = document.getElementById('account-menu');
  if (menu && !dispose) {
    dispose = mount(menu);
  }
}
function stop() {
  dispose?.();
  dispose = undefined;
}
document.addEventListener('astro:before-swap', (event) => {
  // Между разделами оставляем только меню. Данные ждут новой проверки сессии.
  if (document.querySelector('[data-account-nav]:not([hidden])')) {
    show('[data-account-nav]', true, event.newDocument);
  }
  stop();
});
document.addEventListener('astro:after-swap', start);
document.addEventListener('astro:page-load', start);
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', start);
start();
