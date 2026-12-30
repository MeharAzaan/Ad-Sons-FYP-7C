'use client';
import { ShopPortalProvider } from '@/lib/shop-portal';

/*
 * Dukaan ke apne customer ka hissa — Shell (sidebar, staff ka header) se bahar.
 *
 * Ye jaan boojh kar `(app)` ke andar nahi hai: wahan ka layout staff ka login
 * maangta hai aur na milne par front page par bhej deta hai. Customer ke paas
 * wo login hai hi nahi, aur usay dukaan ka sidebar dikhna bhi nahi chahiye.
 */
export default function ShopPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ShopPortalProvider>{children}</ShopPortalProvider>;
}
