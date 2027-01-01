import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ExpenseKind, ExpenseScope, SalePayment } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateExpenseDto {
  /** Offline banaya gaya record apna id saath laata hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsEnum(ExpenseKind) kind: ExpenseKind;
  @IsOptional() @IsEnum(ExpenseScope) scope?: ExpenseScope;

  // Optional — server har kism ke hisaab se khud bana leta hai (mazdoor ka
  // naam, kis mahine ki tankhwah waghera). Sirf "Other" par user khud likhta hai.
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) title?: string;

  /** "YYYY-MM" — tankhwah aur bill kis mahine ka hai. */
  @IsOptional() @IsString() @MaxLength(7) period?: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  /**
   * Paisa kahan se gaya — cash (golak) ya online (account).
   *
   * Optional aur default CASH: purani app aur offline mein ruke hue kharche
   * ye field nahi bhejte, aur unka matlab wahi hai jo pehle tha.
   */
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE])
  method?: SalePayment;

  /** Online kharcha kis bank account se gaya */
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) paidTo?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsBoolean() monthly?: boolean;
  @IsOptional() @IsDateString() date?: string;
}

export class UpdateExpenseDto {
  @IsOptional() @IsEnum(ExpenseKind) kind?: ExpenseKind;
  @IsOptional() @IsEnum(ExpenseScope) scope?: ExpenseScope;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(7) period?: string;
  @IsOptional() @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE]) method?: SalePayment;
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) paidTo?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsBoolean() monthly?: boolean;
  @IsOptional() @IsDateString() date?: string;
}
