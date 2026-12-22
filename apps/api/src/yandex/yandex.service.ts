import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { z } from 'zod';

import type { YandexProfile } from '../accounts/accounts.types.ts';
import { authConfig } from '../config/config.ts';

export class YandexError extends Error {
  public constructor() {
    super('Yandex ID request failed');
  }
}

const tokenSchema = z.object({
  token_type: z.literal('bearer'),
  access_token: z.string().regex(/^[!-~]+$/)
});

const name = z.string().trim().max(256).nullish();
const profileSchema = z.object({
  client_id: z.string(),
  id: z.string().regex(/^\d+$/),
  first_name: name,
  last_name: name,
  default_email: z.email().nullish(),
  is_avatar_empty: z.boolean().optional(),
  default_avatar_id: z
    .string()
    .regex(/^[\w-]+(?:\/[\w-]+)*$/)
    .nullish()
});

@Injectable()
export class YandexService {
  public constructor(
    @Inject(authConfig.KEY) private readonly config: ConfigType<typeof authConfig>
  ) {}

  public authorize(state: string, verifier: string): string {
    const url = new URL('https://oauth.yandex.ru/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: new URL('/auth/callback/', this.config.origin).href,
      scope: 'login:info login:avatar',
      optional_scope: 'login:email',
      force_confirm: 'yes',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256'
    }).toString();
    return url.href;
  }

  private async request(url: string, init: RequestInit): Promise<unknown> {
    const response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new YandexError();
    }
    return response.json();
  }

  public async exchange(code: string, verifier: string): Promise<YandexProfile> {
    try {
      const token = tokenSchema.parse(
        await this.request('https://oauth.yandex.ru/token', {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            client_id: this.config.clientId,
            client_secret: this.config.clientSecret,
            code_verifier: verifier
          })
        })
      );
      const profile = profileSchema.parse(
        await this.request('https://login.yandex.ru/info?format=json', {
          headers: { Authorization: `OAuth ${token.access_token}` }
        })
      );
      if (
        profile.client_id !== this.config.clientId ||
        (profile.is_avatar_empty === false && !profile.default_avatar_id)
      ) {
        throw new YandexError();
      }
      return {
        yandexId: profile.id,
        firstName: profile.first_name || undefined,
        lastName: profile.last_name || undefined,
        email: profile.default_email ?? undefined,
        avatarId: profile.is_avatar_empty ? undefined : (profile.default_avatar_id ?? undefined)
      };
    } catch {
      // Ошибки транспорта и разбора JSON могут содержать секреты и данные профиля.
      throw new YandexError();
    }
  }
}
