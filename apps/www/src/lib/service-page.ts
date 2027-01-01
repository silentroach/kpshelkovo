export const isServicePage = (path: string): boolean =>
  path === '/auth/callback' || path === '/profile' || path.startsWith('/profile/');
