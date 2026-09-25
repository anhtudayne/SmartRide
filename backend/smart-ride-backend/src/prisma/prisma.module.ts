// ============================================================================
// PrismaModule — Module NestJS cho Prisma
// ============================================================================
// Import module này vào AppModule hoặc bất kỳ module nào cần truy cập DB
// Global = true: PrismaService khả dụng trong toàn bộ ứng dụng
//  ============================================================================

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
