import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ExpensesService } from './expenses.service';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expense.dto';

// Kharche har admin darj kar sakta hai (rozana mazdoori/khana counter par hi
// dete hain); badalna aur delete karna CEO ka kaam.
@Controller('expenses')
export class ExpensesController {
  constructor(private svc: ExpensesService) {}

  @Get()
  get(@Query('from') from?: string, @Query('to') to?: string) {
    return this.svc.get({ from, to });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseDto) {
    return this.svc.create(user, dto);
  }

  @Roles(Role.CEO)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.svc.update(user, id, dto);
  }

  /*
   * KHARCHA MITANE KA RAASTA YAHAN SE HATA DIYA GAYA HAI.
   *
   * Kharcha ya adaigi mitane ka matlab hota hai "ye hui hi nahi thi". Magar
   * hui to thi: paisa daraz ya account se nikla, aur us din ka hisaab us par
   * bana. Mita dene se wo chup chaap ghayab ho jati hai aur baad mein us ka
   * koi nishan nahi milta — na golak mein, na bank ke khate mein.
   *
   * Ghalat likhi hui entry ULTI ENTRY se theek hoti hai: utni hi raqam ki
   * doosri entry, wajah ke sath. Hisaab wohi banta hai jo mitane se banta,
   * magar us par likha hua rehta hai ke hua kya tha.
   *
   * `ExpensesService.remove()` apni jagah hai: purani mitayi hui entries
   * Recycle Bin se wapas aati hain. Bas wo software ke andar se kisi ke
   * haath nahi lagta.
   */
}
