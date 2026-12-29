import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    /*
     * `PRISMA_LOG_QUERIES=1` par har query stdout par chhapti hai.
     *
     * Ye raftar dekhne ke liye hai. Waqt cache ke sath badalta rehta hai aur
     * gumrah karta hai — asal sawal ye hota hai ke EK request kitni queries
     * chalati hai, kyunki wo ginti data barhne par bhi wahi rehni chahiye.
     * Ek dafa aisa masla nikal chuka hai jahan har din ke liye alag queries
     * jati thin: teen mahine ki list par chhe sau se zyada.
     *
     * Rozana ke chalne mein ye band rehta hai — har query likhna apne aap
     * mein bojh hai.
     */
    super(
      process.env.PRISMA_LOG_QUERIES === '1'
        ? { log: [{ emit: 'stdout', level: 'query' }] }
        : {},
    );
  }

  async onModuleInit() {
    await this.$connect();
  }
}
