import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class PortalLoginDto {
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Please enter your password.' })
  password!: string;
}

export class PortalForgotDto {
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;
}

export class PortalResetDto {
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @IsString()
  otp!: string;

  // Chhota password rakhne ki ijazat nahi — reset ke baad grower ka apna hai,
  // dukaan wala default nahi.
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters.' })
  password!: string;
}

export class PortalChangePasswordDto {
  @IsString()
  current!: string;

  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters.' })
  password!: string;
}

export class PortalDeviceTokenDto {
  @IsString()
  token!: string;

  @IsOptional()
  @IsString()
  platform?: string;
}
