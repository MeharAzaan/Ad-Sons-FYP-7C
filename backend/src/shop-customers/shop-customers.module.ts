import { Module } from '@nestjs/common';
import { BanksModule } from '../banks/banks.module';
import { ShopCustomersService } from './shop-customers.service';
import { ShopCustomersController } from './shop-customers.controller';

@Module({
  imports: [BanksModule],
  controllers: [ShopCustomersController],
  providers: [ShopCustomersService],
  exports: [ShopCustomersService],
})
export class ShopCustomersModule {}
