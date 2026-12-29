import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  password: string;

  /**
   * Is device ka apna nishan — app khud banati hai aur mehfooz rakhti hai.
   *
   * Na aaye to purana tareeqa chalta hai, aur website par yehi soorat hai:
   * browser ka koi mustaqil nishan hota hi nahi. Aaye to NAYE device par
   * pehli dafa email ka code maanga jata hai.
   */
  @IsOptional() @IsString() @MaxLength(120) deviceId?: string;

  /** "Rizwan ka phone" jaisa naam — sirf pehchanne ke liye */
  @IsOptional() @IsString() @MaxLength(80) deviceName?: string;
}

/** Software ka doosra qadam — email par aaya code. */
export class LoginVerifyDto extends LoginDto {
  @IsString()
  @MinLength(4)
  otp: string;
}
