import { describe, it, expect, vi } from 'vitest';
import { BookingsService } from './bookings.service.js';
import { BookingStatus, TripStatus } from '@prisma/client';

describe('BookingsService — Refund Policy', () => {
  // We test the calculateRefund method directly since it's a pure function
  const service = Object.create(BookingsService.prototype) as BookingsService;

  describe('calculateRefund', () => {
    const totalPrice = 500000;

    it('should return 100% refund when >2h before departure', () => {
      const departureTime = new Date(Date.now() + 3 * 60 * 60 * 1000); // 3h from now
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.PUBLISHED,
      );

      expect(result.percent).toBe(100);
      expect(result.amount).toBe(500000);
    });

    it('should return 50% refund when within 2h of departure', () => {
      const departureTime = new Date(Date.now() + 1 * 60 * 60 * 1000); // 1h from now
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.PUBLISHED,
      );

      expect(result.percent).toBe(50);
      expect(result.amount).toBe(250000);
    });

    it('should return 50% refund at exactly 1 minute before departure', () => {
      const departureTime = new Date(Date.now() + 1 * 60 * 1000); // 1 minute from now
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.PUBLISHED,
      );

      expect(result.percent).toBe(50);
      expect(result.amount).toBe(250000);
    });

    it('should return 0% refund after departure time has passed', () => {
      const departureTime = new Date(Date.now() - 1 * 60 * 60 * 1000); // 1h ago
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.PUBLISHED,
      );

      expect(result.percent).toBe(0);
      expect(result.amount).toBe(0);
    });

    it('should return 0% refund when trip is IN_PROGRESS (regardless of time)', () => {
      const departureTime = new Date(Date.now() + 5 * 60 * 60 * 1000); // 5h from now
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.IN_PROGRESS,
      );

      expect(result.percent).toBe(0);
      expect(result.amount).toBe(0);
    });

    it('should correctly calculate 50% for odd amounts (round)', () => {
      const oddPrice = 333333;
      const departureTime = new Date(Date.now() + 1.5 * 60 * 60 * 1000); // 1.5h
      const result = service.calculateRefund(
        oddPrice,
        departureTime,
        TripStatus.PUBLISHED,
      );

      expect(result.percent).toBe(50);
      expect(result.amount).toBe(Math.round(oddPrice * 0.5));
    });
  });

  describe('findByPassenger — 24h auto-freeze sync', () => {
    it('automatically triggers freezeTripProcessor when trip enters <= 24h window and re-fetches updated ticket', async () => {
      const targetArrivalIn20h = new Date(Date.now() + 20 * 60 * 60 * 1000);
      const unfrozenBooking = {
        id: 77,
        status: BookingStatus.CONFIRMED,
        promisedPickupTime: null,
        trip: {
          id: 55,
          isFrozen: false,
          status: TripStatus.PARTIALLY_BOOKED,
          targetArrivalTime: targetArrivalIn20h,
        },
      };
      const frozenBooking = {
        ...unfrozenBooking,
        promisedPickupTime: new Date(targetArrivalIn20h.getTime() - 90 * 60 * 1000),
        trip: {
          ...unfrozenBooking.trip,
          isFrozen: true,
        },
      };

      const findMany = vi
        .fn()
        .mockResolvedValueOnce([unfrozenBooking])
        .mockResolvedValueOnce([frozenBooking]);
      const executeFreezeTrip = vi.fn().mockResolvedValue({
        tripId: 55,
        isFrozen: true,
        bookingsUpdated: 1,
      });

      const bookingsSvc = new BookingsService(
        { booking: { findMany } } as any,
        {} as any,
        { executeFreezeTrip } as any,
      );

      const res = await bookingsSvc.findByPassenger(501);
      expect(executeFreezeTrip).toHaveBeenCalledWith(55);
      expect(findMany).toHaveBeenCalledTimes(2);
      expect(res[0].trip.isFrozen).toBe(true);
      expect(res[0].promisedPickupTime).toBeTruthy();
    });
  });
});
