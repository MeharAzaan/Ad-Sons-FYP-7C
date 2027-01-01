import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ShopService } from './shop.service';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import {
  CreateShopPaymentDto,
  CreateShopPurchaseDto,
  ReturnShopPurchaseDto,
} from './dto/shop.dto';
import { ReturnCheckService } from './return-check.service';
import { ProfitService } from './profit.service';

@Controller('shop')
export class ShopController {
  constructor(
    private svc: ShopService,
    private returns: ReturnCheckService,
    private profitSvc: ProfitService,
  ) {}

  @Get()
  get() {
    return this.svc.get();
  }

  /* Traders ka munafa — Profit screen ka data. Pehle POS module se aata tha. */
  @Get('profit')
  profit(@Query('from') from?: string, @Query('to') to?: string) {
    return this.profitSvc.profit(from, to);
  }

  /**
   * Wapasi ke baad khata halka hua ya nahi — sirf dekhta hai.
   *
   * Ye kuch nahi badalta, is liye Senior Admin bhi dekh sakta hai: shikayat
   * aksar usi ke paas aati hai, aur usay ye kehne ka haq hona chahiye ke
   * "haan, waqai chhe entries reh gayi hain" — CEO ka intezaar kiye baghair.
   */
  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  @Get('return-check')
  returnCheck() {
    return this.returns.check();
  }

  /**
   * Aur ab wo kami bhar do — sirf CEO.
   *
   * Ye khate ki raqmein badalta hai, is liye ikhtiyar wahin rehna chahiye
   * jahan paisay ke faisle hote hain.
   */
  @Roles(Role.CEO)
  @Post('return-check/fix')
  returnFix(@CurrentUser() user: AuthUser) {
    return this.returns.fix(user);
  }

  @Post('purchases')
  addPurchase(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateShopPurchaseDto,
  ) {
    return this.svc.addPurchase(user, dto);
  }

  /**
   * Maal wapas — mitane ke bajaye wapasi.
   *
   * Ye raasta dukaan ke software mein nahi hai: commission shop ka khata,
   * fasal aur season us ke daaere se bahar hain. Wapasi wahin se honi
   * chahiye jahan poora record saamne hota hai aur asar dikhta hai.
   */
  @Roles(Role.CEO)
  @Post('purchases/:id/returns')
  returnPurchase(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReturnShopPurchaseDto,
  ) {
    return this.svc.returnPurchase(user, id, dto);
  }

  @Roles(Role.CEO)
  @Post('payments')
  addPayment(@CurrentUser() user: AuthUser, @Body() dto: CreateShopPaymentDto) {
    return this.svc.addPayment(user, dto);
  }

  /*
   * ENTRY MITANE KA RAASTA YAHAN SE HATA DIYA GAYA HAI.
   *
   * Har entry ek waqia hai jo ho chuka: maal gaya, paisa nikla, khata
   * charha. Mita dene se wo waqia hi ghayab ho jata hai — hindse chup chaap
   * badal jate hain aur agli dafa hisaab milate waqt dono taraf ke jorh
   * alag nikalte hain. Us farq ki jarh dhoondhna mahine baad namumkin hota
   * hai.
   *
   * Ghalat entry ULTI ENTRY se theek hoti hai: maal wapas aaya to wapasi,
   * paisa ghalat gaya to us ke saamne wali lakeer. Dono soorton mein record
   * apni jagah rehta hai aur hisaab bhi theek ho jata hai.
   */

  /*
   * MITANE KA RAASTA — SIRF CEO KE LIYE.
   *
   * Ye kaam pehle se code mein maujood tha magar koi darwaza us tak nahi jata
   * tha. Har ek Recycle Bin mein poora snapshot mehfooz karta hai, mirror
   * qatarein saath le jata hai, maal stock mein wapas daalta hai, aur audit
   * par likh deta hai ke kis ne mitaya — is liye ghalti wapas aa sakti hai.
   *
   * Admin ke liye band hai. Counter par rozana kaam admin karta hai, aur
   * mitane ka asar us se kahin aage jata hai.
   */

  @Delete('purchases/:id')
  @Roles(Role.CEO)
  removePurchase(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.deletePurchase(user, id);
  }

  @Delete('payments/:id')
  @Roles(Role.CEO)
  removePayment(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.deletePayment(user, id);
  }
}
