'use client';
import { PortalProvider } from '@/lib/portal';

/*
 * Grower ka hissa — dukaan ke Shell (sidebar, staff ka header) se bahar.
 *
 * Ye jaan boojh kar `(app)` ke andar nahi hai: wahan ka layout staff ka login
 * maangta hai aur na milne par front page par bhej deta hai. Grower ke paas
 * wo login hai hi nahi, aur us ko dukaan ka sidebar dikhna bhi nahi chahiye.
 */
export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PortalProvider>{children}</PortalProvider>;    
}
// f
