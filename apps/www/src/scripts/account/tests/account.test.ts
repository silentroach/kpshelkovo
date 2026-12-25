// @vitest-environment happy-dom

import { navigate } from 'astro:transitions/client';
import { afterEach, expect, it, vi } from 'vitest';

import { remember } from '../cache';
import { cacheKey, deletionKey, expire, marker } from '../session';
import { renderIdentity } from '../view';

vi.mock('astro:transitions/client', () => ({ navigate: vi.fn() }));

const request = vi.fn<typeof fetch>();
const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click();

async function startPage(content: string, signed = true) {
  document.body.innerHTML = `
    <button data-account-trigger></button>
    <div id="account-menu" popover><button data-logout></button></div>
    <dialog id="account-notice"><p data-message></p></dialog>
    ${content}`;
  // В happy-dom нет Popover API. Само меню проверяем в браузере.
  Object.assign(document.getElementById('account-menu')!, { hidePopover: vi.fn() });
  if (signed) {
    document.cookie = '__Host-sm=marker01; Secure; Path=/';
  }
  vi.stubGlobal('fetch', request);
  await import('../index');
  document.dispatchEvent(new Event('astro:page-load'));
}

async function openPage(content = '') {
  await startPage(content);
  await ready();
}

async function ready() {
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-account-trigger]')?.disabled).toBe(
      false
    )
  );
}

const profilePage = `<main id="account-page">
  <h1 tabindex="-1"></h1>
  <nav data-account-nav hidden></nav>
  <section data-pending hidden><button data-deletion="cancel"></button></section>
  <div data-signed hidden>
  <section data-panel="profile"></section></div></main>`;
const securityPage = `<main id="account-page"><div data-signed hidden>
  <section data-panel="security"><button data-start-deletion></button></section></div>
  <section data-pending hidden><button data-deletion="cancel"></button></section></main>
  <dialog id="account-deletion"><button data-deletion="confirm"></button></dialog>`;

function swap(path: string, content: string) {
  const newDocument = document.implementation.createHTMLDocument();
  newDocument.body.innerHTML = content;
  document.dispatchEvent(Object.assign(new Event('astro:before-swap'), { newDocument }));
  history.replaceState({}, '', path);
  document.getElementById('account-deletion')?.remove();
  document.getElementById('account-page')!.outerHTML = newDocument.body.innerHTML;
  document.dispatchEvent(new Event('astro:after-swap'));
  document.dispatchEvent(new Event('astro:page-load'));
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  expire();
  request.mockReset();
  vi.mocked(navigate).mockReset();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('сохраняет сегменты идентификатора фото и выводит изменённое в кеше имя как текст', () => {
  document.body.innerHTML = '<span data-name></span><span data-avatar><img alt=""></span>';
  renderIdentity({ name: '<b>Имя</b>', avatarId: '123/abc-456' });
  expect(document.querySelector('[data-name]')?.textContent).toBe('<b>Имя</b>');
  expect(document.querySelector('img')?.getAttribute('src')).toBe(
    'https://avatars.yandex.net/get-yapic/123/abc-456/islands-200'
  );
  renderIdentity({ name: '', avatarId: '../other' });
  expect(document.querySelector('img[src]')).toBeNull();
});

it('восстанавливает шапку сразу после замены страницы и не показывает прежний аккаунт при смене маркера', async () => {
  remember('marker01', { name: 'Иван', avatarId: '123/photo' });
  await openPage('<span data-avatar hidden><img alt=""></span>');
  const avatar = document.querySelector<HTMLImageElement>('[data-avatar] img')!;
  document.dispatchEvent(new Event('astro:before-swap'));
  document.dispatchEvent(new Event('astro:after-swap'));
  expect(avatar.getAttribute('src')).toContain('/123/photo/');
  expect(request).not.toHaveBeenCalled();

  document.dispatchEvent(new Event('astro:before-swap'));
  document.cookie = '__Host-sm=marker02; Secure; Path=/';
  request.mockResolvedValueOnce(Response.json({ firstName: 'Анна' }));
  document.dispatchEvent(new Event('astro:after-swap'));
  expect(avatar.hasAttribute('src')).toBe(false);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
});

it('после 401 предлагает повторный вход и прекращает проверку сессии на публичных страницах', async () => {
  remember('marker01', { name: 'Иван' });
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await openPage(
    '<main id="account-page"><div data-unsigned hidden><p data-expired hidden></p></div></main>'
  );
  expect(
    document.querySelector('[data-unsigned]:not([hidden]) [data-expired]:not([hidden])')
  ).toBeTruthy();
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  expect(marker()).toBeUndefined();

  document.dispatchEvent(new Event('astro:before-swap'));
  document.getElementById('account-page')?.remove();
  document.dispatchEvent(new Event('astro:page-load'));
  expect(document.querySelector<HTMLButtonElement>('[data-account-trigger]')?.disabled).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
});

it('при отмене подтверждения не отправляет команду, а при сбое сохраняет возможность выйти', async () => {
  history.replaceState({}, '', '/profile/security/');
  request
    .mockResolvedValueOnce(Response.json({ csrfToken: 'token' }))
    .mockRejectedValueOnce(new TypeError());
  await openPage(`
    <main id="account-page">
      <button data-confirm></button>
      <section data-panel="security"></section>
    </main>
    <dialog id="account-confirm"><button data-logout-all></button></dialog>`);
  click('[data-confirm]');
  const dialog = document.querySelector<HTMLDialogElement>('#account-confirm');
  expect(dialog?.open).toBe(true);
  dialog?.close();
  expect(request).toHaveBeenCalledTimes(1);
  click('[data-confirm]');
  click('[data-logout-all]');
  await vi.waitFor(() => expect(document.querySelector('#account-notice[open]')).toBeTruthy());
  expect(document.querySelector('[data-logout-all]:disabled')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it('пока удаление можно отменить, скрывает профиль на прямой ссылке и при возврате', async () => {
  remember('marker01', { name: 'Иван' });
  const pending = () => Response.json({ pending: true, csrfToken: 'token' });
  request.mockResolvedValueOnce(pending()).mockResolvedValueOnce(pending());
  history.replaceState({}, '', '/profile/security/');
  await openPage(securityPage);
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pageshow'));
  await ready();
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
  expect(document.querySelector('[data-pending]:not([hidden])')).toBeTruthy();
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  click('[data-deletion="cancel"]');
  await vi.waitFor(() => expect(document.querySelector('#account-notice[open]')).toBeTruthy());
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenLastCalledWith(
    '/api/v1/deletion',
    expect.objectContaining({ method: 'DELETE' })
  );
});

it('перед переходом в Яндекс предлагает оставить аккаунт и ждёт согласия', async () => {
  request.mockResolvedValueOnce(Response.json({ csrfToken: 'token' }));
  await openPage(`<main id="account-page"><button data-start-deletion></button></main>
    <dialog id="account-deletion-start"><div class="content"><form method="dialog">
      <button type="submit"></button><button type="button" data-deletion="verify"></button>
    </form></div></dialog>`);
  click('[data-start-deletion]');
  expect(document.activeElement).toBe(document.querySelector('button[type="submit"]'));
  expect(request).toHaveBeenCalledTimes(1);
});

it.each(['/profile/', '/profile/parcels/'])(
  'после отмены удаления на %s открывает профиль',
  async (path) => {
    history.replaceState({}, '', path);
    request
      .mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'limited' }))
      .mockImplementationOnce(async () => {
        document.cookie = '__Host-sm=marker02; Secure; Path=/';
        return new Response(null, { status: 204 });
      })
      .mockResolvedValueOnce(profile());
    vi.mocked(navigate).mockImplementationOnce(async (url) => swap(url, profilePage));
    await openPage(path === '/profile/' ? profilePage : parcelsPage);
    click('[data-deletion="cancel"]');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-signed]:not([hidden])')).toBeTruthy()
    );
    if (path === '/profile/') {
      expect(navigate).not.toHaveBeenCalled();
    } else {
      expect(document.activeElement).toBe(document.querySelector('#account-page h1'));
    }
    expect(request).toHaveBeenCalledTimes(3);
  }
);

it('при уходе во время отмены удаления не возвращает пользователя в кабинет', async () => {
  history.replaceState({}, '', '/profile/security/');
  const pending = Promise.withResolvers<Response>();
  request
    .mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'limited' }))
    .mockReturnValueOnce(pending.promise);
  await openPage(securityPage);
  click('[data-deletion="cancel"]');
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  window.dispatchEvent(new Event('pagehide'));
  expect(request.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  document.cookie = '__Host-sm=marker02; Secure; Path=/';
  pending.resolve(new Response(null, { status: 204 }));
  const button = document.querySelector<HTMLButtonElement>('[data-deletion="cancel"]')!;
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  expect(navigate).not.toHaveBeenCalled();
});

it('при возврате на страницу безопасности ждёт подтверждения, после отмены открывает профиль', async () => {
  const grant = 'x'.repeat(43);
  history.replaceState({}, '', '/profile/security/');
  sessionStorage.setItem(deletionKey, grant);
  request.mockResolvedValueOnce(Response.json({ csrfToken: 'token' }));
  await openPage(securityPage);
  expect(document.querySelector('#account-deletion[open]')).toBeTruthy();
  expect(sessionStorage.getItem(deletionKey)).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  request
    .mockImplementationOnce(async () => {
      document.cookie = '__Host-sm=marker02; Secure; Path=/';
      return new Response(null, { status: 204 });
    })
    .mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'limited' }));
  click('[data-deletion="confirm"]');
  await vi.waitFor(() =>
    expect(document.querySelector('[data-pending]:not([hidden])')).toBeTruthy()
  );
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
  expect(request).toHaveBeenNthCalledWith(
    2,
    '/api/v1/deletion',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ grant }) })
  );
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  request
    .mockImplementationOnce(async () => {
      document.cookie = '__Host-sm=marker03; Secure; Path=/';
      return new Response(null, { status: 204 });
    })
    .mockResolvedValueOnce(Response.json({ csrfToken: 'restored' }));
  vi.mocked(navigate).mockImplementationOnce(async (url) => swap(url, profilePage));
  click('[data-deletion="cancel"]');
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-signed]:not([hidden]) [data-panel="profile"]:not([hidden])')
    ).toBeTruthy()
  );
  expect(navigate).toHaveBeenLastCalledWith('/profile/', { history: 'replace' });
  expect(document.activeElement).toBe(document.querySelector('#account-page h1'));
  expect(document.querySelector('[data-pending]:not([hidden]),dialog[open]')).toBeNull();
  expect(request).toHaveBeenNthCalledWith(
    4,
    '/api/v1/deletion',
    expect.objectContaining({ method: 'DELETE', headers: { 'X-CSRF-Token': 'limited' } })
  );
});

it('при устаревшем подтверждении оставляет проверку доступной и не повторяет отправку', async () => {
  history.replaceState(null, '', '/profile/security/');
  sessionStorage.setItem(deletionKey, 'x'.repeat(43));
  request
    .mockResolvedValueOnce(Response.json({ csrfToken: 'token' }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }));
  await openPage(securityPage);
  click('[data-deletion="confirm"]');
  await vi.waitFor(() => expect(document.querySelector('#account-notice[open]')).toBeTruthy());
  const verify = document.querySelector<HTMLButtonElement>(
    '[data-signed]:not([hidden]) [data-start-deletion]'
  );
  expect(verify?.disabled).toBe(false);
  expect(request).toHaveBeenCalledTimes(2);
  expect(marker()).toBe('marker01');
});

it('выходит на публичной странице без перехода и не запрашивает сессию после выхода', async () => {
  history.replaceState(null, '', '/news/#item');
  request
    .mockResolvedValueOnce(Response.json({ firstName: 'Иван' }))
    .mockResolvedValueOnce(Response.json({ csrfToken: 'token' }))
    .mockImplementationOnce(async () => {
      expire();
      return new Response(null, { status: 204 });
    });
  await openPage();
  expect(document.querySelector('[data-account-trigger]')?.getAttribute('aria-expanded')).toBe(
    'false'
  );
  click('[data-logout]');
  await vi.waitFor(() =>
    expect(document.querySelector('[data-account-trigger]')?.getAttribute('aria-haspopup')).toBe(
      'dialog'
    )
  );
  expect(location.href).toContain('/news/#item');
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pageshow'));
  expect(request).toHaveBeenCalledTimes(3);
});

const parcelsPage = `<main id="account-page"><div data-unsigned hidden></div><div data-signed hidden>
  <section data-panel="parcels">
    <p data-ownership-status></p>
    <button data-ownership-retry hidden></button>
    <div data-ownership></div>
  </section>
</div><nav data-account-nav hidden></nav>
<section data-pending hidden><button data-deletion="cancel"></button></section></main>`;
const profile = () => Response.json({ csrfToken: 'token' });
const unlink = 'button[aria-haspopup="dialog"]';
const list = (status = 'pending') =>
  Response.json({
    exhaustedCodes: ['SHF-A1'],
    settlements: [],
    requests: [{ number: 'K7M4XT', status, target: { code: 'SHF-A1' } }]
  });
const parcelsPath = '/profile/parcels/';

it('гостю на странице участков предлагает вход без запроса списка', async () => {
  history.replaceState({}, '', parcelsPath);
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await startPage(parcelsPage, false);
  await ready();
  expect(document.querySelector('[data-unsigned]:not([hidden])')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it('после закрытия подтверждения и возврата на страницу не использует разрешение повторно', async () => {
  history.replaceState({}, '', '/profile/');
  sessionStorage.setItem(deletionKey, 'x'.repeat(43));
  request.mockImplementation(async () => profile());
  await openPage(profilePage);
  swap('/profile/security/', securityPage);
  await ready();
  document.querySelector<HTMLDialogElement>('#account-deletion[open]')!.close();
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pageshow'));
  await ready();
  expect(document.querySelector('dialog[open]')).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls.every(([url]) => url === '/api/v1/profile')).toBe(true);
});

it('при переходе сохраняет меню до ответа, но скрывает его при потере сессии', async () => {
  history.replaceState({}, '', '/profile/');
  const pending = Promise.withResolvers<Response>();
  request.mockResolvedValueOnce(profile()).mockReturnValueOnce(pending.promise);
  await openPage(profilePage);
  swap(parcelsPath, parcelsPage);
  expect(document.querySelector('[data-account-nav]:not([hidden])')).toBeTruthy();
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
  pending.resolve(new Response(null, { status: 401 }));
  await ready();
  expect(document.querySelector('[data-account-nav][hidden]')).toBeTruthy();
});

it('открывает заявки после профиля, очищает при уходе и обновляет при возврате', async () => {
  history.replaceState({}, '', '/profile/');
  request
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list())
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list('confirmed'));
  await openPage(profilePage);
  expect(request).toHaveBeenCalledTimes(1);
  swap(parcelsPath, parcelsPage);
  const root = document.querySelector('[data-ownership]')!;
  await vi.waitFor(() => expect(root.textContent).toContain('K7M-4XT'));
  swap('/profile/security/', securityPage);
  expect(root.childElementCount).toBe(0);
  await ready();
  swap(parcelsPath, parcelsPage);
  await vi.waitFor(() => expect(document.querySelector(`[data-ownership] ${unlink}`)).toBeTruthy());
  expect(document.body.textContent).not.toContain('K7M-4XT');
  expect(request).toHaveBeenCalledTimes(6);
  expect(JSON.stringify(sessionStorage)).not.toContain('K7M');
});

it.each(['profile', 'ownership'])(
  'при уходе отменяет запрос %s и игнорирует поздний ответ',
  async (resource) => {
    history.replaceState({}, '', parcelsPath);
    const pending = Promise.withResolvers<Response>();
    if (resource === 'ownership') {
      request.mockResolvedValueOnce(profile());
    }
    request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(profile());
    await startPage(parcelsPage);
    await vi.waitFor(() => expect(request.mock.lastCall?.[0]).toBe(`/api/v1/${resource}`));
    const signal = request.mock.lastCall?.[1]?.signal;
    swap('/profile/', profilePage);
    expect(signal?.aborted).toBe(true);
    pending.resolve(
      resource === 'ownership' ? list() : Response.json({ pending: true, csrfToken: 'old' })
    );
    await ready();
    expect(document.querySelector('[data-signed]:not([hidden])')).toBeTruthy();
  }
);

it('не показывает запоздалый ответ, если маркер изменился во время чтения списка', async () => {
  history.replaceState({}, '', parcelsPath);
  request.mockResolvedValueOnce(profile()).mockImplementationOnce(async () => {
    document.cookie = '__Host-sm=marker02; Secure; Path=/';
    return list();
  });
  await openPage(parcelsPage);
  await vi.waitFor(() => expect(document.querySelector('#account-notice[open]')).toBeTruthy());
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
  expect(document.body.textContent).not.toContain('K7M');
});

it('при возврате фокуса в незакрытое окно кабинета убирает заявки прежнего аккаунта', async () => {
  history.replaceState({}, '', parcelsPath);
  request.mockResolvedValueOnce(profile()).mockResolvedValueOnce(list());
  await openPage(parcelsPage);
  const root = document.querySelector('[data-ownership]')!;
  await vi.waitFor(() => expect(root.querySelector('ui-copy-button')).toBeTruthy());
  window.dispatchEvent(new Event('focus'));
  expect(request).toHaveBeenCalledTimes(2);
  document.cookie = '__Host-sm=marker02; Secure; Path=/';
  request.mockResolvedValueOnce(profile()).mockResolvedValueOnce(list('confirmed'));
  window.dispatchEvent(new Event('focus'));
  expect(root.childElementCount).toBe(0);
  await vi.waitFor(() => expect(root.querySelector(unlink)).toBeTruthy());
  expect(root.textContent).not.toContain('K7M-4XT');
});

it.each(['сбоя', 'отмены'])(
  'при смене сеанса во время %s проверки кода убирает прежние заявки',
  async (outcome) => {
    history.replaceState({}, '', parcelsPath);
    request
      .mockResolvedValueOnce(profile())
      .mockResolvedValueOnce(list())
      .mockImplementationOnce(async (_, init) => {
        document.cookie = '__Host-sm=marker02; Secure; Path=/';
        if (outcome === 'отмены') {
          return new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          });
        }
        return new Response(null, { status: 503 });
      });
    await openPage(parcelsPage);
    const root = document.querySelector('[data-ownership]')!;
    await vi.waitFor(() => expect(root.textContent).toContain('K7M-4XT'));
    const field = root.querySelector<HTMLInputElement>('input[role=combobox]')!;
    field.value = 'SHR-V1';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    if (outcome === 'отмены') {
      field.value = 'V1';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await vi.waitFor(() => expect(root.childElementCount).toBe(0));
    expect(document.querySelector('#account-notice[open]')).toBeTruthy();
  }
);

it('не копирует старый номер, если сеанс сменился в открытом окне', async () => {
  history.replaceState({}, '', parcelsPath);
  request.mockResolvedValueOnce(profile()).mockResolvedValueOnce(list());
  await openPage(parcelsPage);
  const root = document.querySelector('[data-ownership]')!;
  await vi.waitFor(() => expect(root.querySelector('ui-copy-button')).toBeTruthy());
  using write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  document.cookie = '__Host-sm=marker02; Secure; Path=/';
  click('ui-copy-button button');
  expect(write).not.toHaveBeenCalled();
  expect(root.childElementCount).toBe(0);
});

it.each(['уходе из раздела', 'смене сеанса'])(
  'при %s закрывает диалог и не снимает прежнюю привязку',
  async (reason) => {
    history.replaceState({}, '', parcelsPath);
    request.mockResolvedValueOnce(profile()).mockResolvedValueOnce(list('confirmed'));
    await openPage(parcelsPage);
    const root = document.querySelector('[data-ownership]')!;
    await vi.waitFor(() => expect(root.querySelector(unlink)).toBeTruthy());
    click(`[data-ownership] ${unlink}`);
    const dialog = root.querySelector<HTMLDialogElement>('dialog[open]')!;
    const confirm = dialog.querySelector<HTMLButtonElement>('button[type=button]')!;
    if (reason === 'смене сеанса') {
      document.cookie = '__Host-sm=marker02; Secure; Path=/';
      confirm.click();
      expect(document.querySelector('#account-notice[open]')).toBeTruthy();
    } else {
      document.dispatchEvent(new Event('astro:before-swap'));
    }
    expect(dialog.open).toBe(false);
    expect(root.childElementCount).toBe(0);
    confirm.click();
    expect(request).toHaveBeenCalledTimes(2);
  }
);

it('проверяет только полный код в теле запроса и отклоняет ответ по другому участку', async () => {
  history.replaceState({}, '', parcelsPath);
  request
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list())
    .mockResolvedValueOnce(
      Response.json({ parcel: { code: 'SHR-V1', aliases: [], version: 'a'.repeat(16) } })
    );
  await openPage(parcelsPage);
  const field = await vi.waitFor(() => {
    const input = document.querySelector<HTMLInputElement>('[data-ownership] [role=combobox]');
    expect(input).toBeTruthy();
    return input!;
  });
  for (const value of ['V1', 'shr-v19']) {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await vi.waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenLastCalledWith(
    '/api/v1/ownership/parcel',
    expect.objectContaining({
      method: 'POST',
      body: '{"code":"SHR-V19"}',
      headers: { 'X-CSRF-Token': 'token', 'Content-Type': 'application/json' }
    })
  );
  expect(document.querySelector('[data-ownership] button[type=submit]:enabled')).toBeNull();
});

it('при ожидании удаления прямая ссылка на участки не запрашивает список', async () => {
  history.replaceState({}, '', parcelsPath);
  request.mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'limited' }));
  await openPage(parcelsPage);
  expect(request).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
});

it.each([404, 503, 200])(
  'после сбоя загрузки (%i) позволяет обновить заявки без повторного входа',
  async (status) => {
    history.replaceState({}, '', parcelsPath);
    request
      .mockResolvedValueOnce(profile())
      .mockResolvedValueOnce(Response.json({ requests: [] }, { status }))
      .mockResolvedValueOnce(list());
    await openPage(parcelsPage);
    const retry = document.querySelector<HTMLButtonElement>('[data-ownership-retry]')!;
    await vi.waitFor(() => expect(retry.hidden).toBe(false));
    retry.click();
    await vi.waitFor(() => expect(document.querySelector('[data-ownership] form')).toBeTruthy());
    expect(retry.hidden).toBe(true);
    expect(document.querySelector('[data-signed]:not([hidden])')).toBeTruthy();
  }
);

const cancel = '[data-ownership] button[aria-label^="Отменить"]';

it('при конфликте отмены показывает действующую привязку без повторной команды', async () => {
  history.replaceState({}, '', parcelsPath);
  request
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list())
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(list('confirmed'));
  await openPage(parcelsPage);
  await vi.waitFor(() => expect(document.querySelector(cancel)).toBeTruthy());
  click(cancel);
  await vi.waitFor(() => expect(document.querySelector(`[data-ownership] ${unlink}`)).toBeTruthy());
  expect(document.querySelector(cancel)).toBeNull();
  expect(document.querySelector('[data-ownership] > [role=status]')?.textContent).toMatch(/статус/);
  expect(request).toHaveBeenCalledTimes(4);
});

it('после потери ответа на отмену перечитывает список без повтора команды', async () => {
  history.replaceState({}, '', parcelsPath);
  request
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list())
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(list());
  await openPage(parcelsPage);
  await vi.waitFor(() => expect(document.querySelector(cancel)).toBeTruthy());
  click(cancel);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(4));
  expect(request).toHaveBeenNthCalledWith(
    3,
    '/api/v1/ownership/requests/K7M4XT',
    expect.objectContaining({
      method: 'DELETE',
      body: undefined,
      headers: { 'X-CSRF-Token': 'token' }
    })
  );
  expect(request).toHaveBeenLastCalledWith(
    '/api/v1/ownership',
    expect.objectContaining({ method: 'GET' })
  );
  expect(document.querySelector(cancel)).toBeTruthy();
});
