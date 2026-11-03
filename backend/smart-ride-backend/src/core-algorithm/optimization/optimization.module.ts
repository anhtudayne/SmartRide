import { Module } from '@nestjs/common';
import { HeldKarpService } from './held-karp.service.js';
import { PhaseDecomposerService } from './phase-decomposer.service.js';
import { ConstraintCheckerService } from './constraint-checker.service.js';
import { MatchingScoreService } from './matching-score.service.js';
import { SystemConfigModule } from '../system-config/system-config.module.js';

@Module({
  imports: [SystemConfigModule],
  providers: [
    HeldKarpService,
    PhaseDecomposerService,
    ConstraintCheckerService,
    MatchingScoreService,
  ],
  exports: [
    HeldKarpService,
    PhaseDecomposerService,
    ConstraintCheckerService,
    MatchingScoreService,
  ],
})
export class OptimizationModule {}
