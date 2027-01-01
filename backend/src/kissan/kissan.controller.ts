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
import { KissanService } from './kissan.service';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import {
  CreateWithdrawalDto,
  PayoutDto,
  ReversePayoutDto,
  UpdateCardDto,
} from './dto/kissan.dto';

/**
 * Kissan card — card se paisa nikaal kar cash dena.
 *
 * Har signed-in admin chala sakta hai: ye counter ka rozana kaam hai, aur wahi
 * banda karta hai jo cash de raha hota hai.
 */
@Controller('kissan')
export class KissanController {
  constructor(private svc: KissanService) {}

  /**
   * Card ki fehrist.
   *
   * `withdrawals` se PEHLE likhne ki zarurat nahi — dono alag raaste hain aur
   * kisi ka naam doosre ka id nahi ban sakta.
   */
  @Get('cards')
  cards(@Query('search') search?: string) {
    return this.svc.cards(search);
  }

  @Patch('cards/:id')
  updateCard(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCardDto,
  ) {
    return this.svc.updateCard(user, id, dto);
  }

  @Get()
  list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list({ from, to, limit });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWithdrawalDto) {
    return this.svc.create(user, dto);
  }

  /** Baqaya haq baad mein ada karna — kuch aaj, kuch kal. */
  @Post(':id/payouts')
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PayoutDto,
  ) {
    return this.svc.pay(user, id, dto);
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

  @Delete(':id')
  @Roles(Role.CEO)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.remove(user, id);
  }

  /*
   * ADAIGI WAPAS LENA — MITANA NAHI, ULTI LAKEER.
   *
   * Card se paisa nikalna aur kissan ko adaigi karna do alag baatein hain.
   * Pehli ho chuki hoti hai aur apni jagah rehti hai; doosri kabhi ghalti se
   * likh di jati hai — jaise poori raqam cash mein "di gayi" likh dena jabke
   * kissan ko wo abhi mili hi nahi.
   *
   * Is liye yahan sirf adaigi wapas jati hai: raqam dobara "hamare zimme"
   * mein aa jati hai aur daraz ka paisa wapas. Asal adaigi ka khata mitaya
   * NAHI jata — us ke saath ek nayi lakeer likhi jati hai, aur poora snapshot
   * Recycle Bin mein chala jata hai.
   *
   * Wajah likhna LAZMI hai. Hindsa to baad mein bhi mil jata hai, magar
   * "kyun" sirf usi waqt maloom hota hai jab kaam kiya ja raha ho.
   *
   * SIRF CEO. Counter par rozana kaam admin karta hai; paisa wapas lena us se
   * kahin aage ki baat hai.
   */
  @Post('payouts/:id/reverse')
  @Roles(Role.CEO)
  reversePayout(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReversePayoutDto,
  ) {
    return this.svc.reversePayout(user, id, dto.reason);
  }
}
