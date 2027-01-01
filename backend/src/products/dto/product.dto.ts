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
import { SalePayment } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateProductDto {
  /** Offline banaya gaya record apna id saath laata hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Product name is required.' })
  @MaxLength(120)
  name: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) code?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) category?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) unit?: string;
  @IsOptional() @IsString() imageUrl?: string;

  @IsNumber() @Min(0, { message: 'Cost price cannot be negative.' })
  costPrice: number;

  @IsNumber() @Min(0, { message: 'Sell price cannot be negative.' })
  sellPrice: number;

  @IsOptional() @IsNumber() @Min(0) lowStockAt?: number;

  // Pehla stock — product banate waqt hi "kitna aaya aur kahan se" bhar sakte hain
  @IsOptional() @IsNumber() @Min(0) openingQty?: number;
  @IsOptional() @IsString() supplierId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) stockNote?: string;
}

export class UpdateProductDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) code?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) category?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) unit?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsNumber() @Min(0) costPrice?: number;
  @IsOptional() @IsNumber() @Min(0) sellPrice?: number;
  @IsOptional() @IsNumber() @Min(0) lowStockAt?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** Maal dukaan mein aaya — quantity, kahan se, kis bhao par, paisa diya ya udhaar. */
export class AddStockDto {
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsNumber() @Min(0.0001, { message: 'Quantity must be greater than zero.' })
  qty: number;

  @IsNumber() @Min(0, { message: 'Cost price cannot be negative.' })
  costPrice: number;

  @IsOptional() @IsString() supplierId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;

  // Maal aane par sell price bhi badal sakta hai
  @IsOptional() @IsNumber() @Min(0) sellPrice?: number;

  /** Jo paisa us waqt diya, wo cash tha ya online (kuch na diya ho to CREDIT). */
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE, SalePayment.CREDIT]) payment?: SalePayment;

  /**
   * Us waqt kitna paisa diya. Na bheja jaye to purana tareeqa chalta hai:
   * CREDIT par kuch nahi, warna poori raqam.
   */
  @IsOptional() @IsNumber() @Min(0) paidNow?: number;

  /** Online adaigi kis bank account se gayi */
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;

  /**
   * Ye maal supplier ke TOP UP se liya ja raha hai.
   *
   * Aisi soorat mein abhi koi paisa nahi nikalta — wo advance dene ke waqt hi
   * nikal chuka tha. Kitna Top Up baqi hai, ye jaanch service mein hoti hai:
   * DTO ko sirf itna maloom hai ke khana bhara hai ya nahi.
   */
  @IsOptional() @IsBoolean() useTopUp?: boolean;

  /**
   * Is maal ki qeemat un ke DENDAY se kaat do.
   *
   * Sirf us supplier par jo hamara khata daar bhi hai. Aisa banda hum se maal
   * leta bhi hai aur hamein deta bhi hai, aur us ka asal hisaab dono ka farq
   * hota hai. Us se maal lete waqt sab se seedha raasta yehi hai: paisa kisi
   * daraz ya account se nikle hi na, bas un ka dena utna kam ho jaye.
   */
  @IsOptional() @IsBoolean() settleFromCustomer?: boolean;

  /** Maal aane par product ki tasveer bhi lag/badal sakti hai. */
  @IsOptional() @IsString() imageUrl?: string;
}

/** Supplier ko adaigi — poori ya thori. */
export class PaySupplierDto {
  /** Offline hui adaigi apna id saath laati hai — dobara upload par duplicate na bane. */
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @IsNumber() @Min(0.01, { message: 'Amount must be greater than zero.' })
  amount: number;

  // Supplier ko adaigi cash mein hoti hai ya online — aur koi soorat nahi
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE]) method?: SalePayment;
  /** Online adaigi kis bank account se gayi */
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;

  /*
   * Paisa kis ke account mein gaya — supplier ka bank.
   *
   * Yahan optional hain kyunki cash ki adaigi par in ka koi matlab nahi.
   * Online par lazmi hone ki jaanch service mein hai, jahan `method` maloom
   * hota hai — DTO akela wo faisla nahi kar sakta.
   */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) toBankName?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) toAccountTitle?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) toAccountNo?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

export class CreateSupplierDto {
  @IsOptional() @IsString() @MaxLength(40) id?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Supplier name is required.' })
  @MaxLength(120)
  name: string;

  /**
   * Software se PEHLE ka baqaya — jo is supplier ka pehle se dena tha.
   *
   * Bina is ke khata sifar se shuru hota hai, halanke asal mein purana udhaar
   * chal raha hota hai — aur farq tab khulta hai jab supplier apna hisaab le
   * kar aata hai. Manfi bhi chalta hai: kabhi hum ne pehle se zyada de rakha
   * hota hai, is liye yahan sifar ki rok nahi.
   */
  @IsOptional() @IsNumber() openingBalance?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) address?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;

  /**
   * Is supplier ke sath ADVANCE (Top Up) ka intezaam hai ya nahi.
   *
   * Ye faisla DUKAAN ka hai, hisaab ka nahi. Pehle wo balance se nikala jata
   * tha — "manfi hai, matlab advance para hai" — aur wo andaza ghalat nikla:
   * manfi balance purane hisaab, wapasi ya zyada adaigi se bhi hota hai, aur
   * un mein se kisi ka matlab advance nahi.
   *
   * Pehle ye khana sirf database mein badla ja sakta tha. Us ka matlab ye tha
   * ke naya intezaam banne par har dafa code badalna parta — aur wo kaam
   * dukaan khud nahi kar sakti thi.
   */
  @IsOptional() @IsBoolean() allowTopUp?: boolean;
}

export class UpdateSupplierDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) address?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  /** Purana baqaya — manfi bhi chalta hai, wajah upar likhi hai */
  @IsOptional() @IsNumber() openingBalance?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  /** Advance (Top Up) ka intezaam — wajah upar likhi hai */
  @IsOptional() @IsBoolean() allowTopUp?: boolean;
}

/** CEO ka elaan: is product ka kitna maal khareeda gaya. */
/**
 * KHAREED PAR WAPASI — maal supplier ko wapas.
 *
 * Maqdar poochhi jati hai, rupay nahi. Rupay usi bhao par khud nikal aate
 * hain jis par maal aaya tha, aur supplier ka denda utna hi halka ho jata
 * hai.
 *
 * `refund` alag sawal hai: us waqt jo paisa diya gaya tha, wo WAPAS aaya ya
 * nahi. Aksar nahi aata — supplier khate par kaat deta hai, aur agli khareed
 * us mein se nikal jati hai. Magar kabhi naqd wapas bhi karta hai, aur us
 * soorat mein wo paisa daraz ya account mein waqai aata hai. Andaza lagana
 * dono taraf ghalat nikalta hai, is liye sawal poochha jata hai.
 */
export class ReturnStockDto {
  @IsNumber() @Min(0.0001, { message: 'Quantity must be greater than zero.' })
  qty: number;

  /** 'none' = sirf khate par kam, 'cash' = daraz mein aaya, 'online' = account mein */
  @IsOptional() @IsIn(['none', 'cash', 'online']) refund?: string;
  @IsOptional() @IsString() @MaxLength(40) bankAccountId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsDateString() date?: string;
}

export class DeclarePurchaseDto {
  @IsString() productId: string;

  @IsNumber() @Min(0.0001, { message: 'Quantity must be greater than zero.' })
  qty: number;

  @IsOptional() @IsNumber() @Min(0) costPrice?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) supplier?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
}
