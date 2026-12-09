import { describe, it, expect, vi } from 'vitest';
import { BookingsService } from './bookings.service.js';
import { BookingStatus, TripStatus } from '@prisma/client';

describe('BookingsService — Refund Policy', () => {
  // We test the calculateRefund method directly since it's a pure function
  const service = Object.create(BookingsService.prototype) as BookingsService;

  describe('calculateRefund', () => {
    const totalPrice = 500000;

    it('should return 100% refund when >= 24h before targetArrivalTime / departure and not frozen', () => {
      const targetArrival = new Date(Date.now() + 30 * 60 * 60 * 1000); // 30h from now
      const departureTime = new Date(targetArrival.getTime() - 2 * 60 * 60 * 1000);
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.OPEN_FOR_BOOKING,
        false,
        targetArrival,
      );

      expect(result.percent).toBe(100);
      expect(result.amount).toBe(500000);
    });

    it('should return 0% refund when within < 24h of targetArrivalTime', () => {
      const targetArrival = new Date(Date.now() + 20 * 60 * 60 * 1000); // 20h from now
      const departureTime = new Date(targetArrival.getTime() - 2 * 60 * 60 * 1000);
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.PARTIALLY_BOOKED,
        false,
        targetArrival,
      );

      expect(result.percent).toBe(0);
      expect(result.amount).toBe(0);
    });

    it('should return 0% refund when trip is already frozen even if > 24h away', () => {
      const targetArrival = new Date(Date.now() + 30 * 60 * 60 * 1000);
      const result = service.calculateRefund(
        totalPrice,
        targetArrival,
        TripStatus.PARTIALLY_BOOKED,
        true,
        targetArrival,
      );

      expect(result.percent).toBe(0);
      expect(result.amount).toBe(0);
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
      const departureTime = new Date(Date.now() + 30 * 60 * 60 * 1000);
      const result = service.calculateRefund(
        totalPrice,
        departureTime,
        TripStatus.IN_PROGRESS,
      );

      expect(result.percent).toBe(0);
      expect(result.amount).toBe(0);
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
