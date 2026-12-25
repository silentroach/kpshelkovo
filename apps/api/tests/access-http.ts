import { once } from 'node:events';

import { csrfResponseSchema, loginResponseSchema } from '@shelkovo/api-contracts';
import { parseSetCookie } from 'cookie';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, expect, vi } from 'vitest';

import { bootstrap } from '../src/app.ts';
import { SessionsService } from '../src/sessions/sessions.service.ts';
import { YandexError, YandexService } from '../src/yandex/yandex.service.ts';
import { storageEnv } from './storage-env.ts';

export const origin = 'https://site.example';
export const yandexEnv = {
  API_YANDEX_ENABLED: 'true',
  API_YANDEX_CLIENT_ID: 'local',
  API_YANDEX_CLIENT_SECRET: 'unused',
  API_SITE_ORIGIN: origin
};
const base = '/api/v1/';
export const replica = async () => {
  const app = await bootstrap('local', { ...storageEnv(), ...yandexEnv });
  try {
    await app.init();
    const valkey = app.get(Redis);
    if (valkey.status !== 'ready') {
      await once(valkey, 'ready', { signal: AbortSignal.timeout(2000) });
    }
    await app.listen(0, '127.0.0.1');
    return client(app, await app.getUrl());
  } catch (error) {
    await app.close();
    throw error;
  }
};
const client = (app: Awaited<ReturnType<typeof bootstrap>>, url: string) => {
  const sessions = app.get(SessionsService);
  const yandex = app.get(YandexService);
  vi.spyOn(yandex, 'exchange').mockRejectedValue(new YandexError());
  const ready = () => fetch(`${url}/api/health/ready`);
  const request = (path: string, cookie = '', method = 'GET', csrf = '', source = origin) =>
    fetch(url + base + path, {
      method,
      redirect: 'manual',
      headers: { cookie, origin: source, 'x-csrf-token': csrf }
    });
  const post = (path: string, cookie: string, csrf: string, body: unknown, source = origin) =>
    fetch(url + base + path, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        cookie,
        'content-type': 'application/json',
        ...(source && { origin: source }),
        ...(csrf && { 'x-csrf-token': csrf })
      },
      body: JSON.stringify(body)
    });
  const callback = (
    { state, cookie }: { readonly state: string; readonly cookie: string },
    result: { readonly code: string } | { readonly error: string } = { code: 'test' },
    source = origin
  ) => post('auth/callback', cookie, '', { state, ...result }, source);
  const confirm = (cookie: string, csrf: string, grant: string) =>
    post('deletion', cookie, csrf, { grant });
  return {
    app,
    sessions,
    yandex,
    request,
    post,
    callback,
    confirm,
    ready,
    close: () => app.close()
  };
};

export const cookies = (response: Response) =>
  response.headers.getSetCookie().map((line) => parseSetCookie(line));
export const jar = (response: Response) =>
  cookies(response)
    .filter((c) => c.maxAge)
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');

export const useAccess = () => {
  let a: Awaited<ReturnType<typeof replica>>;
  let b: typeof a;
  beforeAll(async () => {
    a = await replica();
    b = await replica();
  });
  afterAll(async () => {
    await Promise.all([a?.close(), b?.close()]);
  });

  const token = async (cookie: string) => {
    const response = await a.request('session/csrf', cookie);
    return csrfResponseSchema.parse(await response.json()).csrfToken;
  };
  const authorize = async (path: string, cookie: string, csrf: string) => {
    const response = await a.request(path, cookie, 'POST', csrf);
    expect(response.status).toBe(200);
    const { authorizationUrl } = loginResponseSchema.parse(await response.json());
    const state = new URL(authorizationUrl).searchParams.get('state');
    if (!state) {
      throw new Error('В URL авторизации нет state');
    }
    return { state, cookie: [jar(response), cookie].filter(Boolean).join('; ') };
  };
  const begin = (path = '/', cookie = '', csrf = '') =>
    authorize(`auth/login?returnTo=${encodeURIComponent(path)}`, cookie, csrf);
  const verify = async (cookie: string) =>
    authorize('deletion/verify', cookie, await token(cookie));
  const login = async (id: string, path = '/', cookie = '', csrf = '') => {
    const attempt = await begin(path, cookie, csrf);
    vi.mocked(b.yandex.exchange).mockResolvedValueOnce({
      yandexId: id,
      firstName: 'Мира',
      email: 'test@example.org',
      avatarId: '123'
    });
    return b.callback(attempt);
  };
  return {
    get a() {
      return a;
    },
    get b() {
      return b;
    },
    begin,
    login,
    token,
    verify
  };
};
