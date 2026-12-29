import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ShopPortalController } from './shop-portal.controller';
import { ShopPortalService } from './shop-portal.service';
import { ShopCustomerJwtStrategy } from './shop-customer-jwt.strategy';
import { ShopCustomersModule } from '../shop-customers/shop-customers.module';
import { LoginThrottleService } from '../auth/login-throttle.service';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'dev-secret',
      signOptions: { expiresIn: (process.env.JWT_EXPIRES || '30d') as any },
    }),
    ShopCustomersModule,
  ],
  controllers: [ShopPortalController],
  /*
   * Throttle ka apna instance hai.
   *
   * Customer ke ghalat password staff ya grower ke login ki ginti mein shamil
   * na hon — warna ek customer baar baar ghalat password daal kar counter ka
   * login band karwa sakta hai.
   */
  providers: [ShopPortalService, ShopCustomerJwtStrategy, LoginThrottleService],
})
export class ShopPortalModule {}
