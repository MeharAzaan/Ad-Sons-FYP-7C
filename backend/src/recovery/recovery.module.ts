import { Global, Module } from '@nestjs/common';
import { RecoveryService } from './recovery.service';
import { RecoveryController } from './recovery.controller';

/*
 * Global — dukaan band karne wala paigham bhi yahi hisaab uthata hai.
 *
 * Us ke baghair wohi hisaab `SessionService` mein dobara likha jata, aur do
 * jagah likha hua hindsa waqt ke saath alag ho jata hai.
 */
@Global()
@Module({
  controllers: [RecoveryController],
  providers: [RecoveryService],
  exports: [RecoveryService],
})
export class RecoveryModule {}
