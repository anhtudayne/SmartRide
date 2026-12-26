import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TripsController } from './trips.controller.js';
import { TripsService } from './trips.service.js';
import { StopStatus, Role, TripStatus } from '@prisma/client';

describe('TripsController', () => {
  let controller: TripsController;
  let mockTripsService: any;

  beforeEach(() => {
    mockTripsService = {
      create: vi.fn(),
      update: vi.fn(),
      cancelTrip: vi.fn(),
      startTrip: vi.fn(),
      completeTrip: vi.fn(),
      updateStopStatus: vi.fn(),
      getTrackingOverview: vi.fn(),
      getLocationHistory: vi.fn(),
      freezeTrip: vi.fn(),
      findByDriver: vi.fn(),
      getPopularRoutes: vi.fn(),
      findOneForPassenger: vi.fn(),
      findOneForDriver: vi.fn(),
      getDashboard: vi.fn(),
    };

    controller = new TripsController(mockTripsService as unknown as TripsService);
  });

  describe('startTrip (Task 6.4)', () => {
    it('delegates PATCH startTripPatch to tripsService.startTrip with tripId and driverId', async () => {
      const mockResult = {
        tripId: 10,
        status: TripStatus.IN_PROGRESS,
        startedAt: new Date().toISOString(),
        passengerCount: 2,
        nextLeg: { distanceM: 1500, durationSec: 300 },
      };
      mockTripsService.startTrip.mockResolvedValue(mockResult);

      const result = await controller.startTripPatch(10, 20);

      expect(mockTripsService.startTrip).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockResult);
    });

    it('delegates POST startTrip alias to tripsService.startTrip with tripId and driverId', async () => {
      const mockResult = {
        tripId: 10,
        status: TripStatus.IN_PROGRESS,
        startedAt: new Date().toISOString(),
        passengerCount: 1,
      };
      mockTripsService.startTrip.mockResolvedValue(mockResult);

      const result = await controller.startTrip(10, 20);

      expect(mockTripsService.startTrip).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockResult);
    });
  });

  describe('updateStopStatus (Task 6.3)', () => {
    it('delegates PATCH updateStopStatus to tripsService.updateStopStatus with proper arguments', async () => {
      const dto = {
        status: StopStatus.ARRIVED,
        currentLat: 10.77,
        currentLng: 106.66,
      };
      const mockResult = {
        stopId: 1,
        status: StopStatus.ARRIVED,
        actualArrival: new Date().toISOString(),
      };
      mockTripsService.updateStopStatus.mockResolvedValue(mockResult);

      const result = await controller.updateStopStatus(10, 1, 20, dto);

      expect(mockTripsService.updateStopStatus).toHaveBeenCalledWith(10, 1, 20, dto);
      expect(result).toEqual(mockResult);
    });

    it('delegates POST updateStopStatusPost alias to tripsService.updateStopStatus', async () => {
      const dto = {
        status: StopStatus.COMPLETED,
        currentLat: 10.78,
        currentLng: 106.67,
      };
      const mockResult = {
        stopId: 1,
        status: StopStatus.COMPLETED,
        actualDeparture: new Date().toISOString(),
      };
      mockTripsService.updateStopStatus.mockResolvedValue(mockResult);

      const result = await controller.updateStopStatusPost(10, 1, 20, dto);

      expect(mockTripsService.updateStopStatus).toHaveBeenCalledWith(10, 1, 20, dto);
      expect(result).toEqual(mockResult);
    });

    it('delegates SKIPPED status (No-Show cascade) properly', async () => {
      const dto = {
        status: StopStatus.SKIPPED,
        note: 'Hành khách vắng mặt sau 5 phút',
      };
      const mockResult = {
        stopId: 2,
        status: StopStatus.SKIPPED,
        cascadedStopIds: [4],
      };
      mockTripsService.updateStopStatus.mockResolvedValue(mockResult);

      const result = await controller.updateStopStatus(10, 2, 20, dto);

      expect(mockTripsService.updateStopStatus).toHaveBeenCalledWith(10, 2, 20, dto);
      expect(result).toEqual(mockResult);
    });
  });

  describe('completeTrip (Task 6.5)', () => {
    it('delegates PATCH completeTripPatch to tripsService.completeTrip with tripId and driverId', async () => {
      const mockResult = {
        tripId: 10,
        status: TripStatus.COMPLETED,
        completedAt: new Date().toISOString(),
        totalStops: 4,
        completedBookings: 2,
      };
      mockTripsService.completeTrip.mockResolvedValue(mockResult);

      const result = await controller.completeTripPatch(10, 20);

      expect(mockTripsService.completeTrip).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockResult);
    });

    it('delegates POST completeTrip alias to tripsService.completeTrip with tripId and driverId', async () => {
      const mockResult = {
        tripId: 10,
        status: TripStatus.COMPLETED,
      };
      mockTripsService.completeTrip.mockResolvedValue(mockResult);

      const result = await controller.completeTrip(10, 20);

      expect(mockTripsService.completeTrip).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockResult);
    });
  });

  describe('getTrackingOverview (Section D.4)', () => {
    it('delegates getTrackingOverview with driver role context', async () => {
      const mockOverview = {
        tripId: 10,
        status: TripStatus.IN_PROGRESS,
        driver: { id: 20, name: 'Nguyễn Văn Tài' },
        currentLocation: { lat: 10.77, lng: 106.66 },
        routeStops: [{ id: 1, stopOrder: 1, name: 'Điểm 1' }],
      };
      mockTripsService.getTrackingOverview.mockResolvedValue(mockOverview);

      const result = await controller.getTrackingOverview(10, 100, Role.DRIVER, 20);

      expect(mockTripsService.getTrackingOverview).toHaveBeenCalledWith(10, {
        userId: 100,
        role: Role.DRIVER,
        driverId: 20,
      });
      expect(result).toEqual(mockOverview);
    });

    it('delegates getTrackingOverview with passenger role context (driverId undefined)', async () => {
      const mockPassengerOverview = {
        tripId: 10,
        status: TripStatus.IN_PROGRESS,
        currentLocation: { lat: 10.77, lng: 106.66 },
        myBooking: {
          bookingId: 101,
          etaMin: 5,
          distanceM: 1200,
          progressPercent: 45,
          journeyStatus: 'APPROACHING',
        },
      };
      mockTripsService.getTrackingOverview.mockResolvedValue(mockPassengerOverview);

      const result = await controller.getTrackingOverview(10, 501, Role.PASSENGER, undefined);

      expect(mockTripsService.getTrackingOverview).toHaveBeenCalledWith(10, {
        userId: 501,
        role: Role.PASSENGER,
        driverId: undefined,
      });
      expect(result).toEqual(mockPassengerOverview);
    });
  });

  describe('getLocationHistory (Task 6.6)', () => {
    it('delegates getLocationHistory to tripsService.getLocationHistory with tripId', async () => {
      const mockHistory = [
        { lat: 10.75, lng: 106.66, recordedAt: '2026-11-09T07:00:00Z', speed: 35 },
        { lat: 10.76, lng: 106.66, recordedAt: '2026-11-09T07:00:05Z', speed: 40 },
      ];
      mockTripsService.getLocationHistory.mockResolvedValue(mockHistory);

      const result = await controller.getLocationHistory(10);

      expect(mockTripsService.getLocationHistory).toHaveBeenCalledWith(10);
      expect(result).toEqual(mockHistory);
    });
  });

  describe('Other TripsController endpoints', () => {
    it('delegates freezeTrip with driverId and role', async () => {
      const mockFreezeResult = { id: 10, isFrozen: true };
      mockTripsService.freezeTrip.mockResolvedValue(mockFreezeResult);

      const result = await controller.freezeTrip(10, 20, Role.DRIVER);

      expect(mockTripsService.freezeTrip).toHaveBeenCalledWith(10, {
        driverId: 20,
        role: Role.DRIVER,
      });
      expect(result).toEqual(mockFreezeResult);
    });

    it('delegates findMyTrips with driverId', async () => {
      const mockTrips = [{ id: 10 }, { id: 11 }];
      mockTripsService.findByDriver.mockResolvedValue(mockTrips);

      const result = await controller.findMyTrips(20);

      expect(mockTripsService.findByDriver).toHaveBeenCalledWith(20);
      expect(result).toEqual(mockTrips);
    });

    it('delegates getPopularRoutes', async () => {
      const mockRoutes = [{ origin: 'Hà Nội', destination: 'Hải Phòng', tripCount: 15 }];
      mockTripsService.getPopularRoutes.mockResolvedValue(mockRoutes);

      const result = await controller.getPopularRoutes();

      expect(mockTripsService.getPopularRoutes).toHaveBeenCalled();
      expect(result).toEqual(mockRoutes);
    });

    it('delegates findOneForPassenger', async () => {
      const mockTrip = { id: 10, title: 'Chuyến xe SG - Vũng Tàu' };
      mockTripsService.findOneForPassenger.mockResolvedValue(mockTrip);

      const result = await controller.findOneForPassenger(10);

      expect(mockTripsService.findOneForPassenger).toHaveBeenCalledWith(10);
      expect(result).toEqual(mockTrip);
    });

    it('delegates findOneForDriver with tripId and driverId', async () => {
      const mockTrip = { id: 10, driverId: 20, stops: [] };
      mockTripsService.findOneForDriver.mockResolvedValue(mockTrip);

      const result = await controller.findOneForDriver(10, 20);

      expect(mockTripsService.findOneForDriver).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockTrip);
    });

    it('delegates getDashboard with tripId and driverId', async () => {
      const mockDashboard = { tripId: 10, revenue: 500000, occupancyRate: 0.8 };
      mockTripsService.getDashboard.mockResolvedValue(mockDashboard);

      const result = await controller.getDashboard(10, 20);

      expect(mockTripsService.getDashboard).toHaveBeenCalledWith(10, 20);
      expect(result).toEqual(mockDashboard);
    });

    it('delegates create with driverId and dto', async () => {
      const dto = {
        originLat: 10.75,
        originLng: 106.66,
        destLat: 10.85,
        destLng: 106.76,
      } as any;
      const mockCreated = { id: 12, status: TripStatus.PUBLISHED };
      mockTripsService.create.mockResolvedValue(mockCreated);

      const result = await controller.create(20, dto);

      expect(mockTripsService.create).toHaveBeenCalledWith(20, dto);
      expect(result).toEqual(mockCreated);
    });

    it('delegates update with id, driverId, and dto', async () => {
      const dto = { pricePerSeat: 60000 } as any;
      const mockUpdated = { id: 10, pricePerSeat: 60000 };
      mockTripsService.update.mockResolvedValue(mockUpdated);

      const result = await controller.update(10, 20, dto);

      expect(mockTripsService.update).toHaveBeenCalledWith(10, 20, dto);
      expect(result).toEqual(mockUpdated);
    });

    it('delegates PATCH cancelTripPatch to tripsService.cancelTrip with id, driverId, and dto', async () => {
      const dto = { reason: 'Xe gặp sự cố kỹ thuật' };
      const mockCancelled = {
        tripId: 10,
        status: TripStatus.CANCELLED,
        reason: dto.reason,
      };
      mockTripsService.cancelTrip.mockResolvedValue(mockCancelled);

      const result = await controller.cancelTripPatch(10, 20, dto);

      expect(mockTripsService.cancelTrip).toHaveBeenCalledWith(10, 20, dto);
      expect(result).toEqual(mockCancelled);
    });

    it('delegates POST cancelTrip alias to tripsService.cancelTrip with id, driverId, and dto', async () => {
      const dto = { reason: 'Thay đổi lịch trình' };
      const mockCancelled = {
        tripId: 10,
        status: TripStatus.CANCELLED,
        reason: dto.reason,
      };
      mockTripsService.cancelTrip.mockResolvedValue(mockCancelled);

      const result = await controller.cancelTrip(10, 20, dto);

      expect(mockTripsService.cancelTrip).toHaveBeenCalledWith(10, 20, dto);
      expect(result).toEqual(mockCancelled);
    });
  });
});
