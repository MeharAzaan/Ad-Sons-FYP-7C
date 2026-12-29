import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { LoginThrottleService } from './login-throttle.service';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'dev-secret',
      // Pehle ye ek saal tha — chura hua token saal bhar chalta rehta. Ab 30
      // din, aur 'sign out everywhere' se usi lamhe mara bhi ja sakta hai.
      signOptions: { expiresIn: (process.env.JWT_EXPIRES || '30d') as any },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LoginThrottleService],
})
export class AuthModule {}
