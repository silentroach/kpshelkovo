// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from 'vitest';

import { remember } from '../cache';
import { cacheKey, deletionKey, expire, marker } from '../session';
import { renderIdentity } from '../view';

const request = vi.fn<typeof fetch>();
const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click();

async function openPage(content = '') {
  document.body.innerHTML = `
    <button data-account-trigger></button>
    <div id="account-menu" popover><button data-logout></button></div>
    <dialog id="account-notice"><p data-message></p></dialog>
    ${content}`;
  // В happy-dom нет Popover API. Само меню проверяем в браузере.
  Object.assign(document.getElementById('account-menu')!, { hidePopover: vi.fn() });
  document.cookie = '__Host-sm=marker01; Secure; Path=/';
  vi.stubGlobal('fetch', request);
  await import('../index');
  document.dispatchEvent(new Event('astro:page-load'));
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-account-trigger]')?.disabled).toBe(
      false
    )
  );
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  expire();
  request.mockReset();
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
  request
    .mockResolvedValueOnce(Response.json({ csrfToken: 'token' }))
    .mockRejectedValueOnce(new TypeError());
  await openPage(`
    <main id="account-page">
      <button data-confirm></button>
      <section data-panel="profile"></section><section data-panel="security"></section>
    </main>
    <dialog id="account-confirm"><button data-logout-all></button></dialog>`);
  history.replaceState(null, '', '/profile/#security');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(document.querySelector('[data-panel="profile"]')?.hasAttribute('hidden')).toBe(true);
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
  request.mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'token' }));
  history.replaceState(null, '', '/profile/#security');
  await openPage(`<main id="account-page">
    <div data-signed><section data-panel="security"></section></div>
    <section data-pending hidden><button data-deletion="cancel"></button></section>
  </main>`);
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  history.replaceState(null, '', '/profile/');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
  expect(document.querySelector('[data-pending]:not([hidden])')).toBeTruthy();
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  click('[data-deletion="cancel"]');
  await vi.waitFor(() => expect(document.querySelector('#account-notice[open]')).toBeTruthy());
  expect(request).toHaveBeenCalledTimes(2);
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

it('после подтверждения открывает ограниченный сеанс, после отмены — профиль без диалога', async () => {
  const grant = 'x'.repeat(43);
  history.replaceState(null, '', '/profile/#security');
  sessionStorage.setItem(deletionKey, grant);
  request.mockResolvedValueOnce(Response.json({ csrfToken: 'token' }));
  await openPage(`<main id="account-page"><div data-unsigned hidden></div>
    <div data-signed><section data-panel="profile"></section></div>
    <section data-pending hidden><button data-deletion="cancel"></button></section></main>
    <dialog id="account-deletion"><button data-deletion="confirm"></button></dialog>`);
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
  expect(document.querySelector('[data-unsigned][hidden]')).toBeTruthy();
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
  click('[data-deletion="cancel"]');
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-signed]:not([hidden]) [data-panel="profile"]:not([hidden])')
    ).toBeTruthy()
  );
  expect(location.hash).toBe('');
  expect(document.querySelector('[data-pending]:not([hidden]),dialog[open]')).toBeNull();
  expect(request).toHaveBeenNthCalledWith(
    4,
    '/api/v1/deletion',
    expect.objectContaining({ method: 'DELETE', headers: { 'X-CSRF-Token': 'limited' } })
  );
});

it('при устаревшем подтверждении оставляет проверку доступной и не повторяет отправку', async () => {
  history.replaceState(null, '', '/profile/#security');
  sessionStorage.setItem(deletionKey, 'x'.repeat(43));
  request
    .mockResolvedValueOnce(Response.json({ csrfToken: 'token' }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }));
  await openPage(`<main id="account-page"><div data-signed hidden><button data-start-deletion></button></div></main>
    <dialog id="account-deletion"><button data-deletion="confirm"></button></dialog>`);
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

const parcelsPage = `<main id="account-page"><div data-signed>
  <section data-panel="parcels" hidden>
    <p data-ownership-status></p>
    <button data-ownership-retry hidden></button>
    <div data-ownership></div>
  </section>
</div></main>`;
const profile = () => Response.json({ csrfToken: 'token' });
const unlink = 'button[aria-haspopup="dialog"]';
const list = (status = 'pending') =>
  Response.json({
    shelkovoEnabled: true,
    exhaustedCodes: ['SHF-A1'],
    settlements: [],
    requests: [{ number: 'K7M4XT', status, target: { code: 'SHF-A1' } }]
  });
const navigate = (hash: string) => {
  history.replaceState(null, '', `/profile/${hash}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

it('открывает заявки после профиля, очищает при уходе и обновляет при возврате', async () => {
  navigate('');
  request
    .mockResolvedValueOnce(profile())
    .mockResolvedValueOnce(list())
    .mockResolvedValueOnce(list('confirmed'));
  await openPage(parcelsPage);
  expect(request).toHaveBeenCalledTimes(1);
  navigate('#parcels');
  window.dispatchEvent(new Event('hashchange'));
  const root = document.querySelector('[data-ownership]')!;
  await vi.waitFor(() => expect(root.textContent).toContain('K7M-4XT'));
  navigate('#security');
  expect(root.childElementCount).toBe(0);
  navigate('#parcels');
  await vi.waitFor(() => expect(root.querySelector(unlink)).toBeTruthy());
  expect(root.textContent).not.toContain('K7M-4XT');
  expect(request).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(sessionStorage)).not.toContain('K7M');
});

it('не показывает запоздалый ответ, если маркер изменился во время чтения списка', async () => {
  navigate('#parcels');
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
  navigate('#parcels');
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
    navigate('#parcels');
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
  navigate('#parcels');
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
    navigate('#parcels');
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
      navigate('#security');
    }
    expect(dialog.open).toBe(false);
    expect(root.childElementCount).toBe(0);
    confirm.click();
    expect(request).toHaveBeenCalledTimes(2);
  }
);

it('проверяет только полный код в теле запроса и отклоняет ответ по другому участку', async () => {
  navigate('#parcels');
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
    '/api/v1/ownership-requests/parcel',
    expect.objectContaining({
      method: 'POST',
      body: '{"code":"SHR-V19"}',
      headers: { 'X-CSRF-Token': 'token', 'Content-Type': 'application/json' }
    })
  );
  expect(document.querySelector('[data-ownership] button[type=submit]:enabled')).toBeNull();
});

it('при ожидании удаления прямая ссылка на участки не запрашивает список', async () => {
  navigate('#parcels');
  request.mockResolvedValueOnce(Response.json({ pending: true, csrfToken: 'limited' }));
  await openPage(parcelsPage);
  navigate('#security');
  navigate('#parcels');
  expect(request).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-signed][hidden]')).toBeTruthy();
});

it.each([503, 200])(
  'отличает сбой (%i) от закрытого приёма и не закрывает профиль',
  async (status) => {
    navigate('#parcels');
    request
      .mockResolvedValueOnce(profile())
      .mockResolvedValueOnce(Response.json({ requests: [] }, { status }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await openPage(parcelsPage);
    const retry = document.querySelector<HTMLButtonElement>('[data-ownership-retry]')!;
    await vi.waitFor(() => expect(retry.hidden).toBe(false));
    retry.click();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-ownership-status]')?.textContent).toMatch(/закрыт/)
    );
    expect(retry.hidden).toBe(true);
    expect(document.querySelector('[data-ownership] form')).toBeNull();
    expect(document.querySelector('[data-signed]:not([hidden])')).toBeTruthy();
  }
);

const cancel = '[data-ownership] button[aria-label^="Отменить"]';

it('при конфликте отмены показывает действующую привязку без повторной команды', async () => {
  navigate('#parcels');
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
  expect(document.activeElement?.textContent).toMatch(/статус/);
  expect(request).toHaveBeenCalledTimes(4);
});

it('после потери ответа на отмену перечитывает список без повтора команды', async () => {
  navigate('#parcels');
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
    '/api/v1/ownership-requests/cancel',
    expect.objectContaining({
      method: 'POST',
      body: '{"number":"K7M4XT"}',
      headers: { 'X-CSRF-Token': 'token', 'Content-Type': 'application/json' }
    })
  );
  expect(request).toHaveBeenLastCalledWith(
    '/api/v1/ownership-requests',
    expect.objectContaining({ method: 'GET' })
  );
  expect(document.querySelector(cancel)).toBeTruthy();
});
