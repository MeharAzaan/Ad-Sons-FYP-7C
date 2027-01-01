import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type LinkedSale = Prisma.SaleGetPayload<{ include: { items: true } }>;

/**
 * Udhaar par hui POS sale ki zanjeer.
 *
 * Jab shop se kisi website customer ko udhaar par maal diya jata hai to teen
 * cheezein banti hain: `Sale` (POS ka bill), `ShopPurchase` (Credit Khata ki
 * row) aur `Transaction` (customer ke khate ki entry). Teenon ek hi waqia hain.
 *
 * Aage ke sire se — yani POS ki Sales list se — delete karne par teenon saath
 * jati theen aur maal stock mein wapas aa jata tha. Magar peeche ke sire se —
 * customer ke ledger se ya Credit Khata se — `Sale` chhoot jati thi: bill POS
 * ki list mein para rehta tha aur becha hua maal stock mein wapas nahi aata
 * tha. Ye service wohi khala bharti hai, aur teenon raaste ek jaisa bartao
 * karen is liye alag rakhi gayi hai.
 */
@Injectable()
export class SaleLinkService {
  constructor(private prisma: PrismaService) {}

  /** In Credit Khata rows se juri hui POS sales (items samet). */
  async findByPurchaseIds(purchaseIds: string[]): Promise<LinkedSale[]> {
    const ids = purchaseIds.filter(Boolean);
    if (!ids.length) return [];
    return this.prisma.sale.findMany({
      where: { shopPurchaseId: { in: ids } },
      include: { items: true },
    });
  }

  /** Recycle Bin ke snapshot ke liye — sale aur uske items alag alag. */
  binMirrors(sales: LinkedSale[]) {
    if (!sales.length) return {};
    const rows = sales.map(({ items: _items, ...row }) => row);
    return { sale: rows, saleItem: sales.flatMap((s) => s.items) };
  }

  /**
   * Sale mitane aur becha hua maal wapas stock mein daalne ke ops.
   *
   * Baqi delete ke ops ke saath ek hi `$transaction` mein chalte hain — ya sab
   * ho ya kuch na ho, warna maal aur bill ka hisaab bigar sakta hai.
   *
   * Jo product khud delete ho chuka ho us ka stock nahi barhaya jata: wo row
   * maujood hi nahi, aur uspar `update` chalane se poori transaction ulat jati.
   * (SaleItem rows Sale ke saath khud cascade ho jati hain.)
   */
  async deleteOps(sales: LinkedSale[]): Promise<Prisma.PrismaPromise<unknown>[]> {
    if (!sales.length) return [];

    const productIds = [
      ...new Set(
        sales.flatMap((s) =>
          s.items.map((i) => i.productId).filter((x): x is string => !!x),
        ),
      ),
    ];
    const alive = new Set(
      (
        await this.prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true },
        })
      ).map((p) => p.id),
    );

    const ops: Prisma.PrismaPromise<unknown>[] = [];
    for (const s of sales) {
      for (const i of s.items) {
        if (i.productId && alive.has(i.productId)) {
          ops.push(
            this.prisma.product.update({
              where: { id: i.productId },
              data: { stockQty: { increment: i.qty } },
            }),
          );
        }
      }
      ops.push(this.prisma.sale.delete({ where: { id: s.id } }));
    }
    return ops;
  }
}
