import 'dotenv/config';
import { PrismaClient, StopType, StopPhase, BookingStatus, TripStatus } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { runSprint6Seed } from '../prisma/seed-sprint6.js';

const prisma = new PrismaClient();

interface TestAssertion {
  category: string;
  name: string;
  passed: boolean;
  details: string;
}

const assertions: TestAssertion[] = [];

function assert(category: string, name: string, condition: boolean, details: string) {
  assertions.push({ category, name, passed: condition, details });
  const icon = condition ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${category}] ${name}: ${details}`);
}

async function runEmpiricalChallenger2() {
  console.log('══════════════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGER 2 STRESS HARNESS: SEED & SCHEMA INTEGRITY');
  console.log('══════════════════════════════════════════════════════════════════════\n');

  // =========================================================================
  // CATEGORY 1: STATIC CODE AUDIT (PRISMA/SEED-SPRINT6.TS)
  // =========================================================================
  console.log('--- CATEGORY 1: Static Code Audit of prisma/seed-sprint6.ts ---');
  const seedFilePath = path.resolve(process.cwd(), 'prisma/seed-sprint6.ts');
  const seedSource = fs.readFileSync(seedFilePath, 'utf-8');

  const dropMatches = seedSource.match(/DROP\s+TABLE/gi) || [];
  assert(
    'Static Audit',
    'Zero DROP TABLE statements',
    dropMatches.length === 0,
    `Found ${dropMatches.length} DROP TABLE statements.`,
  );

  const truncateMatches = seedSource.match(/TRUNCATE/gi) || [];
  assert(
    'Static Audit',
    'Zero TRUNCATE statements',
    truncateMatches.length === 0,
    `Found ${truncateMatches.length} TRUNCATE statements.`,
  );

  const deleteMatches = Array.from(seedSource.matchAll(/\bprisma\.\w+\.delete(Many)?\s*\(/g));
  assert(
    'Static Audit',
    'Zero Prisma delete() or deleteMany() calls',
    deleteMatches.length === 0,
    `Found ${deleteMatches.length} delete/deleteMany call(s) in seed-sprint6.ts.`,
  );

  // =========================================================================
  // CATEGORY 2: NON-SPRINT-6 DATA PRESERVATION & DEEP ZERO-MUTATION TEST
  // =========================================================================
  console.log('\n--- CATEGORY 2: Non-Sprint-6 Data Deep Snapshot & Invariance Test ---');

  // Define helper to capture deep snapshot of all non-Sprint-6 data
  const getNonSprint6Snapshot = async () => {
    const [trips, routeStops, bookings, nonSprint6Users] = await Promise.all([
      prisma.trip.findMany({
        where: { id: { not: 1 } },
        orderBy: { id: 'asc' },
      }),
      prisma.routeStop.findMany({
        where: { tripId: { not: 1 } },
        orderBy: { id: 'asc' },
      }),
      prisma.booking.findMany({
        where: { tripId: { not: 1 } },
        orderBy: { id: 'asc' },
      }),
      prisma.user.findMany({
        where: {
          account: {
            phone: {
              notIn: [
                '0900000001',
                '0904444444',
                '0907111222',
                '0907222333',
                '0901234567',
                '0901111111',
              ],
            },
          },
        },
        include: { account: true },
        orderBy: { id: 'asc' },
      }),
    ]);

    return {
      trips: JSON.stringify(trips),
      routeStops: JSON.stringify(routeStops),
      bookings: JSON.stringify(bookings),
      nonSprint6Users: JSON.stringify(nonSprint6Users),
      tripsCount: trips.length,
      routeStopsCount: routeStops.length,
      bookingsCount: bookings.length,
      usersCount: nonSprint6Users.length,
    };
  };

  const initialNonSprint6Snapshot = await getNonSprint6Snapshot();
  console.log(`Baseline non-Sprint-6 record counts: ${initialNonSprint6Snapshot.tripsCount} trips, ${initialNonSprint6Snapshot.routeStopsCount} routeStops, ${initialNonSprint6Snapshot.bookingsCount} bookings, ${initialNonSprint6Snapshot.usersCount} non-Sprint-6 users.`);

  // Multi-execution loop: Run seed:sprint6 3 times consecutively
  const runSnapshots: any[] = [];
  for (let run = 1; run <= 3; run++) {
    console.log(`\nExecuting Safe Seed Sprint 6 — Iteration #${run}...`);
    await runSprint6Seed();
    const currentNonSprint6 = await getNonSprint6Snapshot();
    runSnapshots.push(currentNonSprint6);

    // Deep equality verification against baseline
    const tripsUntouched = currentNonSprint6.trips === initialNonSprint6Snapshot.trips;
    const stopsUntouched = currentNonSprint6.routeStops === initialNonSprint6Snapshot.routeStops;
    const bookingsUntouched = currentNonSprint6.bookings === initialNonSprint6Snapshot.bookings;
    const usersUntouched = currentNonSprint6.nonSprint6Users === initialNonSprint6Snapshot.nonSprint6Users;

    assert(
      'Data Preservation',
      `Run #${run}: Non-Sprint-6 Trips 100% byte-identical`,
      tripsUntouched,
      `Trips count: ${currentNonSprint6.tripsCount} (baseline: ${initialNonSprint6Snapshot.tripsCount}). Identical: ${tripsUntouched}`,
    );

    assert(
      'Data Preservation',
      `Run #${run}: Non-Sprint-6 RouteStops 100% byte-identical`,
      stopsUntouched,
      `RouteStops count: ${currentNonSprint6.routeStopsCount} (baseline: ${initialNonSprint6Snapshot.routeStopsCount}). Identical: ${stopsUntouched}`,
    );

    assert(
      'Data Preservation',
      `Run #${run}: Non-Sprint-6 Bookings 100% byte-identical`,
      bookingsUntouched,
      `Bookings count: ${currentNonSprint6.bookingsCount} (baseline: ${initialNonSprint6Snapshot.bookingsCount}). Identical: ${bookingsUntouched}`,
    );

    assert(
      'Data Preservation',
      `Run #${run}: Non-Sprint-6 Users 100% byte-identical`,
      usersUntouched,
      `Users count: ${currentNonSprint6.usersCount} (baseline: ${initialNonSprint6Snapshot.usersCount}). Identical: ${usersUntouched}`,
    );
  }

  // =========================================================================
  // CATEGORY 3: TRIP #1 STRUCTURAL INTEGRITY & POSTGIS CORRIDOR
  // =========================================================================
  console.log('\n--- CATEGORY 3: Trip #1 Integrity, RouteStops & Corridor Coordinates ---');

  const trip1 = await prisma.trip.findUnique({
    where: { id: 1 },
    include: {
      routeStops: { orderBy: { stopOrder: 'asc' } },
      bookings: { include: { passenger: { include: { account: true } } } },
      vehicle: true,
      driver: { include: { user: { include: { account: true } } } },
      routeDetail: true,
    },
  });

  assert(
    'Trip #1 Integrity',
    'Trip #1 exists in database',
    !!trip1,
    `Trip #1 found with id=${trip1?.id}`,
  );

  assert(
    'Trip #1 Integrity',
    'Trip #1 status is PARTIALLY_BOOKED and isFrozen=true',
    trip1?.status === TripStatus.PARTIALLY_BOOKED && trip1?.isFrozen === true && trip1?.startedAt === null,
    `Status: ${trip1?.status}, isFrozen: ${trip1?.isFrozen}, startedAt: ${trip1?.startedAt}`,
  );

  assert(
    'Trip #1 Integrity',
    'Trip #1 seats: 6 offered, 4 available (2 booked)',
    trip1?.seatsOffered === 6 && trip1?.availableSeats === 4,
    `Seats offered: ${trip1?.seatsOffered}, available: ${trip1?.availableSeats}`,
  );

  assert(
    'Trip #1 Integrity',
    'Trip #1 has EXACTLY 6 RouteStops',
    trip1?.routeStops.length === 6,
    `Actual RouteStops count: ${trip1?.routeStops.length}`,
  );

  const stopOrders = trip1?.routeStops.map((s) => s.stopOrder) || [];
  assert(
    'Trip #1 Integrity',
    'RouteStops stopOrder sequence is strictly continuous [1, 2, 3, 4, 5, 6]',
    JSON.stringify(stopOrders) === JSON.stringify([1, 2, 3, 4, 5, 6]),
    `Actual stopOrders: ${JSON.stringify(stopOrders)}`,
  );

  const stopTypes = trip1?.routeStops.map((s) => s.stopType) || [];
  const expectedTypes = [
    StopType.ORIGIN,
    StopType.PICKUP,
    StopType.PICKUP,
    StopType.DROPOFF,
    StopType.DROPOFF,
    StopType.DESTINATION,
  ];
  assert(
    'Trip #1 Integrity',
    'RouteStops stopType progression matches ORIGIN -> 2xPICKUP -> 2xDROPOFF -> DESTINATION',
    JSON.stringify(stopTypes) === JSON.stringify(expectedTypes),
    `Actual stopTypes: ${JSON.stringify(stopTypes)}`,
  );

  // Verify CT04 Corridor Coordinates
  const expectedCorridor = [
    { order: 1, type: StopType.ORIGIN, lat: 20.9760, lng: 105.8450, addr: 'Bến xe Nước Ngầm, Hoàng Mai, Hà Nội', phase: StopPhase.PICKUP_ZONE },
    { order: 2, type: StopType.PICKUP, lat: 20.9950, lng: 105.8680, addr: 'Times City, 458 Minh Khai, Hai Bà Trưng, Hà Nội', phase: StopPhase.PICKUP_ZONE },
    { order: 3, type: StopType.PICKUP, lat: 20.9985, lng: 105.9020, addr: 'Nút giao Cổ Linh, Long Biên, Hà Nội', phase: StopPhase.PICKUP_ZONE },
    { order: 4, type: StopType.DROPOFF, lat: 20.8465, lng: 106.6980, addr: 'Vincom Plaza Lê Hồng Phong, Ngô Quyền, Hải Phòng', phase: StopPhase.DROPOFF_ZONE },
    { order: 5, type: StopType.DROPOFF, lat: 20.8625, lng: 106.7020, addr: 'Cảng Đình Vũ, Hải An, Hải Phòng', phase: StopPhase.DROPOFF_ZONE },
    { order: 6, type: StopType.DESTINATION, lat: 20.8710, lng: 106.6580, addr: 'Bến xe Thượng Lý, Hồng Bàng, Hải Phòng', phase: StopPhase.DROPOFF_ZONE },
  ];

  let corridorAccurate = true;
  for (let i = 0; i < 6; i++) {
    const s = trip1?.routeStops[i];
    const exp = expectedCorridor[i];
    if (!s) {
      corridorAccurate = false;
      break;
    }
    const latMatch = Math.abs(Number(s.latitude) - exp.lat) < 0.0001;
    const lngMatch = Math.abs(Number(s.longitude) - exp.lng) < 0.0001;
    const phaseMatch = s.phase === exp.phase;
    const addrMatch = s.address === exp.addr;
    if (!latMatch || !lngMatch || !phaseMatch || !addrMatch) {
      corridorAccurate = false;
      console.log(`Mismatch on stop #${exp.order}: expected (${exp.lat}, ${exp.lng}) ${exp.phase} ${exp.addr}, got (${s.latitude}, ${s.longitude}) ${s.phase} ${s.address}`);
    }
  }

  assert(
    'Corridor Coordinates',
    'All 6 RouteStops match CT04 Hà Nội -> Hải Phòng coordinates and addresses exactly',
    corridorAccurate,
    `Verified 6 stops from Nước Ngầm (105.845, 20.976) to Thượng Lý (106.658, 20.871).`,
  );

  // PostGIS Spatial geometry check
  const postgisCheck: any[] = await prisma.$queryRawUnsafe(
    `SELECT trip_id, ST_GeometryType(route_line::geometry) as geom_type, ST_SRID(route_line::geometry) as srid, ST_NumPoints(route_line::geometry) as num_points FROM trips WHERE trip_id = 1;`
  );
  assert(
    'Spatial PostGIS',
    'Trip #1 PostGIS route_line exists with SRID 4326 and >= 10 trajectory points',
    postgisCheck.length > 0 && postgisCheck[0].srid === 4326 && postgisCheck[0].num_points >= 10,
    `PostGIS route_line: ${JSON.stringify(postgisCheck[0])}`,
  );

  // =========================================================================
  // CATEGORY 4: BOOKINGS & PASSENGERS INTEGRITY
  // =========================================================================
  console.log('\n--- CATEGORY 4: Bookings & Passengers Integrity ---');

  const bookings = trip1?.bookings || [];
  assert(
    'Bookings Integrity',
    'Trip #1 has EXACTLY 2 Confirmed Bookings',
    bookings.length === 2 && bookings.every((b) => b.status === BookingStatus.CONFIRMED),
    `Bookings count: ${bookings.length}, all CONFIRMED: ${bookings.every((b) => b.status === BookingStatus.CONFIRMED)}`,
  );

  const b1 = bookings.find((b) => b.passenger?.account?.phone === '0907111222');
  const b2 = bookings.find((b) => b.passenger?.account?.phone === '0907222333');

  assert(
    'Bookings Integrity',
    'Booking 1 belongs to Phạm Văn Hùng (0907111222) with 1 seat, price 150000',
    !!b1 && b1.passengerCount === 1 && Number(b1.totalPrice) === 150000,
    `Booking 1 ID: ${b1?.id}, Phone: ${b1?.passenger?.account?.phone}, Price: ${b1?.totalPrice}`,
  );

  assert(
    'Bookings Integrity',
    'Booking 2 belongs to Nguyễn Thị Mai (0907222333) with 1 seat, price 150000',
    !!b2 && b2.passengerCount === 1 && Number(b2.totalPrice) === 150000,
    `Booking 2 ID: ${b2?.id}, Phone: ${b2?.passenger?.account?.phone}, Price: ${b2?.totalPrice}`,
  );

  // RouteStop to Booking linking
  const stop2 = trip1?.routeStops.find((s) => s.stopOrder === 2);
  const stop3 = trip1?.routeStops.find((s) => s.stopOrder === 3);
  const stop4 = trip1?.routeStops.find((s) => s.stopOrder === 4);
  const stop5 = trip1?.routeStops.find((s) => s.stopOrder === 5);

  assert(
    'Stop-Booking Association',
    'Stop #2 (PICKUP) and Stop #4 (DROPOFF) are linked to Booking 1',
    stop2?.bookingId === b1?.id && stop4?.bookingId === b1?.id,
    `Stop #2 bookingId: ${stop2?.bookingId}, Stop #4 bookingId: ${stop4?.bookingId}, Expected: ${b1?.id}`,
  );

  assert(
    'Stop-Booking Association',
    'Stop #3 (PICKUP) and Stop #5 (DROPOFF) are linked to Booking 2',
    stop3?.bookingId === b2?.id && stop5?.bookingId === b2?.id,
    `Stop #3 bookingId: ${stop3?.bookingId}, Stop #5 bookingId: ${stop5?.bookingId}, Expected: ${b2?.id}`,
  );

  // =========================================================================
  // CATEGORY 5: IN-PLACE ID STABILITY & SEQUENCE ADVANCEMENT RESISTANCE
  // =========================================================================
  console.log('\n--- CATEGORY 5: In-Place ID Stability & Idempotency ---');

  const baselineStopIds = trip1?.routeStops.map((s) => s.id) || [];
  const baselineBookingIds = bookings.map((b) => b.id) || [];

  // Re-seed one more time
  await runSprint6Seed();

  const trip1After = await prisma.trip.findUnique({
    where: { id: 1 },
    include: {
      routeStops: { orderBy: { stopOrder: 'asc' } },
      bookings: true,
    },
  });

  const postStopIds = trip1After?.routeStops.map((s) => s.id) || [];
  const postBookingIds = trip1After?.bookings.map((b) => b.id) || [];

  assert(
    'ID Stability',
    'Trip #1 RouteStop IDs are 100% stable across re-seed (no ID churn)',
    JSON.stringify(baselineStopIds) === JSON.stringify(postStopIds),
    `Before: [${baselineStopIds}], After: [${postStopIds}]`,
  );

  assert(
    'ID Stability',
    'Trip #1 Booking IDs are 100% stable across re-seed (no ID churn)',
    JSON.stringify(baselineBookingIds) === JSON.stringify(postBookingIds),
    `Before: [${baselineBookingIds}], After: [${postBookingIds}]`,
  );

  // =========================================================================
  // SUMMARY OF CHALLENGER RESULTS
  // =========================================================================
  console.log('\n══════════════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGER 2 SUMMARY');
  console.log('══════════════════════════════════════════════════════════════════════');

  const totalPassed = assertions.filter((a) => a.passed).length;
  const totalFailed = assertions.filter((a) => !a.passed).length;

  console.log(`Total Checks: ${assertions.length} | Passed: ${totalPassed} | Failed: ${totalFailed}\n`);

  if (totalFailed > 0) {
    console.error('❌ EMPIRICAL CHALLENGER 2: FAILED CHECKS DETECTED!');
    process.exit(1);
  } else {
    console.log('🎉 EMPIRICAL CHALLENGER 2: ALL CHECKS PASSED EMPIRICALLY!');
  }
}

runEmpiricalChallenger2()
  .catch((e) => {
    console.error('Fatal Harness Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
