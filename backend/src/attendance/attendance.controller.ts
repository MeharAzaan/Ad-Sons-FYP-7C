import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { AttendanceService } from './attendance.service';
import { MarkAttendanceDto } from './dto/attendance.dto';

/**
 * Haziri — har admin APNI lagata hai, kisi aur ki nahi.
 *
 * Is liye `mark` par koi `userId` nahi liya jata: banda jo bhi bheje, haziri
 * usi ke naam lagti hai jis ka token hai. Agar id bahar se aati to ek admin
 * doosre ki haziri laga sakta — aur wo poori sheet ko bemaani kar deta.
 */
@Controller('attendance')
export class AttendanceController {
  constructor(private svc: AttendanceService) {}

  /** Apni haziri lagana */
  @Post()
  mark(@CurrentUser() user: AuthUser, @Body() dto: MarkAttendanceDto) {
    return this.svc.mark(user, dto);
  }

  /** Apna mahina */
  @Get('me')
  me(@CurrentUser() user: AuthUser, @Query('month') month?: string) {
    return this.svc.me(user, month);
  }

  /**
   * Sab ki sheet — sirf CEO aur senior admin.
   *
   * Aam admin ko doosron ki ghairhaziri dekhne ki zarurat nahi, aur tankhwah
   * ka maamla us se aage ka hai.
   */
  @Get()
  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  sheet(@Query('month') month?: string) {
    return this.svc.sheet(month);
  }
}
