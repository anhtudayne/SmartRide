import { describe, it, expect } from 'vitest';
import { BookingsService } from './bookings.service.js';
import { TripStatus } from '@prisma/client';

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
});
