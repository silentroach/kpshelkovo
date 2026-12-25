// @vitest-environment happy-dom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { login, logout, readAccount } from '../api';
import { cachedIdentity, remember } from '../cache';
import { cacheKey, Changed, expire, Expired, marker } from '../session';

const signal = new AbortController().signal;
const request = vi.fn<typeof fetch>();
const current = 'marker01';
const setMarker = (value: string) => {
  document.cookie = `__Host-sm=${value}; Secure; Path=/`;
};

beforeEach(() => {
  setMarker(current);
  vi.stubGlobal('fetch', request);
});

afterEach(() => {
  expire();
  request.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('не продлевает срок кеша и читает шапку заново ровно через 15 минут', async () => {
  vi.useFakeTimers();
  remember(current, { name: 'Иван' });
  expect(cachedIdentity(current)).toEqual({ name: 'Иван', avatarId: undefined });
  vi.advanceTimersByTime(899999);
  expect((await readAccount(false, signal, current)).name).toBe('Иван');
  expect(request).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  request.mockResolvedValue(Response.json({ firstName: 'Пётр' }));
  expect((await readAccount(false, signal, current)).name).toBe('Пётр');
});

it.each([
  '{',
  JSON.stringify({ marker: current, received: 1001, name: 'Иван' }),
  JSON.stringify({ marker: current, received: '1000', name: 'Иван' }),
  JSON.stringify({ marker: current, received: 1000, name: 'Иван', avatarId: 42 }),
  JSON.stringify({ marker: current, received: 1000, name: 'Иван', email: 'mail@example.org' })
])('игнорирует недопустимую запись кеша %s', (value) => {
  vi.useFakeTimers({ now: 1000 });
  sessionStorage.setItem(cacheKey, value);
  expect(cachedIdentity(current)).toBeUndefined();
});

it('профиль всегда свежий, а в кеше нет почты и токена', async () => {
  vi.useFakeTimers({ now: 1000 });
  remember(current, { name: 'Старое имя' });
  request.mockResolvedValue(
    Response.json({
      firstName: 'Пётр',
      lastName: 'Иванов',
      email: 'mail@example.org',
      csrfToken: 'secret'
    })
  );
  await readAccount(true, signal, current);
  expect(JSON.parse(sessionStorage.getItem(cacheKey) ?? '{}')).toMatchInlineSnapshot(`
    {
      "marker": "marker01",
      "name": "Пётр Иванов",
      "received": 1000,
    }
  `);
  expect(cachedIdentity('marker02')).toBeUndefined();
});

it('работает без хранилища и при неполных данных', async () => {
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new Error();
  });
  request.mockResolvedValue(Response.json({}));
  expect((await readAccount(false, signal, current)).name).toBe('');
});

it('игнорирует запоздалый профиль после смены аккаунта', async () => {
  request.mockResolvedValue(Response.json({ csrfToken: 'old' }));
  const pending = readAccount(true, signal, current);
  setMarker('marker02');
  await expect(pending).rejects.toThrow(Changed);
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
});

it('отличает истёкший сеанс от сбоя связи', async () => {
  request
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockRejectedValueOnce(new TypeError());
  await expect(readAccount(true, signal, current)).rejects.toThrow(Expired);
  await expect(readAccount(true, signal, current)).rejects.toThrow(TypeError);
  expect(marker()).toBe(current);
});

it('передаёт адрес возврата вместе с параметрами и разделом', async () => {
  history.replaceState(null, '', '/profile/security/?next=1#fragment');
  const authorizationUrl = 'https://oauth.yandex.ru/authorize?state=test';
  request.mockResolvedValue(Response.json({ authorizationUrl }));
  await expect(login(signal)).resolves.toBe(authorizationUrl);
  expect(request).toHaveBeenCalledWith(
    '/api/v1/auth/login?returnTo=%2Fprofile%2Fsecurity%2F%3Fnext%3D1%23fragment',
    expect.objectContaining({ method: 'POST', redirect: 'error' })
  );
});

it.each(
  [
    'http://oauth.yandex.ru/authorize',
    'https://oauth.yandex.ru.example.org/authorize',
    'https://oauth.yandex.ru:444/authorize',
    'https://oauth.yandex.ru/other',
    'https://user@oauth.yandex.ru/authorize',
    'https://:password@oauth.yandex.ru/authorize',
    ['https://oauth.yandex.ru/authorize']
  ].map((authorizationUrl) => ({ authorizationUrl }))
)('отклоняет адрес входа $authorizationUrl', async (body) => {
  request.mockResolvedValue(Response.json(body));
  await expect(login(signal)).rejects.toThrow();
});

it.each([{}, { csrfToken: '' }, { csrfToken: 42 }])(
  'отклоняет профиль и ответ session/csrf без токена: %j',
  async (body) => {
    request.mockImplementation(async () => Response.json(body));
    await expect(readAccount(true, signal, current)).rejects.toThrow();
    await expect(logout(false, signal, current)).rejects.toThrow();
    expect(request.mock.calls.map(([, options]) => options?.method)).toEqual(['GET', 'GET']);
  }
);

it.each([undefined, ''])('не подменяет токен профиля при выходе везде: %s', async (token) => {
  request.mockResolvedValue(Response.json({ csrfToken: 'another' }));
  await expect(logout(true, signal, current, token)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('отменяет выход, если аккаунт сменился при получении токена', async () => {
  request.mockResolvedValue(Response.json({ csrfToken: 'another' }));
  const pending = logout(false, signal, current);
  setMarker('marker02');
  await expect(pending).rejects.toThrow(Changed);
  expect(request).toHaveBeenCalledTimes(1);
});

it('не повторяет команду при 403', async () => {
  request.mockResolvedValue(new Response(null, { status: 403 }));
  await expect(logout(true, signal, current, 'old')).rejects.toThrow(Changed);
  expect(request).toHaveBeenCalledTimes(1);
});

it.each([true, false])('завершает сеанс после подтверждения API, all=%s', async (all) => {
  request.mockImplementation(async () => {
    expire();
    return new Response(null, { status: 204 });
  });
  await logout(all, signal, current, 'token');
  expect(request).toHaveBeenCalledWith(
    all ? '/api/v1/session?all=true' : '/api/v1/session',
    expect.objectContaining({ method: 'DELETE', headers: { 'X-CSRF-Token': 'token' } })
  );
});
