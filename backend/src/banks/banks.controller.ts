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
import { BanksService } from './banks.service';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import {
  BankMoveDto,
  BankTransferDto,
  CreateBankDto,
  UpdateBankDto,
} from './dto/bank.dto';

/**
 * Dukaan ke bank account.
 *
 * Har signed-in admin dekh aur chala sakta hai — counter par online payment
 * lene wala wahi hota hai, aur usay pata hona chahiye ke paisa kis account
 * mein gaya.
 */
@Controller('banks')
export class BanksController {
  constructor(private svc: BanksService) {}

  @Get()
  list(@Query('all') all?: string) {
    return this.svc.list({ all: all === '1' || all === 'true' });
  }

  /**
   * Sab accounts ki milli hui feed.
   *
   * `:id` se PEHLE likhna zaroori hai — warna Nest "activity" ko account ka
   * id samajh kar `findOne` par bhej deta hai.
   */
  @Get('activity')
  activity(
    @Query('limit') limit?: string,
    @Query('accountId') accountId?: string,
  ) {
    return this.svc.activity({ limit: Number(limit) || 60, accountId });
  }

  /**
   * Ek account ka poora khata — kaghaz par chhapne ke liye.
   *
   * `:id` wale raaste par entries `take` se kati hui hain (screen ke liye
   * kaafi), magar balance poore record se ginta hai. Us kati hui list se PDF
   * banate to chalta hua balance aakhir mein account ke asal balance tak
   * pohnchta hi nahi — aur ye farq sirf purane, bhare hue account par khulta,
   * yani wahin jahan khata sab se zyada zaroori hota hai.
   *
   * `:id` se PEHLE, warna Nest "ledger" ko id samajh leta hai... nahi, yahan
   * raasta `:id/ledger` hai, is liye tartib ka masla nahi — magar saaf rakhne
   * ke liye upar hi rakha hai.
   */
  @Get(':id/ledger')
  ledger(@Param('id') id: string) {
    return this.svc.findOne(id, 0);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.svc.findOne(id, Number(limit) || 200);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBankDto) {
    return this.svc.create(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateBankDto,
  ) {
    return this.svc.update(user, id, dto);
  }

  /** Haath se paisa daalna ya nikalna — bikri/kharche se bahar ka lenden. */
  @Post(':id/move')
  move(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: BankMoveDto,
  ) {
    return this.svc.move(user, id, dto);
  }

  /** Ek account se doosre mein paisa. */
  @Post(':id/transfer')
  transfer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: BankTransferDto,
  ) {
    return this.svc.transfer(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.remove(user, id);
  }
}
