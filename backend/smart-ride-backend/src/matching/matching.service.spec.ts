import { describe, it, expect } from 'vitest';
import { MatchingService } from './matching.service.js';
import { Queue } from 'bullmq';

describe('MatchingService — Score Calculation', () => {
  // Test the pure scoring algorithm
  const mockQueue = {} as Queue;
  const service = new MatchingService(mockQueue);

  describe('calculateMatchScore', () => {
    it('should return high score for perfect match (same location, same time)', () => {
      const result = service.calculateMatchScore({
        originDistance: 0,
        destDistance: 0,
        timeDiffHours: 0,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      expect(result.score).toBeGreaterThanOrEqual(90);
      expect(result.breakdown.routeOverlap).toBe(40);
      expect(result.breakdown.deviation).toBe(25);
      expect(result.breakdown.timeMatch).toBe(20);
      expect(result.breakdown.ratingFactor).toBe(15);
    });

    it('should decrease score as origin/dest distance increases', () => {
      const close = service.calculateMatchScore({
        originDistance: 2,
        destDistance: 2,
        timeDiffHours: 0,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      const far = service.calculateMatchScore({
        originDistance: 15,
        destDistance: 15,
        timeDiffHours: 0,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      expect(close.score).toBeGreaterThan(far.score);
    });

    it('should decrease score as time difference increases', () => {
      const sameTime = service.calculateMatchScore({
        originDistance: 0,
        destDistance: 0,
        timeDiffHours: 0,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      const diffTime = service.calculateMatchScore({
        originDistance: 0,
        destDistance: 0,
        timeDiffHours: 3,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      expect(sameTime.score).toBeGreaterThan(diffTime.score);
    });

    it('should factor in driver completion rate', () => {
      const goodDriver = service.calculateMatchScore({
        originDistance: 5,
        destDistance: 5,
        timeDiffHours: 1,
        driverCompletionRate: 0.95,
        priceMatch: true,
      });

      const badDriver = service.calculateMatchScore({
        originDistance: 5,
        destDistance: 5,
        timeDiffHours: 1,
        driverCompletionRate: 0.3,
        priceMatch: true,
      });

      expect(goodDriver.score).toBeGreaterThan(badDriver.score);
    });

    it('should give bonus for price match', () => {
      const withPriceMatch = service.calculateMatchScore({
        originDistance: 5,
        destDistance: 5,
        timeDiffHours: 1,
        driverCompletionRate: 0.8,
        priceMatch: true,
      });

      const withoutPriceMatch = service.calculateMatchScore({
        originDistance: 5,
        destDistance: 5,
        timeDiffHours: 1,
        driverCompletionRate: 0.8,
        priceMatch: false,
      });

      expect(withPriceMatch.score).toBeGreaterThan(
        withoutPriceMatch.score,
      );
    });

    it('should never return negative scores', () => {
      const result = service.calculateMatchScore({
        originDistance: 100,
        destDistance: 100,
        timeDiffHours: 24,
        driverCompletionRate: 0,
        priceMatch: false,
      });

      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.breakdown.routeOverlap).toBeGreaterThanOrEqual(0);
      expect(result.breakdown.deviation).toBeGreaterThanOrEqual(0);
      expect(result.breakdown.timeMatch).toBeGreaterThanOrEqual(0);
    });

    it('should cap score at 100', () => {
      const result = service.calculateMatchScore({
        originDistance: 0,
        destDistance: 0,
        timeDiffHours: 0,
        driverCompletionRate: 1.0,
        priceMatch: true,
      });

      expect(result.score).toBeLessThanOrEqual(100);
    });
  });
});
