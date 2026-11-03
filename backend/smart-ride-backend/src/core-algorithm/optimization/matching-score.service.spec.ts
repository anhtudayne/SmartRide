import { describe, it, expect, beforeEach } from 'vitest';
import { MatchingScoreService, MatchingCandidateInput } from './matching-score.service.js';

describe('MatchingScoreService (7 Criteria Scoring & Badge Assignment)', () => {
  let scoreService: MatchingScoreService;

  beforeEach(() => {
    scoreService = new MatchingScoreService();
  });

  it('should rank candidate with lower detour, better rating, and door-to-door higher', async () => {
    const now = new Date();
    const candidateA: MatchingCandidateInput = {
      tripId: 'trip_ideal',
      driverDetourSec: 300, // 5 phút detour
      passengerInVehicleSec: 3800,
      passengerDirectSec: 3600, // chỉ dôi ra 200s
      price: 150000,
      isDoorToDoorPickup: true,
      isDoorToDoorDropoff: true,
      isEnRoute: false,
      driverRating: 4.9,
      driverCompletedTrips: 45,
      estimatedPickupTime: new Date(now.getTime() + 30 * 60 * 1000),
      desiredDepartureTime: new Date(now.getTime() + 30 * 60 * 1000), // Khớp chính xác
      estimatedArrivalTime: new Date(now.getTime() + 90 * 60 * 1000),
      occupiedSeatsAfter: 3,
      vehicleCapacity: 4,
    };

    const candidateB: MatchingCandidateInput = {
      tripId: 'trip_mediocre',
      driverDetourSec: 2400, // 40 phút detour
      passengerInVehicleSec: 5400,
      passengerDirectSec: 3600, // dôi ra 1800s
      price: 190000,
      isDoorToDoorPickup: false,
      isDoorToDoorDropoff: false,
      isEnRoute: true,
      driverRating: 4.2,
      driverCompletedTrips: 5,
      estimatedPickupTime: new Date(now.getTime() + 65 * 60 * 1000), // Lệch 35 phút
      desiredDepartureTime: new Date(now.getTime() + 30 * 60 * 1000),
      estimatedArrivalTime: new Date(now.getTime() + 150 * 60 * 1000),
      occupiedSeatsAfter: 1,
      vehicleCapacity: 4,
    };

    const ranked = await scoreService.scoreAndRankCandidates([candidateB, candidateA]);

    expect(ranked.length).toBe(2);
    // candidateA phải xếp đầu
    expect(ranked[0].tripId).toBe('trip_ideal');
    expect(ranked[0].totalScore).toBeGreaterThan(ranked[1].totalScore);
    // Phải được gắn badge BEST_MATCH và DOOR_TO_DOOR
    expect(ranked[0].badges).toContain('BEST_MATCH');
    expect(ranked[0].badges).toContain('DOOR_TO_DOOR');
    // candidateB phải có badge EN_ROUTE_PICKUP
    expect(ranked[1].badges).toContain('EN_ROUTE_PICKUP');
  });

  it('should award EARLIEST and CHEAPEST badges correctly', async () => {
    const now = new Date();
    const candidateFastest: MatchingCandidateInput = {
      tripId: 'trip_earliest',
      driverDetourSec: 600,
      passengerInVehicleSec: 3600,
      passengerDirectSec: 3600,
      price: 200000, // Đắt hơn
      isDoorToDoorPickup: true,
      isDoorToDoorDropoff: false,
      isEnRoute: false,
      driverRating: 4.8,
      driverCompletedTrips: 20,
      estimatedPickupTime: new Date(now.getTime() + 20 * 60 * 1000),
      desiredDepartureTime: new Date(now.getTime() + 30 * 60 * 1000),
      estimatedArrivalTime: new Date(now.getTime() + 75 * 60 * 1000), // Đến sớm nhất (75 phút)
      occupiedSeatsAfter: 2,
      vehicleCapacity: 4,
    };

    const candidateCheapest: MatchingCandidateInput = {
      tripId: 'trip_cheapest',
      driverDetourSec: 1200,
      passengerInVehicleSec: 4200,
      passengerDirectSec: 3600,
      price: 120000, // Rẻ nhất!
      isDoorToDoorPickup: false,
      isDoorToDoorDropoff: false,
      isEnRoute: true,
      driverRating: 4.6,
      driverCompletedTrips: 15,
      estimatedPickupTime: new Date(now.getTime() + 35 * 60 * 1000),
      desiredDepartureTime: new Date(now.getTime() + 30 * 60 * 1000),
      estimatedArrivalTime: new Date(now.getTime() + 105 * 60 * 1000), // Đến muộn hơn
      occupiedSeatsAfter: 3,
      vehicleCapacity: 4,
    };

    const ranked = await scoreService.scoreAndRankCandidates([candidateFastest, candidateCheapest]);

    const itemEarliest = ranked.find((r) => r.tripId === 'trip_earliest');
    const itemCheapest = ranked.find((r) => r.tripId === 'trip_cheapest');

    expect(itemEarliest?.badges).toContain('EARLIEST');
    expect(itemCheapest?.badges).toContain('CHEAPEST');
  });
});
