import { Module } from '@nestjs/common';
import { PostgisService } from './postgis.service.js';

@Module({
  providers: [PostgisService],
  exports: [PostgisService],
})
export class PostgisModule {}
