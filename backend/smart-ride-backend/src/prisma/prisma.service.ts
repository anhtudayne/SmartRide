// ============================================================================
// PrismaService — Kết nối Prisma Client với NestJS lifecycle
// ============================================================================
// Sử dụng: Inject PrismaService vào bất kỳ Service nào cần truy cập DB
// Ví dụ: constructor(private prisma: PrismaService) {}
// ============================================================================

import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
