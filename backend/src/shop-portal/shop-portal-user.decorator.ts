import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { ShopPortalUser } from './shop-customer-jwt.strategy';

/** Login kiya hua shop customer — token se, request se nahi. */
export const CurrentShopCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ShopPortalUser =>
    ctx.switchToHttp().getRequest().user,
);
