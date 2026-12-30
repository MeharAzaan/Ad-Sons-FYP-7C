import {
  IsBoolean,
  IsEmail,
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
import { SalePayment } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateShopCustomerDto {
  /** Offline banaya gaya record apna id saath laata hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Customer name is required.' })
  @MaxLength(120)
  name: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) address?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;

  /** Purana baqaya jo register par likha tha — customer banate hi khate mein. */
  @IsOptional() @IsNumber() @Min(0) openingBalance?: number;
}

/** Bina bill ke khate mein udhaar jorna — purana baqaya ya baad ka izafa. */
export class CreateShopChargeDto {
  /** Offline darj hui entry apna id saath laati hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;

  /**
   * Dukaan ne ye raqam AAJ kharch bhi ki (jaise rickshaw ka karaya).
   *
   * Khali chhorne ka matlab purana baqaya hai — sirf khate par charhta hai,
   * paisa aaj nikla hi nahi. Ye khana bhare bina paisa golak ya bank se nahi
   * katta, aur wohi purana chalta hua tareeqa hai.
   */
  @IsOptional() @IsBoolean() paidOut?: boolean;

  /** Kharch kiya ho to — cash (golak se) ya online (account se) */
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE]) method?: SalePayment;
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;
}

export class UpdateShopCustomerDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) address?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** Udhaar ki wasooli — cash ya online. */
export class CreateShopPaymentDto {
  /** Offline hui wasooli apna id saath laati hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  // Wasooli cash mein aati hai ya online — udhaar ya split ka yahan koi matlab nahi
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE]) method?: SalePayment;
  /** Online wasooli kis bank account mein aayi */
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

/**
 * Customer ne seedha SUPPLIER ko paisa bheja — hamari taraf se.
 *
 * Ek hi kaam se do khate chukte hain: customer ka hamare saath, aur hamara
 * supplier ke saath. Paisa hamare kisi bank se guzarta hi nahi, is liye
 * yahan hamare account ka koi zikr nahi — sirf do bahar wale account:
 * customer ne kahan se bheja, aur supplier ne kahan wusool kiya.
 */
export class PayToSupplierDto {
  /** Offline hui entry apna id saath laati hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsString() @MaxLength(40) supplierId: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  // ---- customer ne kahan se bheja ----
  @Transform(trim) @IsString() @MaxLength(80) fromBankName: string;
  @Transform(trim) @IsString() @MaxLength(80) fromAccountTitle: string;
  /**
   * Jo hawala customer ne likha — misal: "for AD & Sons Commission Shop".
   * Isi se supplier pehchanta hai ke raqam kis ke khate mein jani hai, is
   * liye ye lazmi hai: bina is ke supplier ko pata hi nahi chalta.
   */
  @Transform(trim) @IsString() @MaxLength(120) reference: string;

  // ---- supplier ne kahan wusool kiya ----
  @Transform(trim) @IsString() @MaxLength(80) toBankName: string;
  @Transform(trim) @IsString() @MaxLength(80) toAccountTitle: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) toAccountNo?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

/**
 * Udhaar ki hadd.
 *
 * Alag DTO is liye ke ye alag ikhtiyar hai: hadd rozana ka faisla hai aur
 * counter par hota hai, is liye Admin bhi laga sakta hai.
 */
export class SetShopCreditLimitDto {
  /** Sifar yani koi hadd nahi */
  @IsNumber() @Min(0) creditLimit: number;
}

/** Customer ka apna login — us ki Gmail. */
export class ShopCustomerLoginDto {
  @IsEmail() email: string;
}

/** Login chaalu ya band. */
export class ShopCustomerLoginActiveDto {
  @IsBoolean() active: boolean;
}
