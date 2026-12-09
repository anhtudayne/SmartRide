import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PostgisModule } from '../postgis/postgis.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { OptimizationModule } from '../optimization/optimization.module.js';
import { SystemConfigModule } from '../system-config/system-config.module.js';

import { SqlFilterService } from './sql-filter.service.js';
import { PostgisFilterService } from './postgis-filter.service.js';
import { MatrixFilterService } from './matrix-filter.service.js';
import { WhatifFilterService } from './whatif-filter.service.js';
import { TripSearchService } from './trip-search.service.js';
import { TripSearchController } from './trip-search.controller.js';

@Module({
  imports: [
    PrismaModule,
    PostgisModule,
    GeoModule,
    RoutingModule,
    OptimizationModule,
    SystemConfigModule,
  ],
  controllers: [TripSearchController],
  providers: [
    SqlFilterService,
    PostgisFilterService,
    MatrixFilterService,
    WhatifFilterService,
    TripSearchService,
  ],
  exports: [
    SqlFilterService,
    PostgisFilterService,
    MatrixFilterService,
    WhatifFilterService,
    TripSearchService,
  ],
})
export class TripSearchModule {}
