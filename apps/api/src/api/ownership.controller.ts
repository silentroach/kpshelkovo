import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  UseFilters,
  UseGuards
} from '@nestjs/common';
import {
  ownershipCloseSchema,
  ownershipParcelQuerySchema,
  ownershipSubmissionSchema,
  type OwnershipSubmission
} from '@shelkovo/api-contracts/ownership';
import type { z } from 'zod';

import type { Access } from '../auth/auth.types.ts';
import { OwnershipService } from '../ownership/ownership.service.ts';
import { AccessGuard, activeAccount, Current } from './access.guard.ts';
import { AuthErrors } from './auth-errors.filter.ts';
import { ZodPipe } from './inputs.ts';

/** Обрабатывает заявки и действия с привязками из раздела «Участки» личного кабинета. */
@Controller({ path: 'ownership-requests', version: '1' })
@UseGuards(AccessGuard, activeAccount)
@UseFilters(AuthErrors)
export class OwnershipController {
  public constructor(@Inject(OwnershipService) private readonly ownership: OwnershipService) {}

  /** При открытии и обновлении «Участков» кабинет запрашивает заявки пользователя и список посёлков. */
  @Get()
  public list(@Current() access: Access) {
    return this.ownership.list(access.account);
  }

  /** Проверяет позицию Шелково, когда в форме вводят полный код или выбирают подсказку. */
  @Post('parcel')
  @HttpCode(200)
  public parcel(
    @Current() access: Access,
    @Body(new ZodPipe(ownershipParcelQuerySchema)) form: z.infer<typeof ownershipParcelQuerySchema>
  ) {
    return this.ownership.parcel(access.account, form.code);
  }

  /** При отправке формы из кабинета принимает заявки на выбранные участки или посёлки. */
  @Post()
  @HttpCode(200)
  public submit(
    @Current() access: Access,
    @Body(new ZodPipe(ownershipSubmissionSchema)) form: OwnershipSubmission
  ) {
    return this.ownership.submit(access.account, form);
  }

  /** По кнопке «Отменить заявку» в списке отменяет заявку, которая ещё на проверке. */
  @Post('cancel')
  @HttpCode(204)
  public cancel(
    @Current() access: Access,
    @Body(new ZodPipe(ownershipCloseSchema)) form: z.infer<typeof ownershipCloseSchema>
  ) {
    return this.close(access, form.number, 'cancel');
  }

  /** Снимает привязку к участку или посёлку после подтверждения в кабинете. */
  @Post('unlink')
  @HttpCode(204)
  public unlink(
    @Current() access: Access,
    @Body(new ZodPipe(ownershipCloseSchema)) form: z.infer<typeof ownershipCloseSchema>
  ) {
    return this.close(access, form.number, 'unlink');
  }

  private async close(access: Access, number: string, action: 'cancel' | 'unlink') {
    if (!(await this.ownership.close(access.account, number, action))) {
      throw new ConflictException();
    }
  }
}
