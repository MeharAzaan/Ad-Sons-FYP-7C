import {
  Body,
  Controller,
  Get,
  Ip,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Public } from '../common/decorators/public.decorator';
import { ShopPortalService } from './shop-portal.service';
import { CurrentShopCustomer } from './shop-portal-user.decorator';
import type { ShopPortalUser } from './shop-customer-jwt.strategy';
import { ShopPortalLoginDto, ShopPortalPasswordDto } from './dto/shop-portal.dto';

/**
 * Dukaan ke apne customer ka hissa — `/api/shop-portal/...`
 *
 * Poore controller par `@Public()` laga hai taake global staff guard yahan
 * chale hi na, aur us ki jagah `shop-customer-jwt` wala guard lagta hai.
 * Nateeja: ye chand raaste hi hain jahan customer ka token kaam karta hai,
 * aur baqi poora backend us ke liye band hai — bina har jagah alag taala
 * lagaye.
 *
 * Yahan koi bhi raasta khate mein kuch likhta nahi. Customer sirf dekh sakta
 * hai; badalne wali sirf ek cheez hai — us ka apna password.
 */
@Public()
@Controller('shop-portal')
export class ShopPortalController {
  constructor(private svc: ShopPortalService) {}

  // ---------- bina login ke ----------

  @Post('login')
  login(@Body() dto: ShopPortalLoginDto, @Ip() ip: string) {
    return this.svc.login(dto.email, dto.password, ip);
  }

  // ---------- login ke baad ----------

  @UseGuards(AuthGuard('shop-customer-jwt'))
  @Get('me')
  me(@CurrentShopCustomer() c: ShopPortalUser) {
    return {
      id: c.customerId,
      name: c.name,
      code: c.code,
      email: c.email,
      passwordSet: c.passwordSet,
    };
  }

  @UseGuards(AuthGuard('shop-customer-jwt'))
  @Get('khata')
  khata(@CurrentShopCustomer() c: ShopPortalUser) {
    /*
     * `c.customerId` TOKEN se aata hai, request se nahi.
     *
     * Yehi wo ek lakeer hai jo customer ko kisi aur ka khata maangne se
     * rokti hai: id bhejne ka koi rasta hai hi nahi.
     */
    return this.svc.khata(c.customerId);
  }

  @UseGuards(AuthGuard('shop-customer-jwt'))
  @Get('notifications')
  notifications(@CurrentShopCustomer() c: ShopPortalUser) {
    return this.svc.notifications(c.customerId);
  }

  @UseGuards(AuthGuard('shop-customer-jwt'))
  @Post('notifications/read')
  markRead(
    @CurrentShopCustomer() c: ShopPortalUser,
    @Query('id') id?: string,
  ) {
    return this.svc.markRead(c.customerId, id);
  }

  @UseGuards(AuthGuard('shop-customer-jwt'))
  @Post('password')
  changePassword(
    @CurrentShopCustomer() c: ShopPortalUser,
    @Body() dto: ShopPortalPasswordDto,
  ) {
    return this.svc.changePassword(c.loginId, dto.current, dto.password);
  }
}
