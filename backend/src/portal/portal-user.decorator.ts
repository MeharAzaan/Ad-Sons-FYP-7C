import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { PortalUser } from './customer-jwt.strategy';

/** Logged-in grower. Portal ke har raaste par yehi aata hai. */
export const CurrentGrower = createParamDecorator(
  (data: keyof PortalUser | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest();
    return data ? req.user?.[data] : (req.user as PortalUser);
  },
);
