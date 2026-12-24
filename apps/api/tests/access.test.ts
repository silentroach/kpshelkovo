import { randomUUIDv7 } from 'node:crypto';
import { once } from 'node:events';

import {
  callbackResponseSchema,
  csrfResponseSchema,
  loginResponseSchema,
  profileResponseSchema,
  sessionResponseSchema
} from '@shelkovo/api-contracts';
import { parseSetCookie } from 'cookie';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { bootstrap } from '../src/app.ts';
import { SessionsService } from '../src/sessions/sessions.service.ts';
import { YandexError, YandexService } from '../src/yandex/yandex.service.ts';
import { storageEnv } from './storage-env.ts';

const origin = 'https://site.example';
const env = {
  API_YANDEX_ENABLED: 'true',
  API_YANDEX_CLIENT_ID: 'local',
  API_YANDEX_CLIENT_SECRET: 'unused',
  API_SITE_ORIGIN: origin
};
const base = '/api/v1/';
const replica = async () => {
  const app = await bootstrap('local', { ...storageEnv(), ...env });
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
  const ready = () => fetch(`${url}/api/health/ready`);
  const request = (path: string, cookie = '', method = 'GET', csrf = '', source = origin) =>
    fetch(url + base + path, {
      method,
      redirect: 'manual',
      headers: { cookie, origin: source, 'x-csrf-token': csrf }
    });
  const callback = (
    { state, cookie }: { readonly state: string; readonly cookie: string },
    result: { readonly code: string } | { readonly error: string } = { code: 'test' },
    source = origin
  ) =>
    fetch(`${url}${base}auth/callback`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie, 'content-type': 'application/json', ...(source && { origin: source }) },
      body: JSON.stringify({ state, ...result })
    });
  const confirm = (cookie: string, csrf: string, grant: string) =>
    fetch(`${url}${base}deletion`, {
      method: 'POST',
      headers: { cookie, origin, 'x-csrf-token': csrf, 'content-type': 'application/json' },
      body: JSON.stringify({ grant })
    });
  return { app, sessions, yandex, request, callback, confirm, ready, close: () => app.close() };
};

const cookies = (response: Response) =>
  response.headers.getSetCookie().map((line) => parseSetCookie(line));
const jar = (response: Response) =>
  cookies(response)
    .filter((c) => c.maxAge)
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');

describe.runIf(process.env.RUN_STORAGE_TESTS === '1')(
  'два экземпляра API с общими хранилищами',
  () => {
    let a: Awaited<ReturnType<typeof replica>>;
    let b: typeof a;
    beforeAll(async () => {
      a = await replica();
      b = await replica();
      for (const { yandex } of [a, b]) {
        vi.spyOn(yandex, 'exchange').mockRejectedValue(new YandexError());
      }
    });
    afterAll(async () => {
      await Promise.all([a?.close(), b?.close()]);
    });

    const begin = async (path = '/', cookie = '', csrf = '') => {
      const response = await a.request(
        `auth/login?returnTo=${encodeURIComponent(path)}`,
        cookie,
        'POST',
        csrf
      );
      expect(response.status).toBe(200);
      const { authorizationUrl } = loginResponseSchema.parse(await response.json());
      const state = new URL(authorizationUrl).searchParams.get('state');
      if (!state) {
        throw new Error('В URL авторизации нет state');
      }
      return {
        state,
        cookie: [jar(response), cookie].filter(Boolean).join('; ')
      };
    };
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
    const redirectUrl = async (response: Response) => {
      expect(response.status).toBe(200);
      return callbackResponseSchema.parse(await response.json()).redirectUrl;
    };
    const token = async (cookie: string) => {
      const response = await a.request('session/csrf', cookie);
      return csrfResponseSchema.parse(await response.json()).csrfToken;
    };

    const verify = async (cookie: string) => {
      const response = await a.request('deletion/verify', cookie, 'POST', await token(cookie));
      expect(response.status).toBe(200);
      const { authorizationUrl } = loginResponseSchema.parse(await response.json());
      return {
        state: new URL(authorizationUrl).searchParams.get('state') ?? '',
        cookie: `${jar(response)}; ${cookie}`
      };
    };

    test('у каждой реплики один пул PostgreSQL и один клиент Valkey', async () => {
      for (const { app, ready } of [a, b]) {
        expect(app.get(Pool, { each: true })).toHaveLength(1);
        expect(app.get(Redis, { each: true })).toHaveLength(1);
        expect((await ready()).status).toBe(200);
      }
    });

    test('после закрытия одной реплики другая по-прежнему читает профиль', async () => {
      const cookie = jar(await login(randomUUIDv7()));
      const other = await replica();
      try {
        expect((await other.request('profile', cookie)).status).toBe(200);
      } finally {
        await other.close();
      }
      expect((await a.ready()).status).toBe(200);
      const profile = await a.request('profile', cookie);
      expect(profile.status).toBe(200);
      expect(await profile.json()).toMatchObject({ firstName: 'Мира' });
    });

    test('проверка не меняет сеанс и не регистрирует другой ID', async () => {
      const cookie = jar(await login(randomUUIDv7()));
      const csrf = await token(cookie);
      const other = randomUUIDv7();
      const attempt = await verify(cookie);
      vi.mocked(b.yandex.exchange).mockResolvedValueOnce({ yandexId: other });
      const result = await b.callback(attempt);
      expect(callbackResponseSchema.parse(await result.json()).deletion).toBe('retry');
      expect(jar(result)).toBe('');
      expect((await b.callback(attempt)).status).toBe(400);
      expect(await redirectUrl(await login(other, '/news/'))).toBe(`${origin}/profile/`);
      const cancelled = await b.callback(await verify(cookie), { error: 'access_denied' });
      expect(callbackResponseSchema.parse(await cancelled.json()).deletion).toBe('retry');
      const switched = await verify(cookie);
      expect(
        (
          await b.callback({
            state: switched.state,
            cookie: switched.cookie.replace(cookie, jar(await login(other)))
          })
        ).status
      ).toBe(401);
      expect(await token(cookie)).toBe(csrf);
    });

    test('удаление отзывает оба сеанса, отмена заменяет ограниченные сеансы', async () => {
      const id = randomUUIDv7();
      const cookie = jar(await login(id));
      const second = jar(await login(id));
      const csrf = await token(cookie);
      expect((await a.request('deletion/verify', cookie, 'POST')).status).toBe(403);
      expect(
        (await b.request('deletion/verify', cookie, 'POST', csrf, 'https://other.example')).status
      ).toBe(403);
      const attempt = await verify(cookie);
      vi.mocked(b.yandex.exchange).mockResolvedValueOnce({ yandexId: id });
      const response = await b.callback(attempt);
      const { deletion, redirectUrl: target } = callbackResponseSchema.parse(await response.json());
      if (!deletion || deletion === 'retry') {
        throw new Error('Проверка не прошла');
      }
      expect(target).toBe(`${origin}/profile/#security`);
      expect((await b.confirm(second, await token(second), deletion)).status).toBe(400);
      expect((await b.confirm(cookie, csrf, 'a'.repeat(43))).status).toBe(400);
      expect((await a.confirm(cookie, '', deletion)).status).toBe(403);
      const accepted = await a.confirm(cookie, csrf, deletion);
      expect(accepted.status).toBe(204);
      const limited = jar(accepted);
      expect(limited).not.toEqual(cookie);
      expect((await b.confirm(cookie, csrf, deletion)).status).toBe(401);
      expect((await a.request('profile', second)).status).toBe(401);
      const pending = await login(id, '/news/');
      expect(await redirectUrl(pending)).toBe(`${origin}/profile/`);
      const another = jar(pending);
      const key = await token(limited);
      expect(key).not.toBe(csrf);
      expect(await (await b.request('session', another)).json()).toEqual({ pending: true });
      expect(await (await a.request('session', limited)).json()).toEqual({ pending: true });
      expect(await (await b.request('profile', limited)).json()).toEqual({
        pending: true,
        csrfToken: key
      });
      expect((await b.request('deletion/verify', limited, 'POST', key)).status).toBe(403);
      expect((await b.request('session?all=true', limited, 'DELETE', key)).status).toBe(403);
      const exiting = jar(await login(id));
      expect((await a.request('session', exiting, 'DELETE', await token(exiting))).status).toBe(
        204
      );
      expect((await b.request('deletion', limited, 'DELETE', csrf)).status).toBe(403);
      const restored = await b.request('deletion', limited, 'DELETE', key);
      expect(restored.status).toBe(204);
      expect((await a.request('profile', another)).status).toBe(401);
      expect((await a.request('profile', limited)).status).toBe(401);
      expect(await (await a.request('profile', jar(restored))).json()).toMatchObject({
        firstName: 'Мира'
      });
    });

    test('при сбоях выдачи сеанса после запроса и отмены статус можно проверить новым входом', async () => {
      const id = randomUUIDv7();
      const cookie = jar(await login(id));
      const attempt = await verify(cookie);
      vi.mocked(b.yandex.exchange).mockResolvedValueOnce({ yandexId: id });
      const result = callbackResponseSchema.parse(await (await b.callback(attempt)).json());
      if (!result.deletion || result.deletion === 'retry') {
        throw new Error('Проверка не прошла');
      }
      using issue = vi.spyOn(a.sessions, 'issue');
      issue.mockRejectedValueOnce(new Error('offline'));
      const failed = await a.confirm(cookie, await token(cookie), result.deletion);
      expect(failed.status).toBe(503);
      expect(cookies(failed)).toHaveLength(0);
      expect((await b.request('profile', cookie)).status).toBe(401);
      const limited = jar(await login(id));
      expect(await (await b.request('session', limited)).json()).toEqual({ pending: true });
      issue.mockRejectedValueOnce(new Error('offline'));
      const response = await a.request('deletion', limited, 'DELETE', await token(limited));
      expect(response.status).toBe(503);
      expect(cookies(response)).toHaveLength(0);
      expect((await b.request('profile', limited)).status).toBe(401);
      const fresh = jar(await login(id));
      expect(await (await a.request('profile', fresh)).json()).toMatchObject({ firstName: 'Мира' });
    });

    test('при входе Origin и CSRF проверяются до параметров запроса', async () => {
      const path = 'auth/login?unknown=1';
      expect((await a.request(path, '', 'POST', '', 'https://other.example')).status).toBe(403);
      expect((await a.request(path, '', 'POST')).status).toBe(400);
      const cookie = jar(await login(randomUUIDv7()));
      expect((await a.request(path, cookie, 'POST')).status).toBe(403);
    });

    test('попытка привязана к браузеру, одноразовая, после отмены можно войти заново', async () => {
      expect((await a.request('auth/login', '', 'POST', '', 'https://other.example')).status).toBe(
        403
      );
      const first = await begin();
      const other = await begin();
      expect((await b.callback({ state: first.state, cookie: other.cookie })).status).toBe(400);
      expect((await b.callback(first, { error: 'access_denied' })).status).toBe(400);
      expect((await b.callback(first)).status).toBe(400);
      expect(await redirectUrl(await login(randomUUIDv7()))).toBe(`${origin}/profile/`);
    });

    test('неоднозначный callback отклоняется до обмена кода', async () => {
      const attempt = await begin();
      const response = await b.callback(attempt, {
        code: 'sensitive-code',
        error: 'access_denied'
      });
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain('sensitive-code');
      vi.mocked(b.yandex.exchange).mockResolvedValueOnce({ yandexId: randomUUIDv7() });
      expect(await redirectUrl(await b.callback(attempt))).toBe(`${origin}/profile/`);
    });

    test('GET, HEAD и POST без точного Origin не расходуют попытку входа', async () => {
      const attempt = await begin();
      const path = `auth/callback?state=${encodeURIComponent(attempt.state)}&code=test`;
      for (const method of ['GET', 'HEAD']) {
        expect((await b.request(path, attempt.cookie, method)).status).toBe(404);
      }
      for (const source of ['', 'https://other.example']) {
        expect((await b.callback(attempt, { code: 'test' }, source)).status).toBe(403);
      }
      vi.mocked(b.yandex.exchange).mockResolvedValueOnce({ yandexId: randomUUIDv7() });
      expect(await redirectUrl(await b.callback(attempt))).toBe(`${origin}/profile/`);
      expect((await b.callback(attempt)).status).toBe(400);
    });

    test('первая регистрация, повторный вход и раздельные ответы для меню и профиля', async () => {
      const id = randomUUIDv7();
      const first = await login(id, '/news/');
      expect(await redirectUrl(first)).toBe(`${origin}/profile/`);
      const cookie = jar(first);
      const header = await a.request('session', cookie);
      expect(header.headers.get('cache-control')).toBe('no-store');
      expect(sessionResponseSchema.parse(await header.json())).toEqual({
        firstName: 'Мира',
        avatarId: '123'
      });
      expect(jar(header)).toBe(cookie);
      for (const c of cookies(header)) {
        expect(c).toMatchObject({ secure: true, path: '/', sameSite: 'lax', maxAge: 2592000 });
        expect(c.domain).toBeUndefined();
        expect(Boolean(c.httpOnly)).toBe(c.name === '__Host-sid');
      }
      const profile = profileResponseSchema.parse(
        await (await b.request('profile', cookie)).json()
      );
      expect(profile).toMatchObject({ email: 'test@example.org' });
      expect(profile.csrfToken).toBe(await token(cookie));
      expect((await b.request('profile', cookie.split('; ')[1])).status).toBe(401);
      const second = await login(id, '/news/?page=2#item');
      expect(await redirectUrl(second)).toBe(`${origin}/news/?page=2#item`);
      expect(jar(second)).not.toBe(cookie);
      for (const returnTo of ['//other.example', '/auth/callback/']) {
        expect(await redirectUrl(await login(id, returnTo))).toBe(`${origin}/profile/`);
      }
    });

    test('смена аккаунта отзывает прежний ключ, старая форма и чужой Origin отклоняются', async () => {
      const old = jar(await login(randomUUIDv7()));
      const csrf = await token(old);
      expect((await a.request('auth/login', old, 'POST')).status).toBe(403);
      const failed = await begin('/', old, csrf);
      expect((await b.callback(failed)).status).toBe(502);
      expect(await token(old)).toBe(csrf);
      const fresh = jar(await login(randomUUIDv7(), '/', old, csrf));
      expect((await a.request('session', old)).status).toBe(401);
      expect((await b.request('session?all=true', fresh, 'DELETE', csrf)).status).toBe(403);
      const current = await token(fresh);
      for (const source of ['', 'https://other.example']) {
        expect((await a.request('session', fresh, 'DELETE', current, source)).status).toBe(403);
      }
      expect(await token(fresh)).toBe(current);
    });

    test('выход на одном и всех устройствах виден обеим репликам', async () => {
      const id = randomUUIDv7();
      const one = jar(await login(id));
      const two = jar(await login(id));
      const unrelated = jar(await login(randomUUIDv7()));
      const out = await a.request('session?all=false', one, 'DELETE', await token(one));
      expect(out.status).toBe(204);
      expect(cookies(out).map((c) => c.maxAge)).toEqual([0, 0]);
      expect((await b.request('profile', one)).status).toBe(401);
      const three = jar(await login(id));
      expect((await b.request('session?all=true', two, 'DELETE', await token(two))).status).toBe(
        204
      );
      await login(id);
      expect((await a.request('profile', two)).status).toBe(401);
      expect((await b.request('profile', three)).status).toBe(401);
      expect((await a.request('profile', unrelated)).status).toBe(200);
    });

    test('отказ записи не выдаёт cookie, ошибка чтения не очищает их', async () => {
      const existing = jar(await login(randomUUIDv7()));
      using _issue = vi.spyOn(b.sessions, 'issue').mockRejectedValue(new Error('storage-private'));
      using _read = vi.spyOn(b.sessions, 'read').mockRejectedValue(new Error('storage-private'));
      for (const response of [await login(randomUUIDv7()), await b.request('session', existing)]) {
        expect(response.status).toBe(503);
        expect(cookies(response)).toHaveLength(0);
        expect(await response.text()).not.toContain('storage-private');
      }
      expect((await a.request('profile', existing)).status).toBe(200);
    });

    test('ошибка после удаления ключа не возвращает доступ', async () => {
      const cookie = jar(await login(randomUUIDv7()));
      const revoke = b.sessions.revoke.bind(b.sessions);
      using _revoke = vi.spyOn(b.sessions, 'revoke').mockImplementation(async (sid) => {
        await revoke(sid);
        throw new Error('connection lost');
      });
      expect((await b.request('session', cookie, 'DELETE', await token(cookie))).status).toBe(503);
      expect((await a.request('profile', cookie)).status).toBe(401);
    });
  }
);
