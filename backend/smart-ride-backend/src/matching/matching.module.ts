import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MatchingService } from './matching.service.js';
import { MatchingProcessor } from './matching.processor.js';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'matching',
    }),
  ],
  providers: [MatchingService, MatchingProcessor],
  exports: [MatchingService],
})
export class MatchingModule {}
