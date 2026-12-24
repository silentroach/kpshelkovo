import type { FastifyRequest } from 'fastify';

import { normalizeUserAgent } from '../accounts/user-agent.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { readCookies } from './auth-cookies.ts';

export const auditClient = (request: FastifyRequest) => ({
  ip: request.ip,
  userAgent: normalizeUserAgent(request.headers['user-agent'])
});

export async function checkAccess(auth: AuthService, request: FastifyRequest) {
  const write = request.method !== 'GET' && request.method !== 'HEAD';
  if (write) {
    auth.checkOrigin(request.headers.origin);
  }
  const access = await auth.access(readCookies(request).sid);
  if (write && access) {
    auth.checkToken(access, request.headers['x-csrf-token']);
  }
  return access;
}
