import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { BanksModule } from '../banks/banks.module';
import { ShopCustomersModule } from '../shop-customers/shop-customers.module';
import { ProductsService } from './products.service';
import { ImageEnhanceService } from './image-enhance.service';
import { ProductsController } from './products.controller';

@Module({
  // Memory storage — controller khud file likhta hai (naam aur extension
  // validate karne ke baad), taake koi bhi file bina check ke disk par na jaye.
  imports: [
    BanksModule,
    // Jo supplier hamara khata daar bhi hai — us se maal lene par raqam
    // dono khaton se isi raaste se kaati jati hai
    ShopCustomersModule,
    MulterModule.register({ limits: { fileSize: 5 * 1024 * 1024 } }),
  ],
  controllers: [ProductsController],
  providers: [ProductsService, ImageEnhanceService],
  // Chhapne wala module supplier ka khata isi se leta hai — do jagah wahi
  // hisaab likhne se do jawab ban jate
  exports: [ProductsService],
})
export class ProductsModule {}
