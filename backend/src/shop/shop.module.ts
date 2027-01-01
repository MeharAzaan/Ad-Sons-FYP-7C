import { Module } from '@nestjs/common';
import { ShopService } from './shop.service';
import { ShopController } from './shop.controller';
import { CustomersModule } from '../customers/customers.module';
import { BanksModule } from '../banks/banks.module';
import { ReturnCheckService } from './return-check.service';
import { ProfitService } from './profit.service';

@Module({
  imports: [CustomersModule, BanksModule],
  controllers: [ShopController],
  providers: [ShopService, ReturnCheckService, ProfitService],
})
export class ShopModule {}
