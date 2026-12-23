import {
  csrfSchema,
  loginSchema,
  profileSchema,
  sessionSchema
} from '@shelkovo/api-contracts/responses';

import { cachedIdentity, remember } from './cache';
import { Changed, Expired, marker } from './session';
import type { Account } from './types';

export { cachedIdentity };

export function checkSession(expected?: string) {
  if (marker() !== expected) {
    throw new Changed();
  }
}

async function request(path: string, signal: AbortSignal, method = 'GET', token?: string) {
  const response = await fetch(`/api/v1/${path}`, {
    method,
    headers: token ? { 'X-CSRF-Token': token } : undefined,
    referrerPolicy: 'origin',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  });
  if (response.status === 401) {
    throw new Expired();
  }
  if (response.status === 403) {
    throw new Changed();
  }
  if (!response.ok) {
    throw new Error();
  }
  return response;
}

export async function readAccount(
  profile: boolean,
  signal: AbortSignal,
  expected?: string
): Promise<Account> {
  checkSession(expected);
  if (!profile && expected) {
    const cached = cachedIdentity(expected);
    if (cached) {
      return cached;
    }
  }
  const response = await request(profile ? 'profile' : 'session', signal);
  const body: unknown = await response.json();
  const details = profile ? profileSchema.parse(body) : undefined;
  const data = details ?? sessionSchema.parse(body);
  signal.throwIfAborted();
  checkSession(expected);
  const account = {
    name: [data.firstName, data.lastName].filter(Boolean).join(' '),
    avatarId: data.avatarId,
    email: details?.email,
    csrfToken: details?.csrfToken
  };
  if (expected) {
    remember(expected, account);
  }
  return account;
}

export async function login(signal: AbortSignal) {
  const returnTo = location.pathname + location.search + location.hash;
  const response = await request(`auth/login?${new URLSearchParams({ returnTo })}`, signal, 'POST');
  const { authorizationUrl } = loginSchema.parse(await response.json());
  const target = new URL(authorizationUrl);
  if (
    target.origin !== 'https://oauth.yandex.ru' ||
    target.pathname !== '/authorize' ||
    target.username ||
    target.password
  ) {
    throw new Error('Invalid authorization URL');
  }
  return target.href;
}

export async function logout(all: boolean, signal: AbortSignal, expected?: string, token?: string) {
  checkSession(expected);
  let source: unknown = { csrfToken: token };
  if (!all && token === undefined) {
    const response = await request('session/csrf', signal);
    source = await response.json();
  }
  const { csrfToken } = csrfSchema.parse(source);
  signal.throwIfAborted();
  checkSession(expected);
  const result = await request(all ? 'session?all=true' : 'session', signal, 'DELETE', csrfToken);
  if (result.status !== 204) {
    throw new Error();
  }
  if (marker()) {
    throw new Changed();
  }
}
