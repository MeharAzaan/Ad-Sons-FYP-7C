import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, LoginVerifyDto } from './dto/login.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/profile.dto';
import {
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto/reset.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

/** Asli pata — nginx ke peeche req.ip proxy ka hota hai. */
function clientIp(req: Request): string {
  const fwd = (req.headers['x-forwarded-for'] as string) || '';
  return (fwd.split(',')[0] || req.ip || '').replace('::ffff:', '').trim();
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  /**
   * Login. Website par ek hi qadam.
   *
   * Dukaan ke software se aaye to password ke baad email par code jata hai —
   * token doosre qadam par milta hai. Pehchan wahi header hai jo software har
   * request par bhejta hai.
   */
  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    const client = String(req.headers['x-client-source'] || '').toLowerCase();
    return this.auth.login(
      dto.email,
      dto.password,
      client === 'desktop',
      clientIp(req),
      { id: dto.deviceId, name: dto.deviceName },
    );
  }

  /** Software ka doosra qadam — code sahi hua to token. */
  @Public()
  @Post('login/verify')
  loginVerify(@Body() dto: LoginVerifyDto, @Req() req: Request) {
    return this.auth.loginVerify(dto.email, dto.password, dto.otp, clientIp(req), {
      id: dto.deviceId,
      name: dto.deviceName,
    });
  }

  /** Jo device is waqt yaad rakhe hue hain */
  @Get('devices')
  devices(@CurrentUser() user: AuthUser) {
    return this.auth.devices(user.id);
  }

  /** Phone gum ho jaye to us ka bharosa wapas le lo */
  @Delete('devices/:id')
  forgetDevice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.auth.forgetDevice(user.id, id);
  }

  /**
   * Har jagah se sign out — website, app, software, aur wo token bhi jo kisi
   * ne chura liya ho. Sab usi lamhe bekaar.
   */
  @Post('sign-out-everywhere')
  signOutEverywhere(@CurrentUser() user: AuthUser) {
    return this.auth.signOutEverywhere(user.id);
  }

  @Public()
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.requestPasswordReset(dto.email);
  }

  @Public()
  @Post('verify-otp')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto.email, dto.otp);
  }

  @Public()
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.email, dto.otp, dto.newPassword);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Get('team')
  team() {
    return this.auth.team();
  }

  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @Post('change-password')
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }
}
