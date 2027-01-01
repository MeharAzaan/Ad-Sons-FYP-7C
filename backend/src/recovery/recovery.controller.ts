import { Controller, Get, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { RecoveryService } from './recovery.service';

/**
 * Wasooli ka khata — udhaar wapas aaya kitna.
 *
 * CEO aur admin dono dekh sakte hain: counter par rozana wasooli admin hi
 * likhta hai, aur jo likhta hai usay apna hindsa nazar aana chahiye.
 */
@Controller('recovery')
export class RecoveryController {
  constructor(private svc: RecoveryService) {}

  @Get()
  @Roles(Role.CEO, Role.ADMIN)
  get(@Query('days') days?: string) {
    return this.svc.summary(Number(days) || 1);
  }
}
