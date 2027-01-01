import { Injectable } from '@nestjs/common';
import { AuditAction, SalePayment, TxKind } from '@prisma/client';
import { returnTag, returnNote } from '../common/returns/return-note';
import { PrismaService } from '../common/prisma/prisma.service';
import { saleCredit } from '../common/cash/sale-money';
import { Actor, EventsService } from '../common/events/events.service';
import { CounterService } from '../common/counter/counter.service';
import { money } from '../common/util/format';

/**
 * Wapasi ke baad khata halka hua ya nahi — jaanch aur durusti.
 *
 * Jab udhaar par gaya maal wapas aata hai to us ki raqam khate se ghatni
 * chahiye. Aaj ka code ye karta hai; magar dukaan ka record aaj se purana
 * hai, aur admin ki shikayat yehi thi ke kuch wapasiyan khate tak pohnchi hi
 * nahi.
 *
 * Ye service do kaam karti hai aur DONO alag rakhe gaye hain:
 *
 *  - `check()` — sirf dekhti hai. Kuch nahi badalti. Ye hamesha pehle chalti
 *    hai, aur us ka natija saamne aane ke baad hi doosra qadam uthaya jata
 *    hai. Paisay ke record mein andha "theek kar do" nahi hona chahiye.
 *  - `fix()` — jo kami mili, sirf wo bharti hai.
 *
 * Pehchan ka tareeqa
 * Wapasi aur us ke khate wali entry ke darmiyan koi seedha jorh (foreign key)
 * nahi hai — un dinon likha hi nahi gaya tha. Magar jo entry banti hai us ka
 * matn har dafa bilkul ek jaisa hota hai:
 *
 *     Return R-1042 · bill S-3310
 *
 * Aur `returnNo` kabhi dobara nahi banta. Is liye poora matn milana kaafi
 * bhi hai aur pukhta bhi — sirf "R-1042" dhoondte to "R-10421" bhi mil jata.
 */
@Injectable()
export class ReturnCheckService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private counter: CounterService,
  ) {}

  /*
   * DHOONDHNA SHURU SE, POORE JUMLE SE NAHI.
   *
   * Khate par likhe jumle ke aakhir mein ab wapasi ki wajah bhi hoti hai
   * ("… · Billing mistake"). Poora jumla milane se har NAYI wapasi "khate
   * tak nahi pohnchi" nikalti — halanke wo wahin maujood hoti, bas us par
   * ek lafz zyada likha hota.
   *
   * Us ghalat khabar ka nuqsan sirf khabar tak nahi rehta: `fix()` usi
   * fehrist par chalta hai, aur wo har aisi wapasi ki DOOSRI manfi qatar
   * bana deta — yani khata do dafa halka ho jata.
   *
   * Pehchan ka hissa hamesha jumle ke shuru mein hai (`returnTag`).
   */
  private tagFor(returnNo: string, billNo: string) {
    return returnTag(returnNo, billNo);
  }

  /**
   * Saari khate wali wapasiyan dekho, aur batao kaun si khate tak pohnchi hi
   * nahi.
   *
   * Sath hi ek doosri baat bhi saamne laate hain jo shikayat ki asal wajah ho
   * sakti hai: udhaar wale bill par CASH ya ONLINE wapasi. Aisi soorat mein
   * khata jaan boojh kar wahi ka wahi rehta hai (paisa haath se wapas kiya
   * gaya), magar agar wo ghalti se hua ho to khata bhara hua nazar aata hai —
   * bilkul wahi shikayat. Isay giná jata hai magar KHUD THEEK NAHI kiya
   * jata: us mein golak ya bank se nikla hua paisa shamil hai, aur us par
   * faisla banda hi kar sakta hai.
   */
  async check() {
    const returns = await this.prisma.saleReturn.findMany({
      orderBy: { date: 'desc' },
      include: {
        sale: {
          select: {
            billNo: true,
            payment: true,
            // Bill ke hissay — khate par kitna charha tha, wo isi se nikalta hai
            total: true,
            cashPaid: true,
            onlinePaid: true,
            customerId: true,
            shopCustomerId: true,
            shopPurchaseId: true,
            customer: { select: { name: true } },
            shopCustomer: { select: { name: true } },
          },
        },
      },
    });

    const missing: {
      returnId: string;
      returnNo: string;
      billNo: string;
      date: Date;
      customer: string;
      /** Kis khate par — dukaan ka apna customer ya commission shop ka grower */
      side: 'shopCustomer' | 'customer';
      amount: number;
      /** Kya kya nahi bana */
      needsCharge: boolean;
      needsTxn: boolean;
      needsKhata: boolean;
    }[] = [];

    const cashOnCredit: {
      returnNo: string;
      billNo: string;
      date: Date;
      customer: string;
      amount: number;
      refund: string;
    }[] = [];

    const orphan: { returnNo: string; billNo: string; amount: number }[] = [];

    for (const r of returns) {
      const s = r.sale;
      const who = s.customer?.name ?? s.shopCustomer?.name ?? '—';

      // Udhaar par bika, magar wapasi golak/bank se — khata waise ka waisa
      // Bill par khate par kuch charha tha (poora udhaar ho ya split ka hissa)
      if (saleCredit(s) > 0 && r.refund !== SalePayment.CREDIT) {
        cashOnCredit.push({
          returnNo: r.returnNo,
          billNo: s.billNo,
          date: r.date,
          customer: who,
          amount: r.total,
          refund: r.refund,
        });
        continue;
      }

      if (r.refund !== SalePayment.CREDIT) continue;

      const tag = this.tagFor(r.returnNo, s.billNo);

      if (s.shopCustomerId) {
        const hit = await this.prisma.shopCustomerCharge.count({
          where: { customerId: s.shopCustomerId, note: { startsWith: tag } },
        });
        if (!hit) {
          missing.push({
            returnId: r.id, returnNo: r.returnNo, billNo: s.billNo, date: r.date,
            customer: who, side: 'shopCustomer', amount: r.total,
            needsCharge: true, needsTxn: false, needsKhata: false,
          });
        }
      } else if (s.customerId) {
        const [txn, khata] = await Promise.all([
          this.prisma.transaction.count({
            where: { customerId: s.customerId, desc: { startsWith: tag } },
          }),
          // Credit Khata wali entry sirf tab banti hai jab bill ne wahan
          // jama bhi kiya tha — warna ghatane ko kuch hai hi nahi
          s.shopPurchaseId
            ? this.prisma.shopPurchase.count({
                where: { forCustomerId: s.customerId, detail: { startsWith: tag } },
              })
            : Promise.resolve(1),
        ]);
        if (!txn || !khata) {
          missing.push({
            returnId: r.id, returnNo: r.returnNo, billNo: s.billNo, date: r.date,
            customer: who, side: 'customer', amount: r.total,
            needsCharge: false, needsTxn: !txn, needsKhata: !khata,
          });
        }
      } else {
        // Khate wali wapasi, magar khata kisi ka bhi nahi — ye khud theek
        // nahi ho sakti, sirf batayi ja sakti hai
        orphan.push({ returnNo: r.returnNo, billNo: s.billNo, amount: r.total });
      }
    }

    const sum = (xs: { amount: number }[]) =>
      Math.round(xs.reduce((a, x) => a + x.amount, 0) * 100) / 100;

    return {
      scanned: returns.length,
      missing,
      cashOnCredit,
      orphan,
      summary: {
        /** Kitni wapasiyan khate tak pohnchi hi nahi */
        missingCount: missing.length,
        /** Aur un ki kul raqam — itna khata zyada dikha raha hai */
        missingAmount: sum(missing),
        cashOnCreditCount: cashOnCredit.length,
        cashOnCreditAmount: sum(cashOnCredit),
        orphanCount: orphan.length,
      },
    };
  }

  /**
   * Jo kami mili, wohi bhar do — aur kuch nahi.
   *
   * Har entry wahi shakl aur wahi matn le kar banti hai jo us waqt banni
   * chahiye thi, aur tareekh bhi wapasi wali hi hoti hai — aaj ki nahi. Wajah:
   * agar aaj ki tareekh dalte to purane mahine ka hisaab phir bhi ghalat
   * rehta aur is mahine ka bhi bigar jata.
   *
   * Dobara chalane se kuch nahi hota: `check()` phir se dekhta hai, aur jo
   * ban chuka hai wo mil jata hai.
   */
  async fix(actor: Actor) {
    const report = await this.check();
    const done: { returnNo: string; billNo: string; amount: number; what: string[] }[] = [];

    for (const m of report.missing) {
      const r = await this.prisma.saleReturn.findUnique({
        where: { id: m.returnId },
        include: { sale: { select: { customerId: true, shopCustomerId: true } } },
      });
      if (!r) continue;
      /*
       * Likhte waqt POORA jumla — wajah samet.
       *
       * Dhoondhte waqt sirf pehchan kaafi hai, magar jo qatar yahan BAN rahi
       * hai wo bilkul waisi honi chahiye jaisi wapasi ke waqt banti — warna
       * do raaston se ek hi cheez do shaklon mein likhi jati, aur khate par
       * wajah sirf kabhi kabhi nazar aati.
       */
      const note = returnNote(m.returnNo, m.billNo, r.reason);
      const what: string[] = [];

      await this.prisma.$transaction(async (tx) => {
        if (m.needsCharge && r.sale.shopCustomerId) {
          await tx.shopCustomerCharge.create({
            data: {
              customerId: r.sale.shopCustomerId,
              amount: -m.amount,
              note,
              date: r.date,
              byUserId: actor.id,
              byName: actor.name,
              source: actor.source ?? '',
            },
          });
          what.push('shop customer balance');
        }
        if (m.needsTxn && r.sale.customerId) {
          const receipt = await this.counter.txnReceipt();
          await tx.transaction.create({
            data: {
              customerId: r.sale.customerId,
              kind: TxKind.SHOP,
              amount: -m.amount,
              desc: note,
              receipt,
              date: r.date,
              byUserId: actor.id,
              byName: actor.name,
              source: actor.source ?? '',
              collectorName: '',
              collectorRelation: '',
            },
          });
          what.push('customer ledger');
        }
        if (m.needsKhata && r.sale.customerId) {
          await tx.shopPurchase.create({
            data: {
              item: 'Return',
              itemK: 'return',
              forCustomerId: r.sale.customerId,
              amount: -m.amount,
              detail: note,
              date: r.date,
              source: actor.source ?? '',
            },
          });
          what.push('credit khata');
        }
      });

      if (what.length) done.push({ returnNo: m.returnNo, billNo: m.billNo, amount: m.amount, what });
    }

    if (done.length) {
      const total = Math.round(done.reduce((a, x) => a + x.amount, 0) * 100) / 100;
      await this.events.log(actor, {
        verb: 'repaired returns on the khata',
        icon: 'shield',
        tone: 'gold',
        amount: total,
        action: AuditAction.UPDATE,
        entity: 'Credit Khata',
        field: 'Returns',
        oldValue: `${done.length} returns were missing from the khata`,
        newValue: `${money(total)} put back`,
        notify: {
          title: 'Returns put back on the khata',
          body: `${done.length} return${done.length === 1 ? '' : 's'} · ${money(total)}`,
          icon: 'shield',
          tone: 'gold',
          navScreen: 'udhaar',
        },
      });
    }

    return { fixed: done.length, done, after: await this.check() };
  }
}
