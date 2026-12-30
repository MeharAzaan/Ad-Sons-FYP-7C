import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { ShopCustomersService } from './shop-customers.service';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import {
  CreateShopChargeDto,
  CreateShopCustomerDto,
  CreateShopPaymentDto,
  PayToSupplierDto,
  UpdateShopCustomerDto,
  SetShopCreditLimitDto,
  ShopCustomerLoginDto,
  ShopCustomerLoginActiveDto,
} from './dto/shop-customer.dto';

/**
 * Dukaan ke apne customers. CEO aur admin dono sambhal sakte hain — counter par
 * rozana kaam admin hi karta hai.
 */
@Controller('shop-customers')
export class ShopCustomersController {
  constructor(private svc: ShopCustomersService) {}

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.svc.findAll({ search, includeInactive });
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

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateShopCustomerDto) {
    return this.svc.create(user, dto);
  }

  /**
   * Udhaar ki hadd — Admin aur CEO dono laga sakte hain.
   *
   * Ye rok nahi, khabar hai: hadd paar hote hi ittila jati hai magar counter
   * par kuch rukta nahi. Faisla dukaan ka rehta hai.
   *
   * ':id' ke saade raaste se PEHLE likha hai — warna Nest 'credit-limit' ko
   * customer ka id samajh leta.
   */
  /* ---------- customer ka apna login ----------
   *
   * CEO aur Senior Admin ke liye. Ye customer ko dukaan ke record tak
   * pohnch deta hai, is liye counter par bethe har bande ke haath mein nahi
   * hona chahiye — magar sirf CEO tak mehdood karna bhi ghalat hai, naya
   * customer aate hi login banana rozana ka kaam hai.
   */

  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  @Get(':id/login')
  getLogin(@Param('id') id: string) {
    return this.svc.getLogin(id);
  }

  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  @Post(':id/login')
  createLogin(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ShopCustomerLoginDto,
  ) {
    return this.svc.createLogin(user, id, dto.email);
  }

  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  @Delete(':id/login')
  removeLogin(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.removeLogin(user, id);
  }

  @Roles(Role.CEO, Role.SENIOR_ADMIN)
  @Patch(':id/login')
  setLoginActive(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ShopCustomerLoginActiveDto,
  ) {
    return this.svc.setLoginActive(user, id, dto.active);
  }

  @Patch(':id/credit-limit')
  setCreditLimit(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SetShopCreditLimitDto,
  ) {
    return this.svc.setCreditLimit(user, id, dto.creditLimit);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateShopCustomerDto,
  ) {
    return this.svc.update(user, id, dto);
  }

  /*
   * KHATA DAAR MITANE KA RAASTA BAND HAI.
   *
   * Us se sirf naam nahi jata tha: us ke saare bill, saari wasooliyan aur
   * khate par charhi hui har raqam saath jati thi, aur maal stock mein wapas
   * aa jata tha. Jis khate par lakhon ka hisaab chal raha ho, us par ek
   * ghalat dabao mahine ka record le dubta hai.
   *
   * Us ki jagah khata daar ko BAND kiya jata hai (`PATCH :id` par `active`):
   * naam list se hat jata hai aur poora hisaab apni jagah khara rehta hai.
   *
   * Raasta yahan se hataya gaya hai, sirf screen se button nahi — warna
   * purani POS par wo button chalta rehta, aur usi se wo nuqsaan hota jis se
   * bachne ke liye ye kiya gaya.
   */

  @Post(':id/payments')
  addPayment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateShopPaymentDto,
  ) {
    return this.svc.addPayment(user, id, dto);
  }

  /**
   * Customer ne seedha supplier ko paisa bheja — hamari taraf se.
   *
   * Ek hi kaam se do khate chukte hain, aur hamare bank se kuch nahi
   * nikalta. Tafseel service mein likhi hai.
   */
  @Post(':id/pay-supplier')
  payToSupplier(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PayToSupplierDto,
  ) {
    return this.svc.payToSupplier(user, id, dto);
  }

  /** Bina bill ke khate mein udhaar jorna — purana baqaya ya baad ka izafa. */
  @Post(':id/charges')
  addCharge(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateShopChargeDto,
  ) {
    return this.svc.addCharge(user, id, dto);
  }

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

  @Delete(':id')
  @Roles(Role.CEO)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.remove(user, id);
  }

  @Delete(':id/payments/:payId')
  @Roles(Role.CEO)
  removePaymentRow(@CurrentUser() user: AuthUser, @Param('payId') id: string) {
    return this.svc.removePayment(user, id);
  }

  @Delete(':id/charges/:chargeId')
  @Roles(Role.CEO)
  removeChargeRow(@CurrentUser() user: AuthUser, @Param('chargeId') id: string) {
    return this.svc.removeCharge(user, id);
  }
}
