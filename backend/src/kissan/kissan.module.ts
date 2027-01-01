import { Module } from '@nestjs/common';
import { KissanService } from './kissan.service';
import { KissanController } from './kissan.controller';
import { BanksModule } from '../banks/banks.module';
import { CustomersModule } from '../customers/customers.module';

@Module({
  imports: [BanksModule, CustomersModule],
  controllers: [KissanController],
  providers: [KissanService],
  exports: [KissanService],
})
export class KissanModule {}
