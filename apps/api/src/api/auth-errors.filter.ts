import {
  BadRequestException,
  Catch,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  type ArgumentsHost,
  type ExceptionFilter
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import { YandexError } from '../yandex/yandex.service.ts';

// Не передаём ошибки драйверов и параметры OAuth в ответы и стандартный лог Nest.
@Catch()
export class AuthErrors implements ExceptionFilter {
  public catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    if (error instanceof ConflictException) {
      return reply.code(409).send();
    }
    if (
      error instanceof UnauthorizedException ||
      error instanceof ForbiddenException ||
      error instanceof BadRequestException
    ) {
      return reply.code(error.getStatus()).send(error.getResponse());
    }
    if (error instanceof YandexError) {
      return reply.code(502).send();
    }
    return reply.code(503).send({ status: 'unavailable' });
  }
}
