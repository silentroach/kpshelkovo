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
