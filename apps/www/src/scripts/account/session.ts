export const cacheKey = 'account.header';
export class Changed extends Error {}
export class Expired extends Error {}

export const marker = () => document.cookie.match(/(?:^|;\s*)__Host-sm=([\w-]{8})(?:;|$)/)?.[1];

export function forget() {
  try {
    sessionStorage.removeItem(cacheKey);
  } catch {
    // Хранилище может быть отключено.
  }
}

export function expire() {
  forget();
  document.cookie = '__Host-sm=; Max-Age=0; Path=/; Secure; SameSite=Lax';
}
