import {
  csrfSchema,
  grantSchema,
  loginSchema,
  profileSchema,
  sessionSchema
} from '@shelkovo/api-contracts/responses';

import { cachedIdentity, remember } from './cache';
import { Changed, deletionKey, Expired, forget, marker } from './session';
import type { Account } from './types';

export { cachedIdentity };

export function checkSession(expected?: string) {
  if (marker() !== expected) {
    throw new Changed();
  }
}

export async function request(
  path: string,
  signal: AbortSignal,
  method = 'GET',
  token?: string,
  body?: object,
  allowedError?: number
) {
  const headers: Record<string, string> = {};
  if (token) {
    headers['X-CSRF-Token'] = token;
  }
  if (body) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`/api/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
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
  if (!response.ok && response.status !== allowedError) {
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
  if (data.pending) {
    forget();
    return { name: '', pending: true, csrfToken: details?.csrfToken };
  }
  const account = {
    name: [data.firstName, data.lastName].filter(Boolean).join(' '),
    avatarId: data.avatarId,
    email: details && !details.pending ? details.email : undefined,
    csrfToken: details?.csrfToken
  };
  if (expected) {
    remember(expected, account);
  }
  return account;
}

export function takeGrant(): string | undefined {
  try {
    const value = sessionStorage.getItem(deletionKey);
    sessionStorage.removeItem(deletionKey);
    if (value && location.hash === '#security') {
      return grantSchema.safeParse(value).data ?? 'retry';
    }
  } catch {
    // Без разрешения форму подтверждения не открываем.
  }
}

export async function changeDeletion(
  signal: AbortSignal,
  token: string,
  action: 'cancel' | 'confirm',
  grant?: string
) {
  if (action === 'confirm' && !grant) {
    throw new Changed();
  }
  const response = await request(
    'deletion',
    signal,
    action === 'cancel' ? 'DELETE' : 'POST',
    token,
    grant ? { grant } : undefined,
    grant ? 400 : undefined
  );
  if (response.status === 400) {
    return 'retry';
  }
  if (response.status !== 204) {
    throw new Error();
  }
  return 'done';
}

export async function login(signal: AbortSignal, verifyToken?: string) {
  const returnTo = location.pathname + location.search + location.hash;
  const path = verifyToken ? 'deletion/verify' : `auth/login?${new URLSearchParams({ returnTo })}`;
  const response = await request(path, signal, 'POST', verifyToken);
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
