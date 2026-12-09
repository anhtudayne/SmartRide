import { Injectable, Logger } from '@nestjs/common';
import { MatrixBuilderService } from '../routing/matrix-builder.service.js';
import { SystemConfigService } from '../system-config/system-config.service.js';
import { SearchTripDto } from './dto/search-trip.dto.js';
import { PostgisCandidateTrip } from './postgis-filter.service.js';
import { LatLng } from '../routing/interfaces/types.js';

export interface MatrixCandidateTrip extends PostgisCandidateTrip {
  tauOriginToPickupSec: number;
  tauPickupToExitSec: number;
  tauEntryToDropoffSec: number;
  tauDropoffToDestSec: number;
  pickupDetourSec: number;
  dropoffDetourSec: number;
}

@Injectable()
export class MatrixFilterService {
  private readonly logger = new Logger(MatrixFilterService.name);

  constructor(
    private readonly matrixBuilder: MatrixBuilderService,
    private readonly systemConfig: SystemConfigService,
  ) {}

  /**
   * Tầng 3: Lọc ma trận thời gian & Detour qua VietMap Matrix API v4
   * Rút gọn từ ~15 chuyến xuống ~8 chuyến
   */
  async filter(
    candidates: PostgisCandidateTrip[],
    dto: SearchTripDto,
  ): Promise<MatrixCandidateTrip[]> {
    if (candidates.length === 0) return [];

    const deltaAFactor = (await this.systemConfig.getNumber('DELTA_A_FACTOR')) ?? 1.0;
    const deltaBFactor = (await this.systemConfig.getNumber('DELTA_B_FACTOR')) ?? 1.0;

    const results: MatrixCandidateTrip[] = [];

    for (const item of candidates) {
      const trip = item.trip;

      // 1. Toạ độ các điểm mốc
      const origin: LatLng = { lat: trip.originLat, lng: trip.originLng };
      const destination: LatLng = { lat: trip.destinationLat, lng: trip.destinationLng };

      // Nếu chuyến có điểm ảo E và K thì dùng, nếu chưa có thì fallback dùng destination / origin
      const exitPoint: LatLng =
        trip.exitPointLat && trip.exitPointLng
          ? { lat: trip.exitPointLat, lng: trip.exitPointLng }
          : destination;

      const entryPoint: LatLng =
        trip.entryPointLat && trip.entryPointLng
          ? { lat: trip.entryPointLat, lng: trip.entryPointLng }
          : origin;

      const pCoord: LatLng = { lat: dto.pickup.lat, lng: dto.pickup.lng };
      const dCoord: LatLng = { lat: dto.dropoff.lat, lng: dto.dropoff.lng };

      try {
        // 2. Tính Detour Pha đón: Origin (A) -> Pickup (P) -> Exit (E)
        let tauOriginToPickupSec = 0;
        let tauPickupToExitSec = 0;
        let pickupDetourSec = 0;

        if (item.isDoorToDoorPickup) {
          const pDetour = await this.matrixBuilder.getDetourMetrics(
            origin,
            pCoord,
            exitPoint,
            'car',
            trip.departureTime,
          );

          tauOriginToPickupSec = pDetour.tauOriginToStopSec;
          tauPickupToExitSec = pDetour.tauStopToDestSec;
          pickupDetourSec = pDetour.detourSec;

          // H7: Kiểm tra Isochrone: tau(A, P) <= T_A
          const maxPickupLimitSec = (trip.pickupTimeLimitMin || 15) * 60;
          if (tauOriginToPickupSec > maxPickupLimitSec) {
            continue; // Vượt quá thời gian tài xế sẵn sàng đi đón -> Loại
          }

          // H7: Kiểm tra Detour hướng tuyến về lối ra E: Detour <= Delta_A
          const maxDetourASec = maxPickupLimitSec * deltaAFactor;
          if (pickupDetourSec > maxDetourASec) {
            continue; // Điểm đón đi ngược hướng quá xa -> Loại
          }
        }

        // 3. Tính Detour Pha trả: Entry (K) -> Dropoff (D) -> Destination (B)
        let tauEntryToDropoffSec = 0;
        let tauDropoffToDestSec = 0;
        let dropoffDetourSec = 0;

        if (item.isDoorToDoorDropoff) {
          const dDetour = await this.matrixBuilder.getDetourMetrics(
            entryPoint,
            dCoord,
            destination,
            'car',
            trip.departureTime,
          );

          tauEntryToDropoffSec = dDetour.tauOriginToStopSec;
          tauDropoffToDestSec = dDetour.tauStopToDestSec;
          dropoffDetourSec = dDetour.detourSec;

          // H8: Kiểm tra Isochrone vùng đích: tau(D, B) <= T_B
          const maxDropoffLimitSec = (trip.dropoffTimeLimitMin || 15) * 60;
          if (tauDropoffToDestSec > maxDropoffLimitSec) {
            continue; // Điểm trả vượt quá bán kính thời gian vùng đích -> Loại
          }

          // H8: Kiểm tra Detour hướng tuyến vùng đích: Detour <= Delta_B
          const maxDetourBSec = maxDropoffLimitSec * deltaBFactor;
          if (dropoffDetourSec > maxDetourBSec) {
            continue; // Điểm trả đi vòng quá xa -> Loại
          }
        }

        results.push({
          ...item,
          tauOriginToPickupSec,
          tauPickupToExitSec,
          tauEntryToDropoffSec,
          tauDropoffToDestSec,
          pickupDetourSec,
          dropoffDetourSec,
        });
      } catch (err: any) {
        this.logger.warn(`Matrix filter failed for trip ${trip.id}: ${err.message}`);
      }
    }

    return results;
  }
}
