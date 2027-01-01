import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ExchangeService } from './exchange.service';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { CreateExchangeDto } from './dto/exchange.dto';

/**
 * Paisa badalna — golak aur bank ke darmiyan.
 *
 * Har signed-in admin kar sakta hai: ye counter ka rozana kaam hai, aur wahi
 * banda karta hai jo cash le raha hota hai.
 */
@Controller('exchange')
export class ExchangeController {
  constructor(private svc: ExchangeService) {}

  @Get()
  list(@Query('limit') limit?: string) {
    return this.svc.list(Number(limit) || 60);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExchangeDto) {
    return this.svc.create(user, dto);
  }
}
