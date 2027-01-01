import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { ReturnReason } from '@prisma/client';
import { SalePayment } from '@prisma/client';

export class CreateShopPurchaseDto {
  @IsString() itemK: string; // cash | fert | diesel | spray | bill | fare
  @IsOptional() @IsString() forCustomerId?: string;
  @IsNumber() @IsPositive() amount: number;
  @IsOptional() @IsString() detail?: string;

  /**
   * Dukaan ke apne stock se gaya maal — kaun sa product aur kitna.
   *
   * Fertilizer/Spray ki entry par. Pehle yahan sirf ek likha hua naam hota
   * tha ("DAP") aur rupay — khata charh jata tha magar stock wahin ka wahin
   * khara rehta.
   */
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsNumber() @IsPositive() qty?: number;

  /**
   * Paisa kahan se nikla — sirf un entries par jin mein dukaan se paisa jata
   * hai (cash, diesel, bill). CREDIT yahan bemani hai: ye khud udhaar ka
   * khata hai.
   */
  @IsOptional() @IsIn([SalePayment.CASH, SalePayment.ONLINE]) method?: SalePayment;
  @IsOptional() @IsString() bankAccountId?: string;
  @IsOptional() @IsString() collectorName?: string;
  @IsOptional() @IsString() collectorRelation?: string;
  @IsOptional() @IsDateString() date?: string;
}

/**
 * Credit Khata ki entry par WAPASI.
 *
 * Do soortein hain aur dono ka sawal alag hai:
 *
 *  - MAAL (fertilizer, spray) — maqdar poochhi jati hai, rupay nahi.
 *    Rupay usi bhao par khud nikal aate hain jis par maal diya gaya tha,
 *    aur yehi theek hai: grower se us se zyada ya kam wapas lena us waqt
 *    ka faisla nahi tha.
 *
 *  - PAISA (naqdi, diesel, bill, karaya, cheque) — yahan maqdar ka koi
 *    matlab nahi, sirf raqam hai. Khali chhor dein to jitna baqi hai
 *    utna poora wapas aa jata hai.
 */
export class ReturnShopPurchaseDto {
  /**
   * Wapasi kis liye hui — maal wapas aaya, ya entry ghalat thi.
   *
   * Na bheja jaye to CUSTOMER, kyunki rozana wohi hota hai. Ghalti ka daawa
   * kabhi khud se nahi lagta: wo banda hi bata sakta hai jo sudhar kar raha
   * hai. Tafseel ke liye dekhein `common/returns/return-note.ts`.
   */
  @IsOptional() @IsIn([ReturnReason.CUSTOMER, ReturnReason.MISTAKE])
  reason?: ReturnReason;

  /** Maal wali entry par — kitni maqdar wapas aayi */
  @IsOptional() @IsNumber() @IsPositive() qty?: number;

  /** Paisa wali entry par — kitne rupay wapas aaye (khali = jitna baqi hai) */
  @IsOptional() @IsNumber() @IsPositive() amount?: number;

  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsDateString() date?: string;
}

export class CreateShopPaymentDto {
  @IsNumber() @IsPositive() amount: number;
  @IsOptional() @IsString() forCustomerId?: string;
  @IsOptional() @IsString() detail?: string;
  @IsOptional() @IsDateString() date?: string;
}
