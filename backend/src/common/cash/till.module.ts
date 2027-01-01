import { Global, Module } from '@nestjs/common';
import { TillService } from './till.service';

// Golak ka hisaab har taraf chahiye — POS, Expenses, Overview — is liye global.
@Global()
@Module({
  providers: [TillService],
  exports: [TillService],
})
export class TillModule {}
