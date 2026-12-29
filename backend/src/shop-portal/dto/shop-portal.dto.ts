import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class ShopPortalLoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) @MaxLength(100) password: string;
}

export class ShopPortalPasswordDto {
  @IsString() @MinLength(1) @MaxLength(100) current: string;
  /**
   * Aath harf ki hadd.
   *
   * Ye khata paise ka hai, aur chaar harf ka password minton mein toot jata
   * hai. Aath koi bari zehmat nahi aur farq bohat bara hai.
   */
  @IsString() @MinLength(8) @MaxLength(100) password: string;
}
