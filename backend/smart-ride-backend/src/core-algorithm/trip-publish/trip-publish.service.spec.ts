import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TripPublishService } from './trip-publish.service.js';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

describe('TripPublishService', () => {
  let service: TripPublishService;
  let mockPrisma: any;
  let mockPostgis: any;
  let mockIsochrone: any;
  let mockRouteProvider: any;
  let mockRouteCalculator: any;
  let mockSysConfig: any;

  beforeEach(() => {
    mockPrisma = {
      trip: {
        create: vi.fn(),
        findFirst: vi.fn(),
      },
      routeDetail: {
        create: vi.fn(),
      },
      routeStop: {
        createMany: vi.fn(),
      },
      vehicle: {
        findFirst: vi.fn(),
      },
      verificationRecord: {
        findMany: vi.fn().mockResolvedValue([{ status: 'APPROVED' }]),
      },
      driverWallet: {
        findUnique: vi.fn().mockResolvedValue({ balance: 500000, minimumBalance: 100000 }),
      },
      $transaction: vi.fn((callback: (tx: any) => Promise<any>) => callback(mockPrisma)),
    };

    mockPostgis = {
      calcDistanceMeters: vi.fn(),
      updateTripGeometries: vi.fn(),
    };

    mockIsochrone = {
      getIsochronePolygon: vi.fn().mockResolvedValue({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [[[108.8, 15.1], [108.82, 15.1], [108.82, 15.12], [108.8, 15.12], [108.8, 15.1]]],
            },
            properties: {},
          },
        ],
      }),
    };

    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
        distanceM: 135000,
        durationSec: 7200,
        hasToll: true,
        hasCongestion: false,
      }),
    };

    mockRouteCalculator = {
      decodePolyline: vi.fn().mockReturnValue([
        { lat: 15.12, lng: 108.79 },
        { lat: 15.5, lng: 108.5 },
        { lat: 16.05, lng: 108.2 },
      ]),
      calculateExitEntryPoints: vi.fn().mockReturnValue({
        exitLat: 15.2,
        exitLng: 108.75,
        entryLat: 15.95,
        entryLng: 108.25,
      }),
      polylineToGeoJson: vi.fn().mockReturnValue(
        JSON.stringify({
          type: 'LineString',
          coordinates: [[108.79, 15.12], [108.5, 15.5], [108.2, 16.05]],
        }),
      ),
      extractHighwaySegment: vi.fn().mockReturnValue('mock_highway_segment_polyline'),
    };

    mockSysConfig = {
      getNumber: vi.fn().mockResolvedValue(1),
    };

    service = new TripPublishService(
      mockPrisma,
      mockPostgis,
      mockIsochrone,
      mockRouteProvider,
      mockRouteCalculator,
      mockSysConfig,
    );
  });

  describe('getRouteOptions', () => {
    it('should return route options from provider', async () => {
      const result = await service.getRouteOptions({
        originLat: 15.12,
        originLng: 108.79,
        destinationLat: 16.05,
        destinationLng: 108.2,
      });

      expect(result).toHaveLength(1);
      expect(result[0].distanceM).toBe(135000);
      expect(result[0].hasToll).toBe(true);
      expect(mockRouteProvider.route).toHaveBeenCalled();
    });

    it('should throw BadRequestException if origin and destination are identical', async () => {
      await expect(
        service.getRouteOptions({
          originLat: 10.7712,
          originLng: 106.7231,
          destinationLat: 10.7712,
          destinationLng: 106.7231,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if distance between origin and destination is < 100m', async () => {
      await expect(
        service.getRouteOptions({
          originLat: 10.7712,
          originLng: 106.7231,
          destinationLat: 10.7715,
          destinationLng: 106.7233,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getZonePreview', () => {
    it('should return isochrone GeoJSON from service', async () => {
      const result = await service.getZonePreview(15.12, 108.79, 15, 'car');
      expect(result.type).toBe('FeatureCollection');
      expect(mockIsochrone.getIsochronePolygon).toHaveBeenCalledWith(
        { lat: 15.12, lng: 108.79 },
        15,
        'car',
      );
    });
  });

  describe('createTrip', () => {
    const validDto: any = {
      originAddress: 'Quảng Ngãi',
      originLat: 15.12,
      originLng: 108.79,
      destinationAddress: 'Đà Nẵng',
      destinationLat: 16.05,
      destinationLng: 108.2,
      encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
      routeDistanceM: 135000,
      routeDurationSec: 7200,
      departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      vehicleId: 10,
      pickupTimeLimitMin: 20,
      dropoffTimeLimitMin: 20,
      seatsOffered: 4,
      pricePerSeat: 150000,
      optimizationMode: 'BALANCED',
    };

    const approvedVehicle = {
      id: 10,
      driverId: 1,
      isActive: true,
      seatCapacity: 7,
      verification: { status: 'APPROVED' },
    };

    it('should throw BadRequestException if distance < 20km', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(15000); // 15km < 20km

      await expect(service.createTrip(1, validDto)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if departure is in the past', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      const pastDto = {
        ...validDto,
        departureTime: new Date(Date.now() - 3600 * 1000).toISOString(),
      };

      await expect(service.createTrip(1, pastDto)).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException if driver profile is not APPROVED', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.verificationRecord.findMany.mockResolvedValue([{ status: 'PENDING' }]);

      await expect(service.createTrip(1, validDto)).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if wallet balance is below minimumBalance', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.driverWallet.findUnique.mockResolvedValue({
        balance: 50000,
        minimumBalance: 100000,
      });

      await expect(service.createTrip(1, validDto)).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if vehicle does not belong to driver', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue(null);

      await expect(service.createTrip(1, validDto)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if vehicle is still PENDING approval', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue({
        ...approvedVehicle,
        verification: { status: 'PENDING' },
      });

      await expect(service.createTrip(1, validDto)).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if seatsOffered exceeds vehicle passenger capacity (seatCapacity - 1)', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue({
        ...approvedVehicle,
        seatCapacity: 4, // max 3 passenger seats
      });

      await expect(service.createTrip(1, { ...validDto, seatsOffered: 4 })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if driver has conflicting trip interval', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue(approvedVehicle);
      mockPrisma.trip.findFirst.mockResolvedValue({ id: 99 }); // Conflicting trip exists

      await expect(service.createTrip(1, validDto)).rejects.toThrow(BadRequestException);
    });

    it('should successfully create trip atomically inside $transaction, route stops, and save PostGIS geometries', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue(approvedVehicle);
      mockPrisma.trip.findFirst.mockResolvedValue(null);
      mockPrisma.trip.create.mockResolvedValue({ id: 123 });

      const response = await service.createTrip(1, validDto);

      expect(response.tripId).toBe(123);
      expect(response.status).toBe('OPEN_FOR_BOOKING');
      expect(response.exitPoint).toEqual({ lat: 15.2, lng: 108.75 });
      expect(response.entryPoint).toEqual({ lat: 15.95, lng: 108.25 });
      expect(response.highwaySegmentPolyline).toBe('mock_highway_segment_polyline');

      // Verify atomic transaction + writes
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.trip.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          bookingCutoffMin: 1440,
          freezeBeforeMin: 1440,
        }),
      });
      expect(mockPrisma.routeDetail.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          highwaySegmentPolyline: expect.any(String),
        }),
      });
      expect(mockPostgis.updateTripGeometries).toHaveBeenCalledWith(
        123,
        expect.objectContaining({
          routeLineGeoJson: expect.any(String),
          pickupZoneGeoJson: expect.any(String),
          dropoffZoneGeoJson: expect.any(String),
        }),
        mockPrisma,
      );
      expect(mockPrisma.routeStop.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ stopType: 'ORIGIN', phase: 'PICKUP_ZONE', routePosition: 0 }),
          expect.objectContaining({ stopType: 'DESTINATION', phase: 'DROPOFF_ZONE', routePosition: 1 }),
        ]),
      });
    });

    it('should always compute authoritative departureTime on server from targetArrivalTime - routeDurationSec (R1)', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      mockPrisma.vehicle.findFirst.mockResolvedValue(approvedVehicle);
      mockPrisma.trip.findFirst.mockResolvedValue(null);
      mockPrisma.trip.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 456, ...data }));

      // Target arrival 48h from now, route duration 7200s (2h)
      const targetArrivalMs = Date.now() + 48 * 3600 * 1000;
      const targetArrivalIso = new Date(targetArrivalMs).toISOString();
      const expectedDepIso = new Date(targetArrivalMs - 7200 * 1000).toISOString();

      // Even if client sends a mismatched departureTime, server MUST compute targetArrival - routeDurationSec
      const mismatchedClientDepIso = new Date(targetArrivalMs + 3600 * 1000).toISOString();

      const targetDto = {
        ...validDto,
        departureTime: mismatchedClientDepIso,
        targetArrivalTime: targetArrivalIso,
        routeDurationSec: 7200,
      };

      const res = await service.createTrip(1, targetDto);

      expect(res.tripId).toBe(456);
      expect(res.targetArrivalTime).toBe(targetArrivalIso);
      expect(res.departureTime).toBe(expectedDepIso);

      // Verify Prisma create called with authoritative server-computed departureTime
      expect(mockPrisma.trip.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          targetArrivalTime: new Date(targetArrivalIso),
          departureTime: new Date(expectedDepIso),
          estimatedArrival: new Date(targetArrivalIso),
        }),
      });

      // Verify DESTINATION routeStop plannedArrival equals targetArrival
      expect(mockPrisma.routeStop.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            stopType: 'DESTINATION',
            plannedArrival: new Date(targetArrivalIso),
          }),
        ]),
      });
    });

    it('should throw BadRequestException if targetArrivalTime is in the past (R1)', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      const pastTargetDto = {
        ...validDto,
        departureTime: undefined,
        targetArrivalTime: new Date(Date.now() - 3600 * 1000).toISOString(),
      };

      await expect(service.createTrip(1, pastTargetDto)).rejects.toThrow(
        'Thời gian đến đích mong muốn phải sau thời điểm hiện tại',
      );
    });

    it('should throw BadRequestException if targetArrivalTime minus routeDuration is in the past (R1)', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      // Arrival is in 30 minutes, but route takes 2 hours (departure would be in past)
      const tightTargetDto = {
        ...validDto,
        departureTime: undefined,
        targetArrivalTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        routeDurationSec: 7200,
      };

      await expect(service.createTrip(1, tightTargetDto)).rejects.toThrow(
        'Thời gian khởi hành tính toán phải sau thời điểm hiện tại. Vui lòng chọn giờ đến muộn hơn.',
      );
    });

    it('should throw BadRequestException if neither targetArrivalTime nor departureTime is provided (R1)', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValue(130000);
      const emptyTimeDto = {
        ...validDto,
        departureTime: undefined,
        targetArrivalTime: undefined,
      };

      await expect(service.createTrip(1, emptyTimeDto)).rejects.toThrow(
        'Vui lòng nhập thời gian đến đích mong muốn (Target Arrival Time)',
      );
    });
  });
});
