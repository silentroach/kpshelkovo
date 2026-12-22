import { randomBytes } from 'node:crypto';

import { parseCookie, stringifySetCookie } from 'cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';

const sidName = '__Host-sid';
const markerName = '__Host-sm';
const bindingName = '__Host-login';

const cookie = (name: string, value: string, maxAge: number) =>
  stringifySetCookie({
    name,
    value,
    maxAge,
    secure: true,
    sameSite: 'lax',
    path: '/',
    httpOnly: name !== markerName
  });

export const readCookies = (request: FastifyRequest) => {
  const cookies = parseCookie(request.headers.cookie ?? '');
  return { sid: cookies[sidName], marker: cookies[markerName], binding: cookies[bindingName] };
};

export const setBinding = (reply: FastifyReply, binding: string, seconds: number) => {
  reply.header('Set-Cookie', cookie(bindingName, binding, seconds));
};

export const setSession = (reply: FastifyReply, sid: string, seconds: number, marker?: string) => {
  const sm = marker && /^[\w-]{8}$/.test(marker) ? marker : randomBytes(6).toString('base64url');
  reply.header('Set-Cookie', cookie(sidName, sid, seconds));
  reply.header('Set-Cookie', cookie(markerName, seconds ? sm : '', seconds));
};
