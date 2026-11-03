import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OsrmRoutingProvider } from './osrm/osrm-routing.provider.js';
import { VietMapRoutingProvider } from './vietmap/vietmap-routing.provider.js';
import { MapboxIsochroneService } from './mapbox/mapbox-isochrone.service.js';
import { MatrixCacheService } from './matrix-cache.service.js';
import { MatrixBuilderService } from './matrix-builder.service.js';

import { MATRIX_PROVIDER, ROUTE_PROVIDER } from './routing.constants.js';

export { MATRIX_PROVIDER, ROUTE_PROVIDER };

@Module({
  providers: [
    OsrmRoutingProvider,
    VietMapRoutingProvider,
    MapboxIsochroneService,
    MatrixCacheService,
    MatrixBuilderService,
    {
      provide: MATRIX_PROVIDER,
      useFactory: (
        config: ConfigService,
        vietmap: VietMapRoutingProvider,
        osrm: OsrmRoutingProvider,
      ) => {
        const providerName = config.get<string>('MATRIX_PROVIDER', 'vietmap');
        return providerName === 'osrm' ? osrm : vietmap;
      },
      inject: [ConfigService, VietMapRoutingProvider, OsrmRoutingProvider],
    },
    {
      provide: ROUTE_PROVIDER,
      useFactory: (
        config: ConfigService,
        vietmap: VietMapRoutingProvider,
        osrm: OsrmRoutingProvider,
      ) => {
        const providerName = config.get<string>('ROUTE_PROVIDER', 'vietmap');
        return providerName === 'osrm' ? osrm : vietmap;
      },
      inject: [ConfigService, VietMapRoutingProvider, OsrmRoutingProvider],
    },
  ],
  exports: [
    OsrmRoutingProvider,
    VietMapRoutingProvider,
    MapboxIsochroneService,
    MatrixCacheService,
    MatrixBuilderService,
    MATRIX_PROVIDER,
    ROUTE_PROVIDER,
  ],
})
export class RoutingModule {}

