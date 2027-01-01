import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBankDto {
  /** Offline banaya gaya account apna id saath laata hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @Transform(trim) @IsString() @MinLength(1, { message: 'Enter the bank name.' })
  @MaxLength(80)
  name: string;

  /** Account kis ke naam par hai */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) title?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) accountNo?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) iban?: string;
  @IsOptional() @IsString() logoUrl?: string;

  /**
   * Jo pehle se account mein para tha — manfi bhi ho sakta hai.
   *
   * Pehle yahan sifar se kam par rok thi. Us se do asli soorten rukti thin:
   * overdraft wala account (jahan bank ka apna paisa chal raha hota hai),
   * aur wo account jo software mein us waqt daala jaye jab wo pehle se
   * manfi mein ho. Aise account ka opening sifar likhne se hisaab shuru se
   * hi ghalat chalta hai — aur ye ghalti kabhi khulti nahi, kyunki koi
   * shikayat nahi hoti.
   */
  @IsOptional() @IsNumber() openingBalance?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
}

export class UpdateBankDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) accountNo?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) iban?: string;
  @IsOptional() @IsString() logoUrl?: string;
  /** Manfi bhi chalta hai — wajah upar likhi hai */
  @IsOptional() @IsNumber() openingBalance?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** Haath se paisa daalna ya nikalna. */
export class BankMoveDto {
  @IsIn(['IN', 'OUT']) direction: 'IN' | 'OUT';

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsDateString() date?: string;

  /** Offline ki gayi entry ka nishan — dobara upload par paisa do dafa darj na ho. */
  @IsOptional() @IsString() @MaxLength(64) clientRef?: string;
}

/** Ek account se doosre mein paisa. */
export class BankTransferDto {
  @IsString() @MinLength(1, { message: 'Choose the account to send to.' })
  toAccountId: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsDateString() date?: string;

  /**
   * Offline kiye gaye transfer ka nishan. Dono siron ka `srcId` yehi ban jata
   * hai, is liye dobara upload par pehchan ho jati hai.
   */
  @IsOptional() @IsString() @MaxLength(64) clientRef?: string;
}
