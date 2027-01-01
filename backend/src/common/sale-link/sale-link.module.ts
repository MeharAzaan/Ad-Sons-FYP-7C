import { Global, Module } from '@nestjs/common';
import { SaleLinkService } from './sale-link.service';

// Global — customers, shop aur pos, teenon delete ke waqt isi ko poochte hain.
// (Alag module is liye ke PosModule pehle hi CustomersModule par munhasir hai;
// seedha inject karne se do module ek doosre ka chakkar bana lete.)
@Global()
@Module({
  providers: [SaleLinkService],
  exports: [SaleLinkService],
})
export class SaleLinkModule {}
