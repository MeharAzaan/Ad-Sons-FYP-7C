import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { KissanPayoutKind } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Kissan ka haq kis shakl mein ada hua.
 *
 * Ek hi withdrawal par kai dafa istemal hota hai — aaj kuch cash, kal baqi.
 */
export class PayoutDto {
  @IsIn([
    KissanPayoutKind.CASH,
    KissanPayoutKind.ONLINE,
    KissanPayoutKind.ACCOUNT,
    KissanPayoutKind.GOODS,
  ])
  kind: KissanPayoutKind;

  @IsNumber() @Min(0.01, { message: 'Amount must be more than zero.' })
  amount: number;

  /** ONLINE par: kis account se gaya */
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;

  /**
   * ACCOUNT par: kis ke khate mein jama — DONO MEIN SE EK.
   *
   * `shopCustomerId` dukaan ka apna customer, `customerId` commission shop
   * ka grower. Ek hi raqam do khaton par nahi ja sakti, is liye server
   * dono ek sath aane par rok deta hai.
   */
  @IsOptional() @IsString() @MaxLength(40) shopCustomerId?: string;
  @IsOptional() @IsString() @MaxLength(40) customerId?: string;

  /** GOODS par: kis bill ke badle — sirf yaad rakhne ke liye */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) billNo?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

/** Card se ek dafa paisa nikalna. */
export class CreateWithdrawalDto {
  /*
   * Offline hui entry apna id saath laati hai — dobara upload par wahi paisa
   * do dafa na hile.
   */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) holder: string;

  /*
   * Sirf aakhri chaar hindse.
   *
   * Poora card number na maanga jata hai na mehfooz hota hai. Card pehchanne
   * ke liye chaar hindse kaafi hain, aur us se aage rakhna dukaan ke liye bojh
   * hai — jo cheez rakhi hi na jaye wo kabhi leak nahi ho sakti.
   */
  @Transform(trim)
  @Matches(/^[0-9]{4}$/, { message: 'Enter the last 4 digits of the card.' })
  last4: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;

  /** Card se kitna nikla — poori raqam, dono fee lagne se pehle */
  @IsNumber() @Min(1, { message: 'Amount must be more than zero.' })
  amount: number;

  /**
   * Bank ki apni fee ka tanasub — aam tor par 2%.
   *
   * Ye paisa hamein milta hi nahi: bank apna kaat kar baqi bhejta hai. Bhejne
   * ka rasta is liye khula hai ke bank kal ise badal sakta hai, aur us din
   * har purani entry ka hisaab dobara ginne se bach jaye.
   */
  @IsOptional() @IsNumber() @Min(0) bankFeePercent?: number;

  /**
   * Hamari apni fee ka tanasub — 2.5 yani 2.5%.
   *
   * Har dafa alag ho sakta hai (1.5, 1.8, 2, 2.5), is liye ye bheja jata
   * hai, kahin jama nahi rehta.
   */
  @IsOptional() @IsNumber() @Min(0) feePercent?: number;

  /** Bank se aayi hui raqam kis account mein girti hai — aam tor par BOP */
  @IsString() @MaxLength(40) inAccountId: string;

  /**
   * Us waqt jo adaigi ki gayi — na di jaye to poora haq baqaya reh jata hai.
   *
   * Ek se zyada bhi ho sakti hain: kuch cash, kuch khate mein. Jo bacha wo
   * hamare zimme rehta hai aur baad mein `POST /kissan/:id/payouts` se ada
   * hota hai.
   */
  @IsOptional() settle?: PayoutDto[];

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

export class UpdateCardDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(120)
  holder?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
}

/**
 * Adaigi wapas lene ki wajah — bheja jana lazmi hai.
 *
 * Hindsa baad mein bhi nikala ja sakta hai, magar "kyun" sirf usi waqt
 * maloom hota hai jab kaam kiya ja raha ho. Mahine baad khate par Rs 67,900
 * ki ulti lakeer dekh kar koi ye andaza nahi laga sakta ke wo adaigi likhi
 * hi ghalti se gayi thi. Is liye wajah saath chalti hai.
 */
export class ReversePayoutDto {
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(200) reason: string;
}
