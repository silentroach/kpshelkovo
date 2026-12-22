import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { YandexError, YandexService } from '../src/yandex/yandex.service.ts';

const config = { clientId: 'app', clientSecret: 'fake&secret', origin: 'https://site.test' };
const yandex = new YandexService(config);
const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetcher.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// RFC 7636, приложение B.
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const token = () => Response.json({ token_type: 'bearer', access_token: 'fake-token' });

test('в браузер уходит только S256 challenge, а verifier остаётся на сервере', () => {
  const url = new URL(yandex.authorize('state', verifier));
  expect(url.origin + url.pathname).toBe('https://oauth.yandex.ru/authorize');
  expect(Object.fromEntries(url.searchParams)).toMatchInlineSnapshot(`
    {
      "client_id": "app",
      "code_challenge": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      "code_challenge_method": "S256",
      "force_confirm": "yes",
      "optional_scope": "login:email",
      "redirect_uri": "https://site.test/auth/callback/",
      "response_type": "code",
      "scope": "login:info login:avatar",
      "state": "state",
    }
  `);
});

test('сервер обменивает код с verifier и возвращает только поля аккаунта', async () => {
  fetcher.mockResolvedValueOnce(token()).mockResolvedValueOnce(
    Response.json({
      id: '9007199254740993',
      client_id: 'app',
      first_name: 'Иван',
      last_name: 'Иванов',
      default_email: 'one@example.org',
      emails: ['other@example.org'],
      default_avatar_id: '123/abc-456',
      is_avatar_empty: false,
      login: 'unused'
    })
  );
  const profile = await yandex.exchange('code', verifier);
  expect(profile).toMatchInlineSnapshot(`
    {
      "avatarId": "123/abc-456",
      "email": "one@example.org",
      "firstName": "Иван",
      "lastName": "Иванов",
      "yandexId": "9007199254740993",
    }
  `);
  const [post, get] = fetcher.mock.calls.map(([input, init]) => new Request(input, init));
  expect([
    post.url,
    post.method,
    post.redirect,
    Object.fromEntries(await post.formData()),
    get.url,
    get.method,
    get.redirect,
    get.headers.get('authorization')
  ]).toMatchInlineSnapshot(`
    [
      "https://oauth.yandex.ru/token",
      "POST",
      "error",
      {
        "client_id": "app",
        "client_secret": "fake&secret",
        "code": "code",
        "code_verifier": "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
        "grant_type": "authorization_code",
      },
      "https://login.yandex.ru/info?format=json",
      "GET",
      "error",
      "OAuth fake-token",
    ]
  `);
});

test('без имени и основной почты вход возможен, заглушку не сохраняем', async () => {
  fetcher.mockResolvedValueOnce(token()).mockResolvedValueOnce(
    Response.json({
      id: '42',
      client_id: 'app',
      emails: ['other@example.org'],
      is_avatar_empty: true,
      default_avatar_id: 'stub'
    })
  );
  expect(await yandex.exchange('code', verifier)).toEqual({
    yandexId: '42'
  });
});

test.each([
  ['отказ при обмене', [new Response('fake&secret', { status: 400 })]],
  ['неверный токен', [Response.json({ access_token: '' })]],
  ['отказ при чтении профиля', [token(), new Response('fake-token', { status: 401 })]],
  ['ошибка JSON', [token(), new Response('fake-token')]],
  ['нет ID', [token(), Response.json({ client_id: 'app', login: 'fake-login' })]],
  ['чужое приложение', [token(), Response.json({ client_id: 'other', id: '42' })]]
] as const)('%s: ошибка без данных запроса и ответа', async (_, responses) => {
  for (const response of responses) {
    fetcher.mockResolvedValueOnce(response);
  }
  const result = yandex.exchange('fake-code', verifier);
  await expect(result).rejects.toBeInstanceOf(YandexError);
  await expect(result).rejects.toMatchObject({ message: 'Yandex ID request failed' });
  expect(fetcher).toHaveBeenCalledTimes(responses.length);
});

test.for(['token', 'info'])(
  'таймаут %s прерывает вход без повторов и логов',
  async (stage, { onTestFinished }) => {
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(AbortSignal.abort(new Error('fake-token')));
    fetcher.mockImplementation(async (_, init) => {
      init?.signal?.throwIfAborted();
      return token();
    });
    if (stage === 'info') {
      fetcher.mockResolvedValueOnce(token());
    }
    await expect(yandex.exchange('code', verifier)).rejects.toSatisfy(
      (failure: Error) =>
        failure instanceof YandexError && !failure.cause && !failure.stack?.includes('fake-token')
    );
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(fetcher).toHaveBeenCalledTimes(stage === 'info' ? 2 : 1);
    expect([error.mock.calls, warn.mock.calls]).toEqual([[], []]);
  }
);
