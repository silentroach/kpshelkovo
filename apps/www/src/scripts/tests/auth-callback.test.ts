// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from 'vitest';

const origin = 'https://site.example';
const replace = vi.fn();
const request = vi.fn<typeof fetch>();

async function callback(body: unknown, search = '?state=test&code=code') {
  document.body.innerHTML = '<div id="failed" hidden></div>';
  vi.stubGlobal('location', { origin, protocol: 'https:', search, replace });
  vi.stubGlobal('fetch', request.mockResolvedValue(Response.json(body)));
  await import('../auth-callback');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

it('возвращает на свой сайт с параметрами и якорем', async () => {
  const redirectUrl = `${origin}/profile/security/?next=1#fragment`;
  await callback({ redirectUrl });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith(redirectUrl));
  expect(request).toHaveBeenCalledWith(
    '/api/v1/auth/callback',
    expect.objectContaining({ method: 'POST', redirect: 'error' })
  );
});

it.each([
  { redirectUrl: 'https://other.example/' },
  { redirectUrl: 'https://user@site.example/' },
  { redirectUrl: 'https://:password@site.example/' },
  { redirectUrl: `blob:${origin}/id` },
  { redirectUrl: [origin] },
  { redirectUrl: origin, extra: true }
])('оставляет на странице ошибки при ответе %j', async (body) => {
  await callback(body);
  await vi.waitFor(() => expect(document.querySelector('#failed:not([hidden])')).toBeTruthy());
  expect(replace).not.toHaveBeenCalled();
});

it.each(['?state=a&state=b&code=c', '?state=a&code=c&error=e'])(
  'не отправляет неоднозначные параметры %s',
  async (search) => {
    await callback({ redirectUrl: origin }, search);
    expect(request).not.toHaveBeenCalled();
    expect(document.querySelector('#failed:not([hidden])')).toBeTruthy();
  }
);
