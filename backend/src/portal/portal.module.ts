import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';
import { CustomerJwtStrategy } from './customer-jwt.strategy';
import { CustomersModule } from '../customers/customers.module';
import { LoginThrottleService } from '../auth/login-throttle.service';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'dev-secret',
      signOptions: { expiresIn: (process.env.JWT_EXPIRES || '30d') as any },
    }),
    CustomersModule,
  ],
  controllers: [PortalController],
  // Throttle ka apna instance hai — grower ke ghalat password staff ke login
  // ki ginti mein shamil na hon.
  providers: [PortalService, CustomerJwtStrategy, LoginThrottleService],
})
export class PortalModule {}
