import { callbackResponseSchema } from '@shelkovo/api-contracts';

import { deletionKey, forget } from './account/session';

const completeSignIn = async (): Promise<void> => {
  const params = new URLSearchParams(location.search);
  history.replaceState(history.state, '', '/auth/callback/');
  // Chromium can send the document URL in font requests even with no-referrer.
  document.body.dataset.cleanUrl = '';

  const states = params.getAll('state');
  const codes = params.getAll('code');
  const errors = params.getAll('error');
  const [state] = states;
  const [code] = codes;
  const [error] = errors;
  if (!state || states.length !== 1 || codes.length + errors.length !== 1 || (!code && !error)) {
    throw new Error('Invalid callback');
  }

  const response = await fetch('/api/v1/auth/callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    referrerPolicy: 'origin',
    redirect: 'error',
    body: JSON.stringify(code ? { state, code } : { state, error }),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    throw new Error('Sign-in failed');
  }

  const { redirectUrl, deletion } = callbackResponseSchema.parse(await response.json());
  const target = new URL(redirectUrl);
  if (
    target.origin !== location.origin ||
    target.protocol !== location.protocol ||
    target.username ||
    target.password
  ) {
    throw new Error('Invalid redirect');
  }
  forget();
  if (deletion) {
    sessionStorage.setItem(deletionKey, deletion);
  }
  location.replace(target.href);
};

void completeSignIn().catch(() => {
  document.getElementById('pending')?.remove();
  document.getElementById('failed')?.removeAttribute('hidden');
});
