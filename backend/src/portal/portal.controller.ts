import {
  Body,
  Controller,
  Delete,
  Get,
  Ip,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Public } from '../common/decorators/public.decorator';
import { PortalService } from './portal.service';
import { CurrentGrower } from './portal-user.decorator';
import type { PortalUser } from './customer-jwt.strategy';
import {
  PortalChangePasswordDto,
  PortalDeviceTokenDto,
  PortalForgotDto,
  PortalLoginDto,
  PortalResetDto,
} from './dto/portal.dto';

/**
 * Grower ka apna hissa — `/api/portal/...`
 *
 * Poore controller par `@Public()` laga hai taake global staff guard yahan
 * chale hi na, aur us ki jagah `customer-jwt` wala guard lagta hai. Nateeja:
 * ye chand raaste hi hain jahan grower ka token kaam karta hai, aur baqi
 * poora backend us ke liye band hai — bina har jagah alag taala lagaye.
 *
 * Yahan koi bhi raasta khate mein kuch likhta nahi. Grower sirf dekh sakta
 * hai; badalne wali sirf ek cheez hai — us ka apna password.
 */
@Public()
@Controller('portal')
export class PortalController {
  constructor(private svc: PortalService) {}

  // ---------- bina login ke ----------

  @Post('login')
  login(@Body() dto: PortalLoginDto, @Ip() ip: string) {
    return this.svc.login(dto.email, dto.password, ip);
  }

  @Post('password/forgot')
  forgot(@Body() dto: PortalForgotDto) {
    return this.svc.forgotPassword(dto.email);
  }

  @Post('password/reset')
  reset(@Body() dto: PortalResetDto) {
    return this.svc.resetPassword(dto.email, dto.otp, dto.password);
  }

  // ---------- login ke baad ----------

  @UseGuards(AuthGuard('customer-jwt'))
  @Get('me')
  me(@CurrentGrower() g: PortalUser) {
    return { id: g.customerId, name: g.name, code: g.code, email: g.email };
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Get('khata')
  khata(@CurrentGrower() g: PortalUser) {
    // `g.customerId` token se aata hai, request se nahi — is liye grower kisi
    // aur ka khata maang hi nahi sakta.
    return this.svc.khata(g.customerId);
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Get('notifications')
  notifications(@CurrentGrower() g: PortalUser) {
    return this.svc.notifications(g.customerId);
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Post('notifications/read')
  markRead(@CurrentGrower() g: PortalUser, @Query('id') id?: string) {
    return this.svc.markRead(g.customerId, id);
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Post('password')
  changePassword(
    @CurrentGrower() g: PortalUser,
    @Body() dto: PortalChangePasswordDto,
  ) {
    return this.svc.changePassword(g.loginId, dto.current, dto.password);
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Post('device-token')
  registerDevice(
    @CurrentGrower() g: PortalUser,
    @Body() dto: PortalDeviceTokenDto,
  ) {
    return this.svc.registerDevice(g.customerId, dto.token, dto.platform);
  }

  @UseGuards(AuthGuard('customer-jwt'))
  @Delete('device-token')
  removeDevice(@Body() dto: PortalDeviceTokenDto) {
    return this.svc.removeDevice(dto.token);
  }
}
