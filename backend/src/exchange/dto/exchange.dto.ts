import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ExchangeKind } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Paisa badalna — golak aur bank ke darmiyan. */
export class CreateExchangeDto {
  /** Offline hua kaam apna id saath laata hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  /**
   * Naam GOLAK ki taraf se hain:
   *
   *   CASH_IN    customer ne cash diya, hum ne us ke account mein bheja
   *   CASH_OUT   customer ne hamare account mein bheja, hum ne cash diya
   */
  @IsEnum(ExchangeKind) kind: ExchangeKind;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  /** Kis account se nikla ya kis mein aaya — dono soorton mein lazmi */
  @IsString() @MaxLength(40) bankAccountId: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) partyName?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) partyPhone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}
